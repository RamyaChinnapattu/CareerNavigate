import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { getDb } from "./db.server";

export interface AuthUser {
  uuid: string;
  username: string;
  email: string;
}

const SESSION_COOKIE_NAME = "cn_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function getSessionSecret(): string {
  return process.env.SESSION_SECRET?.trim() || "dev-insecure-fallback-change-in-env";
}

function signSessionId(sessionId: string): string {
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(sessionId)
    .digest("hex");
  return `${sessionId}.${sig}`;
}

function verifySignedSessionId(cookieValue: string): string | null {
  const dotIdx = cookieValue.lastIndexOf(".");
  if (dotIdx <= 0) return null;

  const sessionId = cookieValue.slice(0, dotIdx);
  const providedSig = cookieValue.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(sessionId)
    .digest("hex");

  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length) return null;
  if (!crypto.timingSafeEqual(a, b)) return null;

  return sessionId;
}

function parseCookies(request: Request): Record<string, string> {
  const header = request.headers.get("cookie");
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function isHttpsRequest(request: Request): boolean {
  const proto = request.headers.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0].trim() === "https";
  return request.url.startsWith("https://");
}

export function createSessionCookie(userId: string, request: Request): string {
  const db = getDb();
  const sessionId = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

  db.prepare(
    `INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`
  ).run(sessionId, userId, expiresAt.toISOString(), now.toISOString());

  const signed = signSessionId(sessionId);
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const secureFlag = isHttpsRequest(request) ? "; Secure" : "";

  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(signed)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secureFlag}`;
}

export function clearSessionCookie(request: Request): string {
  const cookies = parseCookies(request);
  const rawCookie = cookies[SESSION_COOKIE_NAME];
  if (rawCookie) {
    const sessionId = verifySignedSessionId(rawCookie);
    if (sessionId) {
      const db = getDb();
      db.prepare(`DELETE FROM sessions WHERE id = ?`).run(sessionId);
    }
  }

  const secureFlag = isHttpsRequest(request) ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag}`;
}

export function getSessionUser(request: Request): AuthUser | null {
  const cookies = parseCookies(request);
  const rawCookie = cookies[SESSION_COOKIE_NAME];
  if (!rawCookie) return null;

  const sessionId = verifySignedSessionId(rawCookie);
  if (!sessionId) return null;

  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.id, u.username, u.email, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = ?`
    )
    .get(sessionId) as
    | { id: string; username: string; email: string; expires_at: string }
    | undefined;

  if (!row) return null;

  if (Date.parse(row.expires_at) <= Date.now()) {
    db.prepare(`DELETE FROM sessions WHERE id = ?`).run(sessionId);
    return null;
  }

  return {
    uuid: row.id,
    username: row.username,
    email: row.email,
  };
}

export function requireUser(request: Request): AuthUser {
  const user = getSessionUser(request);
  if (!user) {
    throw new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }
  return user;
}

export async function registerUser(input: {
  username: string;
  email: string;
  password: string;
}): Promise<{ user?: AuthUser; error?: string; status?: number }> {
  const username = input.username.trim();
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (username.length < 3 || username.length > 32 || !/^[a-zA-Z0-9_.-]+$/.test(username)) {
    return {
      error: "Username must be 3–32 characters (letters, numbers, _, ., - only).",
      status: 400,
    };
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Please enter a valid email address.", status: 400 };
  }

  if (password.length < 6 || password.length > 128) {
    return { error: "Password must be at least 6 characters.", status: 400 };
  }

  const db = getDb();
  const existing = db
    .prepare(`SELECT id FROM users WHERE LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?)`)
    .get(email, username);

  if (existing) {
    return { error: "An account with that email or username already exists.", status: 409 };
  }

  const uuid = crypto.randomUUID();
  const passwordHash = await bcrypt.hash(password, 10);
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO users (id, username, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)`
  ).run(uuid, username, email, passwordHash, now);

  return {
    user: { uuid, username, email },
  };
}

export async function loginUser(input: {
  identifier: string;
  password: string;
}): Promise<{ user?: AuthUser; error?: string; status?: number }> {
  const identifier = input.identifier.trim();
  const password = input.password;

  if (!identifier || !password) {
    return { error: "Please enter your username/email and password.", status: 400 };
  }

  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, username, email, password_hash
       FROM users
       WHERE LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?)`
    )
    .get(identifier, identifier) as
    | { id: string; username: string; email: string; password_hash: string }
    | undefined;

  if (!row) {
    return { error: "Invalid username/email or password.", status: 401 };
  }

  const valid = await bcrypt.compare(password, row.password_hash);
  if (!valid) {
    return { error: "Invalid username/email or password.", status: 401 };
  }

  return {
    user: {
      uuid: row.id,
      username: row.username,
      email: row.email,
    },
  };
}
