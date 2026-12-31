export interface ParsedDatePoint {
  year: number;
  month: number | null; // 1-12, or null if year-only
  raw: string;
}

export interface TimelineEntry {
  rawRange: string;
  contextLine: string;
  category: "education" | "experience";
  start: ParsedDatePoint;
  end: ParsedDatePoint | null; // null when ongoing
  isOngoing: boolean;
  isReversed: boolean;
  isFutureStart: boolean;
  isFutureEnd: boolean;
}

export interface TimelineOverlap {
  entryA: string;
  entryB: string;
  note: string;
}

export interface ResumeTimelineSummary {
  referenceDate: string;
  entries: TimelineEntry[];
  reversedEntries: TimelineEntry[];
  futureEntries: TimelineEntry[];
  overlaps: TimelineOverlap[];
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

const DATE_TOKEN =
  "(?:(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\s+\\d{4}|(?:0?[1-9]|1[0-2])\\/\\d{4}|\\d{4})";
const END_TOKEN = `(?:${DATE_TOKEN}|present|current|ongoing|now)`;
const RANGE_REGEX = new RegExp(`(${DATE_TOKEN})\\s*(?:-|–|—|to)\\s*(${END_TOKEN})`, "gi");

function parseDatePoint(raw: string): ParsedDatePoint | null {
  const trimmed = raw.trim();
  const slashMatch = trimmed.match(/^(0?[1-9]|1[0-2])\/(\d{4})$/);
  if (slashMatch) {
    return {
      month: Number(slashMatch[1]),
      year: Number(slashMatch[2]),
      raw: trimmed,
    };
  }

  const monthYearMatch = trimmed.match(/^([a-zA-Z]+)\s+(\d{4})$/);
  if (monthYearMatch) {
    const month = MONTH_MAP[monthYearMatch[1].toLowerCase()];
    if (!month) return null;
    return {
      month,
      year: Number(monthYearMatch[2]),
      raw: trimmed,
    };
  }

  const yearMatch = trimmed.match(/^(\d{4})$/);
  if (yearMatch) {
    return {
      month: null,
      year: Number(yearMatch[1]),
      raw: trimmed,
    };
  }

  return null;
}

function toMonthIndex(point: ParsedDatePoint, isEndBoundary: boolean): number {
  const m = point.month ?? (isEndBoundary ? 12 : 1);
  return point.year * 12 + (m - 1);
}

function isAfterReferenceMonth(point: ParsedDatePoint, refDate: Date): boolean {
  const refYear = refDate.getFullYear();
  const refMonth = refDate.getMonth() + 1;
  if (point.year > refYear) return true;
  if (point.year < refYear) return false;
  if (point.month === null) return false; // Same year without month is not flagged as future
  return point.month > refMonth;
}

function classifyLineCategory(line: string, currentSection: "education" | "experience"): "education" | "experience" {
  const lower = line.toLowerCase();
  if (
    /\b(b\.?tech|b\.?e\.?|b\.?sc|b\.?com|bba|m\.?tech|m\.?sc|mba|ph\.?d|bachelor|master|university|college|institute|school|degree|cgpa|gpa|graduat|expected)\b/.test(
      lower
    )
  ) {
    return "education";
  }
  if (
    /\b(intern|internship|engineer|developer|analyst|coordinator|trainee|consultant|manager|associate|freelance|worked at|experience)\b/.test(
      lower
    )
  ) {
    return "experience";
  }
  return currentSection;
}

/**
 * Deterministically extracts date ranges, ongoing roles, future dates, reversed ranges,
 * and potentially overlapping employment/internship intervals from resume text.
 */
export function analyzeResumeTimeline(
  resumeText: string,
  referenceDate = new Date()
): ResumeTimelineSummary {
  const entries: TimelineEntry[] = [];
  const lines = resumeText.split(/\r?\n/);
  let currentSection: "education" | "experience" = "experience";

  const refMonthIdx = referenceDate.getFullYear() * 12 + referenceDate.getMonth();

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const upper = line.toUpperCase();
    if (/^EDUCATION\b/.test(upper)) {
      currentSection = "education";
    } else if (/^(EXPERIENCE|WORK EXPERIENCE|INTERNSHIPS?|EMPLOYMENT)\b/.test(upper)) {
      currentSection = "experience";
    }

    RANGE_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = RANGE_REGEX.exec(line)) !== null) {
      const startRaw = match[1];
      const endRaw = match[2];
      const start = parseDatePoint(startRaw);
      if (!start) continue;

      const isOngoing = /^(present|current|ongoing|now)$/i.test(endRaw.trim());
      const end = isOngoing ? null : parseDatePoint(endRaw);
      if (!isOngoing && !end) continue;

      const startIdx = toMonthIndex(start, false);
      const endIdx = isOngoing ? refMonthIdx : toMonthIndex(end!, true);

      const isReversed = !isOngoing && end !== null && startIdx > endIdx;
      const isFutureStart = isAfterReferenceMonth(start, referenceDate);
      const isFutureEnd = !isOngoing && end !== null && isAfterReferenceMonth(end, referenceDate);

      entries.push({
        rawRange: match[0],
        contextLine: line.slice(0, 140),
        category: classifyLineCategory(line, currentSection),
        start,
        end,
        isOngoing,
        isReversed,
        isFutureStart,
        isFutureEnd,
      });
    }
  }

  const reversedEntries = entries.filter((e) => e.isReversed);
  const futureEntries = entries.filter((e) => e.isFutureStart || e.isFutureEnd);

  // Check overlapping intervals ONLY among valid, non-reversed experience entries
  const expEntries = entries.filter((e) => e.category === "experience" && !e.isReversed);
  const overlaps: TimelineOverlap[] = [];

  for (let i = 0; i < expEntries.length; i++) {
    for (let j = i + 1; j < expEntries.length; j++) {
      const a = expEntries[i];
      const b = expEntries[j];
      const aStart = toMonthIndex(a.start, false);
      const aEnd = a.isOngoing ? refMonthIdx : toMonthIndex(a.end!, true);
      const bStart = toMonthIndex(b.start, false);
      const bEnd = b.isOngoing ? refMonthIdx : toMonthIndex(b.end!, true);

      // Strict overlap (> 0 months beyond a single boundary month handoff)
      if (aStart < bEnd && bStart < aEnd) {
        overlaps.push({
          entryA: `${a.rawRange} (${a.contextLine})`,
          entryB: `${b.rawRange} (${b.contextLine})`,
          note: "Overlapping dates detected; could be concurrent part-time, internship, or freelance work — ask candidate to clarify if needed.",
        });
      }
    }
  }

  return {
    referenceDate: referenceDate.toISOString().slice(0, 10),
    entries,
    reversedEntries,
    futureEntries,
    overlaps,
  };
}

/**
 * Formats the deterministic timeline analysis into a concise prompt block for Gemini.
 */
export function formatTimelineSummaryForPrompt(summary: ResumeTimelineSummary): string {
  if (summary.entries.length === 0) {
    return `No explicit date ranges were detected in the extracted text (reference date: ${summary.referenceDate}). Do not invent dates; note missing dates only if relevant.`;
  }

  const lines: string[] = [
    `Reference date: ${summary.referenceDate}`,
    `Detected date ranges (${summary.entries.length}): ${summary.entries
      .slice(0, 8)
      .map((e) => `[${e.category}] ${e.rawRange}${e.isOngoing ? " (ongoing)" : ""}`)
      .join("; ")}`,
  ];

  if (summary.reversedEntries.length > 0) {
    lines.push(
      `Confirmed reversed date ranges (start after end): ${summary.reversedEntries
        .map((e) => e.rawRange)
        .join(", ")}`
    );
  }
  if (summary.futureEntries.length > 0) {
    lines.push(
      `Future-dated entries (require verification, do not assume error): ${summary.futureEntries
        .map((e) => e.rawRange)
        .join(", ")}`
    );
  }
  if (summary.overlaps.length > 0) {
    lines.push(
      `Potential overlapping experience periods (present neutrally as verification questions, not accusations): ${summary.overlaps
        .map((o) => `${o.entryA} <-> ${o.entryB}`)
        .join(" | ")}`
    );
  }

  return lines.join("\n");
}
