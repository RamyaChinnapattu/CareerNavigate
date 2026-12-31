// app/routes/api.jobs.ts
import type { ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { requireUser } from "~/lib/server/auth.server";

interface Job {
  title: string;
  company_name: string;
  location: string;
  link: string;
}

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 15;
const rateLimitStore = new Map<string, number[]>();

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function isRateLimited(ip: string): { limited: boolean; retryAfterSec: number } {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const timestamps = (rateLimitStore.get(ip) || []).filter((ts) => ts > windowStart);

  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = timestamps[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000));
    rateLimitStore.set(ip, timestamps);
    return { limited: true, retryAfterSec };
  }

  timestamps.push(now);
  rateLimitStore.set(ip, timestamps);
  return { limited: false, retryAfterSec: 0 };
}

function isAllowedOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const originUrl = new URL(origin);
    const requestUrl = new URL(request.url);
    return originUrl.host === requestUrl.host;
  } catch {
    return false;
  }
}

async function fetchSerpApiJobs(searchQuery: string, apiKey: string): Promise<Job[] | null> {
  const url = new URL("https://serpapi.com/search");
  url.searchParams.append("engine", "google_jobs");
  url.searchParams.append("q", searchQuery);
  url.searchParams.append("location", "India");
  url.searchParams.append("google_domain", "google.co.in");
  url.searchParams.append("hl", "en");
  url.searchParams.append("gl", "in");
  url.searchParams.append("api_key", apiKey);

  const response = await fetch(url.toString(), {
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) return null;

  const data = await response.json();
  if (data.error || !Array.isArray(data.jobs_results)) return null;

  return data.jobs_results.slice(0, 10).map((job: any) => ({
    title: String(job.title || ""),
    company_name: String(job.company_name || ""),
    location: String(job.location || ""),
    link: String(job.apply_link || job.related_links?.[0]?.link || job.share_link || ""),
  }));
}

async function fetchFreeFallbackJobs(searchQuery: string, mode: "job" | "intern"): Promise<Job[]> {
  // Primary free no-key fallback: Remotive public remote jobs API
  try {
    const remotiveUrl = new URL("https://remotive.com/api/remote-jobs");
    remotiveUrl.searchParams.set("search", searchQuery);
    remotiveUrl.searchParams.set("limit", "10");

    const res = await fetch(remotiveUrl.toString(), {
      signal: AbortSignal.timeout(8_000),
    });

    if (res.ok) {
      const data = (await res.json()) as { jobs?: any[] };
      if (Array.isArray(data.jobs) && data.jobs.length > 0) {
        return data.jobs.slice(0, 10).map((job) => ({
          title: String(job.title || ""),
          company_name: String(job.company_name || "Unknown Company"),
          location: String(job.candidate_required_location || "Remote"),
          link: String(job.url || ""),
        }));
      }
    }
  } catch {
    // Fall through to Arbeitnow
  }

  // Secondary free no-key fallback: Arbeitnow public job board API
  try {
    const res = await fetch("https://www.arbeitnow.com/api/job-board-api", {
      signal: AbortSignal.timeout(8_000),
    });
    if (res.ok) {
      const data = (await res.json()) as { data?: any[] };
      if (Array.isArray(data.data)) {
        const keywords = searchQuery
          .toLowerCase()
          .split(/\s+/)
          .filter((w) => w.length > 2);

        const filtered = data.data.filter((job) => {
          const hay = `${job.title || ""} ${(job.tags || []).join(" ")}`.toLowerCase();
          const matchesQuery = keywords.length === 0 || keywords.some((k) => hay.includes(k));
          const matchesMode = mode !== "intern" || hay.includes("intern");
          return matchesQuery && matchesMode;
        });

        const pool = filtered.length > 0 ? filtered : data.data;
        return pool.slice(0, 10).map((job) => ({
          title: String(job.title || ""),
          company_name: String(job.company_name || "Unknown Company"),
          location: String(job.location || (job.remote ? "Remote" : "Worldwide")),
          link: String(job.url || ""),
        }));
      }
    }
  } catch {
    // Ignore fallback failure
  }

  return [];
}

export async function action({ request }: ActionFunctionArgs) {
  requireUser(request);

  if (!isAllowedOrigin(request)) {
    return json({ error: "Forbidden origin" }, { status: 403 });
  }

  const clientIp = getClientIp(request);
  const { limited, retryAfterSec } = isRateLimited(clientIp);
  if (limited) {
    return json(
      { error: "Too many requests. Please try again later." },
      { status: 429, headers: { "Retry-After": String(retryAfterSec) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  if (!body || typeof body !== "object") {
    return json({ error: "Invalid request payload" }, { status: 400 });
  }

  const rawTitle = (body as Record<string, unknown>).title;
  const rawMode = (body as Record<string, unknown>).mode;

  if (typeof rawTitle !== "string") {
    return json({ error: "Missing or invalid title" }, { status: 400 });
  }

  const title = rawTitle.replace(/[\r\n\t]/g, " ").trim();
  if (title.length < 2 || title.length > 100) {
    return json({ error: "Title must be between 2 and 100 characters" }, { status: 400 });
  }

  const mode = rawMode === undefined ? "job" : rawMode;
  if (mode !== "job" && mode !== "intern") {
    return json({ error: "Invalid mode; expected 'job' or 'intern'" }, { status: 400 });
  }

  try {
    let searchQuery = title;
    if (mode === "intern") {
      searchQuery += " internship";
    }

    const apiKey = process.env.SERPAPI_API_KEY?.trim();
    if (apiKey) {
      const serpJobs = await fetchSerpApiJobs(searchQuery, apiKey).catch(() => null);
      if (serpJobs && serpJobs.length > 0) {
        return json({ jobs: serpJobs, source: "serpapi" });
      }
    }

    const fallbackJobs = await fetchFreeFallbackJobs(title, mode);
    return json({ jobs: fallbackJobs, source: "free-fallback" });
  } catch {
    console.error("Job API error: failed to fetch jobs");
    return json({ error: "Failed to fetch jobs" }, { status: 500 });
  }
}

export function loader() {
  return json({ error: "Method not allowed" }, { status: 405 });
}
