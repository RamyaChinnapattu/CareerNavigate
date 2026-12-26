// app/routes/api.jobs.ts
import type { ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";

interface Job {
  title: string;
  company_name: string;
  location: string;
  link: string;
}

// Note: Puter.js v2 manages authentication purely client-side against puter.com
// and does not provide a server-verifiable session cookie/token to this Node route.
// We mitigate abuse with strict input validation, same-origin checks, and IP rate limiting.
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
  if (!origin) return true; // Same-origin/server requests may omit Origin
  try {
    const originUrl = new URL(origin);
    const requestUrl = new URL(request.url);
    return originUrl.host === requestUrl.host;
  } catch {
    return false;
  }
}

export async function action({ request }: ActionFunctionArgs) {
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
    const apiKey = process.env.SERPAPI_API_KEY;
    if (!apiKey) {
      return json({ error: "Job search service is not configured" }, { status: 500 });
    }

    let searchQuery = title;
    if (mode === "intern") {
      searchQuery += " internship";
    }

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

    if (!response.ok) {
      return json({ error: "Upstream job search failed" }, { status: 502 });
    }

    const data = await response.json();

    if (data.error || !data.jobs_results) {
      return json({ jobs: [] });
    }

    const transformedJobs: Job[] = data.jobs_results
      .slice(0, 10)
      .map((job: any) => ({
        title: job.title,
        company_name: job.company_name,
        location: job.location,
        link: job.apply_link || job.related_links?.[0]?.link || job.share_link,
      }));

    return json({ jobs: transformedJobs });
  } catch {
    console.error("Job API error: failed to fetch jobs");
    return json({ error: "Failed to fetch jobs" }, { status: 500 });
  }
}

export function loader() {
  return json({ error: "Method not allowed" }, { status: 405 });
}