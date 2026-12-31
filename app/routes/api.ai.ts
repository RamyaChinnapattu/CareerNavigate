import type { ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { GoogleGenerativeAI, type GenerationConfig } from "@google/generative-ai";
import { requireUser } from "~/lib/server/auth.server";
import { ensureEnvLoaded } from "~/lib/server/env.server";
import { checkSlidingWindowRateLimit, isAllowedOrigin } from "~/lib/server/security.server";

interface NormalizedMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

const GEMINI_TIMEOUT_MS = 45_000;
const GEMINI_MAX_TRANSIENT_RETRIES = 2;
const GEMINI_BASE_RETRY_DELAY_MS = 1_000;
const MAX_PROMPT_CHARS = 35_000;
const AI_RATE_LIMIT_WINDOW_MS = 60_000;
const AI_RATE_LIMIT_MAX_REQUESTS = 20;
const aiRateLimitStore = new Map<string, number[]>();

/**
 * Shared baseline system instructions applied to all Gemini requests in CareerNavigate
 * to enforce factual grounding, non-fabrication, personalization, and professional tone.
 */
const CAREERNAVIGATE_SYSTEM_INSTRUCTION = `You are CareerNavigate AI, acting as a professional career counselor, resume analyst, career development advisor, skill development assistant, job preparation assistant, and career planning assistant.

CORE PRINCIPLES:
1. ACCURACY & NON-FABRICATION:
   - Give factually accurate, realistic, and reasonable answers.
   - Never invent user qualifications, education, skills, work experience, projects, certifications, or achievements.
   - Never claim the user has experience or knowledge not present in the provided information.
   - Never treat missing resume information as proof that the user lacks a skill or experience.
   - Clearly distinguish verified facts from assumptions and recommendations.
   - If essential information is missing, explicitly acknowledge the limitation.
   - Avoid unsupported guarantees about employment, salaries, promotions, or timelines.

2. RELEVANCE & PERSONALIZATION:
   - Answer the user's actual question directly and focus on the requested task.
   - Use provided resume content, education, skills, projects, experience, target roles, and goals when available.
   - Avoid generic filler, unrelated career suggestions, and repetitive explanations.
   - Keep recommendations appropriate to the user's actual career level.

3. PROFESSIONAL COMMUNICATION:
   - Use clear, practical, actionable language without excessive motivational hype.
   - Explain why recommendations matter instead of merely listing items.
   - Use structured sections and bullet points when helpful, or natural conversational prose when appropriate.`;

class AiGatewayError extends Error {
  status: number;
  retryable: boolean;

  constructor(message: string, status = 503, retryable = false) {
    super(message);
    this.name = "AiGatewayError";
    this.status = status;
    this.retryable = retryable;
  }
}

function normalizePromptToMessages(prompt: unknown): NormalizedMessage[] {
  if (typeof prompt === "string") {
    const trimmed = prompt.trim();
    return trimmed ? [{ role: "user", content: trimmed }] : [];
  }

  if (!Array.isArray(prompt)) {
    return [];
  }

  const normalized: NormalizedMessage[] = [];
  for (const item of prompt) {
    if (!item || typeof item !== "object") continue;
    const msg = item as Record<string, unknown>;
    const rawRole = msg.role;
    const role: "system" | "user" | "assistant" =
      rawRole === "system" || rawRole === "assistant" ? rawRole : "user";

    let text = "";
    if (typeof msg.content === "string") {
      text = msg.content;
    } else if (Array.isArray(msg.content)) {
      text = msg.content
        .map((part) => {
          if (typeof part === "string") return part;
          if (part && typeof part === "object") {
            const p = part as Record<string, unknown>;
            if (p.type === "text" && typeof p.text === "string") return p.text;
          }
          return "";
        })
        .filter(Boolean)
        .join("\n");
    }

    if (text.trim()) {
      normalized.push({ role, content: text });
    }
  }

  return normalized;
}

function buildGeminiGenerationConfig(options?: Record<string, unknown>): GenerationConfig {
  const config: GenerationConfig = {
    temperature: 0.3,
    maxOutputTokens: 2048,
  };

  if (!options) return config;

  if (typeof options.temperature === "number" && Number.isFinite(options.temperature)) {
    config.temperature = Math.min(1.5, Math.max(0, options.temperature));
  }

  const rawMaxTokens =
    typeof options.maxOutputTokens === "number"
      ? options.maxOutputTokens
      : typeof options.max_tokens === "number"
      ? options.max_tokens
      : undefined;
  if (typeof rawMaxTokens === "number" && Number.isFinite(rawMaxTokens) && rawMaxTokens > 0) {
    config.maxOutputTokens = Math.min(8192, Math.max(64, Math.floor(rawMaxTokens)));
  }

  if (options.responseMimeType === "application/json" || options.responseFormat === "json") {
    config.responseMimeType = "application/json";
  }

  return config;
}

function mapGeminiError(err: unknown): AiGatewayError {
  if (err instanceof AiGatewayError) return err;

  const status =
    err && typeof err === "object" && "status" in err && typeof (err as { status: unknown }).status === "number"
      ? (err as { status: number }).status
      : undefined;
  const errName = err instanceof Error ? err.name : "";
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();

  if (
    errName === "TimeoutError" ||
    errName === "AbortError" ||
    /timed?\s*out|aborted/i.test(msg)
  ) {
    return new AiGatewayError(
      "Gemini request timed out. Please try again in a moment.",
      504,
      true
    );
  }

  if (status === 429 || lower.includes("429") || lower.includes("quota") || lower.includes("resource_exhausted")) {
    return new AiGatewayError(
      "Gemini API rate limit or free-tier quota reached. Please wait a moment and try again.",
      429,
      false
    );
  }

  if (status === 401 || status === 403 || lower.includes("api key") || lower.includes("permission")) {
    return new AiGatewayError(
      "Gemini API authentication failed. Please check the server GEMINI_API_KEY configuration.",
      503,
      false
    );
  }

  if (status === 404 || lower.includes("404") || lower.includes("not found")) {
    return new AiGatewayError(
      "Configured Gemini model is unavailable. Please verify GEMINI_MODEL in .env.",
      503,
      false
    );
  }

  if (status === 400) {
    return new AiGatewayError(
      "Gemini rejected the request format. Please check your input and try again.",
      400,
      false
    );
  }

  const isTransient =
    (typeof status === "number" && status >= 500) ||
    lower.includes("fetch failed") ||
    lower.includes("econnreset") ||
    lower.includes("etimedout") ||
    lower.includes("unavailable");

  return new AiGatewayError(
    isTransient
      ? "Unable to reach Gemini right now. Please check your connection and try again."
      : `Gemini request failed: ${msg.slice(0, 200)}`,
    503,
    isTransient
  );
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new AiGatewayError(`${label} timed out after ${Math.round(ms / 1000)}s.`, 504, true));
        }, ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function runOllamaChat(
  messages: NormalizedMessage[],
  options?: Record<string, unknown>
): Promise<string> {
  ensureEnvLoaded();
  const baseUrl = (process.env.OLLAMA_BASE_URL?.trim() || "http://127.0.0.1:11434").replace(
    /\/+$/,
    ""
  );
  const model = process.env.OLLAMA_MODEL?.trim() || "qwen2.5:3b";

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(300_000),
      body: JSON.stringify({
        model,
        messages,
        stream: false,
        keep_alive: "30m",
        options: {
          num_ctx: 4096,
          temperature: typeof options?.temperature === "number" ? options.temperature : 0.3,
        },
      }),
    });
  } catch (err) {
    const errName = err instanceof Error ? err.name : "";
    const msg = err instanceof Error ? err.message : String(err);
    const isTimeout =
      errName === "TimeoutError" ||
      errName === "AbortError" ||
      /timed?\s*out|aborted/i.test(msg);

    if (isTimeout) {
      throw new AiGatewayError(
        `Ollama timed out after 5 minutes while running '${model}'. Try a smaller/faster model (e.g., qwen2.5:3b) or wait for the model to finish warming up.`,
        504,
        false
      );
    }

    throw new AiGatewayError(
      `Local Ollama server is not reachable at ${baseUrl}. Start Ollama and pull the model with: ollama pull ${model} (${msg})`,
      503,
      false
    );
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new AiGatewayError(
      `Ollama returned HTTP ${response.status}${errText ? `: ${errText.slice(0, 300)}` : ""}`,
      503,
      false
    );
  }

  const data = (await response.json()) as {
    message?: { content?: string };
    error?: string;
  };
  if (data.error) {
    throw new AiGatewayError(`Ollama error: ${data.error}`, 503, false);
  }

  return data.message?.content || "";
}

async function runGeminiChatOnce(
  messages: NormalizedMessage[],
  options?: Record<string, unknown>
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new AiGatewayError("GEMINI_API_KEY is not configured in .env", 503, false);
  }

  const modelName = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
  const featureSystemParts = messages.filter((m) => m.role === "system").map((m) => m.content);
  const combinedSystemInstruction = [CAREERNAVIGATE_SYSTEM_INSTRUCTION, ...featureSystemParts]
    .filter(Boolean)
    .join("\n\n---\n\n");

  const nonSystem = messages.filter((m) => m.role !== "system");

  // Merge consecutive messages with the same role, then drop any leading model messages
  const merged: Array<{ role: "user" | "model"; content: string }> = [];
  for (const m of nonSystem) {
    const role: "user" | "model" = m.role === "assistant" ? "model" : "user";
    const last = merged[merged.length - 1];
    if (last && last.role === role) {
      last.content = `${last.content}\n\n${m.content}`;
    } else {
      merged.push({ role, content: m.content });
    }
  }

  while (merged.length > 0 && merged[0].role !== "user") {
    merged.shift();
  }

  if (merged.length === 0) {
    throw new AiGatewayError("No user prompt provided", 400, false);
  }

  const generationConfig = buildGeminiGenerationConfig(options);
  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({
    model: modelName,
    systemInstruction: combinedSystemInstruction,
    generationConfig,
  });

  const controller = new AbortController();
  const requestOptions = { signal: controller.signal, timeout: GEMINI_TIMEOUT_MS };

  let result;
  try {
    if (merged.length === 1) {
      result = await withTimeout(
        model.generateContent(merged[0].content, requestOptions),
        GEMINI_TIMEOUT_MS,
        "Gemini request"
      );
    } else {
      const history = merged.slice(0, -1).map((m) => ({
        role: m.role,
        parts: [{ text: m.content }],
      }));
      const latest = merged[merged.length - 1].content;
      const chat = model.startChat({ history });
      result = await withTimeout(
        chat.sendMessage(latest, requestOptions),
        GEMINI_TIMEOUT_MS,
        "Gemini chat"
      );
    }
  } catch (err) {
    controller.abort();
    throw mapGeminiError(err);
  }

  const candidate = result.response.candidates?.[0];
  const finishReason = candidate?.finishReason;
  if (finishReason === "SAFETY" || finishReason === "RECITATION") {
    throw new AiGatewayError(
      "The response was blocked by Gemini safety filters. Please rephrase your request.",
      422,
      false
    );
  }

  const text = result.response.text()?.trim() || "";
  if (!text) {
    throw new AiGatewayError("Gemini returned an empty response.", 503, true);
  }

  return text;
}

async function runGeminiChat(
  messages: NormalizedMessage[],
  options?: Record<string, unknown>
): Promise<string> {
  let lastError: AiGatewayError | null = null;

  for (let attempt = 0; attempt <= GEMINI_MAX_TRANSIENT_RETRIES; attempt++) {
    try {
      return await runGeminiChatOnce(messages, options);
    } catch (err) {
      const mapped = mapGeminiError(err);
      lastError = mapped;
      // Only retry transient network/5xx/empty-response/timeout errors; never retry 429, 4xx, or safety blocks.
      if (!mapped.retryable || attempt >= GEMINI_MAX_TRANSIENT_RETRIES) {
        throw mapped;
      }
      const backoffMs = GEMINI_BASE_RETRY_DELAY_MS * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
    }
  }

  throw lastError ?? new AiGatewayError("Gemini request failed after retries.", 503, false);
}

export async function action({ request }: ActionFunctionArgs) {
  ensureEnvLoaded();

  if (!isAllowedOrigin(request)) {
    return json({ error: "Forbidden origin" }, { status: 403 });
  }

  const user = requireUser(request);

  if (request.method !== "POST") {
    return json({ error: "Method not allowed" }, { status: 405 });
  }

  const { limited, retryAfterSec } = checkSlidingWindowRateLimit(
    aiRateLimitStore,
    user.uuid,
    AI_RATE_LIMIT_WINDOW_MS,
    AI_RATE_LIMIT_MAX_REQUESTS
  );
  if (limited) {
    return json(
      { error: "Too many AI requests. Please wait a moment and try again." },
      { status: 429, headers: { "Retry-After": String(retryAfterSec) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  const record = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const messages = normalizePromptToMessages(record.prompt);
  if (messages.length === 0) {
    return json({ error: "Missing or empty prompt" }, { status: 400 });
  }

  const totalChars = messages.reduce((sum, m) => sum + m.content.length, 0);
  if (totalChars > MAX_PROMPT_CHARS) {
    return json(
      { error: `Prompt exceeds the ${MAX_PROMPT_CHARS.toLocaleString()}-character limit.` },
      { status: 413 }
    );
  }

  const options =
    record.options && typeof record.options === "object"
      ? (record.options as Record<string, unknown>)
      : undefined;

  const provider = (process.env.AI_PROVIDER?.trim() || "ollama").toLowerCase();

  try {
    const content =
      provider === "gemini"
        ? await runGeminiChat(messages, options)
        : await runOllamaChat(messages, options);

    return json({
      index: 0,
      message: {
        role: "assistant",
        content,
        refusal: null,
        annotations: [],
      },
      logprobs: null,
      finish_reason: "stop",
      usage: [],
      via_ai_chat_service: false,
    });
  } catch (err) {
    const status = err instanceof AiGatewayError ? err.status : 503;
    const message = err instanceof Error ? err.message : "AI request failed";
    console.error("AI chat error:", message);
    return json({ error: message }, { status });
  }
}

export function loader() {
  return json({ error: "Method not allowed" }, { status: 405 });
}
