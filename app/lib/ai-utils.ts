/**
 * Extracts plain text from an AIResponse object or raw message content.
 */
export function extractAiText(input: unknown): string {
  if (typeof input === "string") {
    return input.trim();
  }

  if (Array.isArray(input)) {
    return input
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object") {
          const p = part as Record<string, unknown>;
          if (typeof p.text === "string") return p.text;
          if (typeof p.content === "string") return p.content;
        }
        return "";
      })
      .filter(Boolean)
      .join("\n")
      .trim();
  }

  if (input && typeof input === "object") {
    const record = input as Record<string, unknown>;
    if (record.message && typeof record.message === "object") {
      const msg = record.message as Record<string, unknown>;
      return extractAiText(msg.content);
    }
    if (typeof record.text === "string") {
      return record.text.trim();
    }
    if (typeof record.content === "string") {
      return record.content.trim();
    }
  }

  return "";
}

function stripMarkdownFences(text: string): string {
  return text
    .replace(/```json\s*/gi, "")
    .replace(/```\s*/g, "")
    .trim();
}

function extractBalancedJsonSubstring(text: string): string | null {
  const objStart = text.indexOf("{");
  const arrStart = text.indexOf("[");

  let start = -1;
  let openChar = "{";
  let closeChar = "}";

  if (objStart !== -1 && (arrStart === -1 || objStart < arrStart)) {
    start = objStart;
  } else if (arrStart !== -1) {
    start = arrStart;
    openChar = "[";
    closeChar = "]";
  }

  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\" && inString) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;

    if (ch === openChar) depth++;
    else if (ch === closeChar) {
      depth--;
      if (depth === 0) {
        return text.slice(start, i + 1);
      }
    }
  }

  // Fallback to last closing brace/bracket if response was slightly truncated
  const lastClose = text.lastIndexOf(closeChar);
  return lastClose > start ? text.slice(start, lastClose + 1) : null;
}

export type SafeJsonResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; raw: string };

/**
 * Safely extracts, parses, and optionally validates JSON from a Gemini/AI response.
 */
export function safeParseAiJson<T>(
  input: unknown,
  validator?: (value: unknown) => T | null
): SafeJsonResult<T> {
  const raw = extractAiText(input);
  if (!raw) {
    return { ok: false, error: "AI returned an empty response.", raw: "" };
  }

  const cleaned = stripMarkdownFences(raw);
  const candidates: string[] = [cleaned];

  const extracted = extractBalancedJsonSubstring(cleaned);
  if (extracted && extracted !== cleaned) {
    candidates.push(extracted);
  }

  // Also try stripping // comments outside strings and trailing commas before } or ] as a safe recovery step
  for (const candidate of [...candidates]) {
    const noComments = candidate.replace(/("(?:\\.|[^"\\])*")|\/\/[^\r\n]*/g, (_m, str) => str || "");
    const noTrailingCommas = noComments.replace(/,\s*([}\]])/g, "$1");
    if (noTrailingCommas !== candidate) {
      candidates.push(noTrailingCommas);
    }
  }

  let parsed: unknown = undefined;
  let parseError = "Response did not contain valid JSON.";

  for (const candidate of candidates) {
    try {
      parsed = JSON.parse(candidate);
      parseError = "";
      break;
    } catch (err) {
      parseError = err instanceof Error ? err.message : "Invalid JSON";
    }
  }

  if (parseError) {
    return { ok: false, error: `Malformed AI JSON: ${parseError}`, raw };
  }

  if (validator) {
    const validated = validator(parsed);
    if (validated === null) {
      return { ok: false, error: "AI JSON did not match the expected structure.", raw };
    }
    return { ok: true, data: validated };
  }

  return { ok: true, data: parsed as T };
}

function parseValidScore(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (value < 0 || value > 100) return null;
  return Math.round(value);
}

function normalizeAtsTips(
  rawTips: unknown
): { type: "good" | "improve"; tip: string }[] {
  if (!Array.isArray(rawTips)) return [];
  const seen = new Set<string>();
  const result: { type: "good" | "improve"; tip: string }[] = [];

  for (const item of rawTips) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const tip = typeof rec.tip === "string" ? rec.tip.trim() : "";
    if (!tip) continue;
    const key = tip.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      type: rec.type === "good" ? "good" : "improve",
      tip,
    });
  }

  return result;
}

function normalizeDetailedTips(
  rawTips: unknown
): { type: "good" | "improve"; tip: string; explanation: string }[] {
  if (!Array.isArray(rawTips)) return [];
  const seen = new Set<string>();
  const result: { type: "good" | "improve"; tip: string; explanation: string }[] = [];

  for (const item of rawTips) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const tip = typeof rec.tip === "string" ? rec.tip.trim() : "";
    const explanation = typeof rec.explanation === "string" ? rec.explanation.trim() : "";
    if (!tip || !explanation) continue;

    const key = tip.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    result.push({
      type: rec.type === "good" ? "good" : "improve",
      tip,
      explanation,
    });
  }

  return result;
}

function normalizeStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(trimmed);
    }
  }
  return result;
}

/**
 * Strictly validates and normalizes the Resume Analysis JSON returned by Gemini.
 * Rejects incomplete responses with missing/out-of-range scores or empty sections
 * instead of silently filling default scores.
 * Computes overallScore deterministically as the rounded mean of the 4 Resume Quality
 * categories (toneAndStyle, content, structure, skills), keeping ATS separate.
 */
export function normalizeResumeFeedback(raw: unknown): Feedback | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }

  const obj = raw as Record<string, unknown>;
  const atsRaw = (obj.ATS && typeof obj.ATS === "object" ? obj.ATS : null) as Record<string, unknown> | null;
  const toneRaw = (obj.toneAndStyle && typeof obj.toneAndStyle === "object"
    ? obj.toneAndStyle
    : null) as Record<string, unknown> | null;
  const contentRaw = (obj.content && typeof obj.content === "object"
    ? obj.content
    : null) as Record<string, unknown> | null;
  const structureRaw = (obj.structure && typeof obj.structure === "object"
    ? obj.structure
    : null) as Record<string, unknown> | null;
  const skillsRaw = (obj.skills && typeof obj.skills === "object"
    ? obj.skills
    : null) as Record<string, unknown> | null;

  if (!atsRaw || !toneRaw || !contentRaw || !structureRaw || !skillsRaw) {
    return null;
  }

  const atsScore = parseValidScore(atsRaw.score);
  const toneScore = parseValidScore(toneRaw.score);
  const contentScore = parseValidScore(contentRaw.score);
  const structureScore = parseValidScore(structureRaw.score);
  const skillsScore = parseValidScore(skillsRaw.score);

  if (
    atsScore === null ||
    toneScore === null ||
    contentScore === null ||
    structureScore === null ||
    skillsScore === null
  ) {
    return null;
  }

  // If overallScore was provided, verify it is also a valid 0..100 number
  if (obj.overallScore !== undefined && parseValidScore(obj.overallScore) === null) {
    return null;
  }

  const atsTips = normalizeAtsTips(atsRaw.tips);
  const toneTips = normalizeDetailedTips(toneRaw.tips);
  const contentTips = normalizeDetailedTips(contentRaw.tips);
  const structureTips = normalizeDetailedTips(structureRaw.tips);
  const skillsTips = normalizeDetailedTips(skillsRaw.tips);

  if (
    atsTips.length === 0 ||
    toneTips.length === 0 ||
    contentTips.length === 0 ||
    structureTips.length === 0 ||
    skillsTips.length === 0
  ) {
    return null;
  }

  const skillGapRaw = (obj.skill_gap && typeof obj.skill_gap === "object"
    ? obj.skill_gap
    : {}) as Record<string, unknown>;

  const foundSkills = normalizeStringArray(skillGapRaw.found_skills);
  const foundSet = new Set(foundSkills.map((s) => s.toLowerCase()));
  const missingSkills = normalizeStringArray(skillGapRaw.missing_skills).filter(
    (s) => !foundSet.has(s.toLowerCase())
  );

  // Documented calculation: overallScore is the mean of the 4 Resume Quality scores
  const overallScore = Math.round((toneScore + contentScore + structureScore + skillsScore) / 4);

  return {
    overallScore,
    ATS: {
      score: atsScore,
      tips: atsTips,
    },
    toneAndStyle: {
      score: toneScore,
      tips: toneTips,
    },
    content: {
      score: contentScore,
      tips: contentTips,
    },
    structure: {
      score: structureScore,
      tips: structureTips,
    },
    skills: {
      score: skillsScore,
      tips: skillsTips,
    },
    skill_gap: {
      found_skills: foundSkills,
      missing_skills: missingSkills,
    },
  };
}
