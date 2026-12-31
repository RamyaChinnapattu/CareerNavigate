import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { requireUser } from "~/lib/server/auth.server";
import { getDb } from "~/lib/server/db.server";

function globToSqlLike(pattern: string): string {
  // Escape SQL LIKE special chars (\, %, _), then convert glob * -> % and ? -> _
  const escaped = pattern
    .replace(/\\/g, "\\\\")
    .replace(/%/g, "\\%")
    .replace(/_/g, "\\_");
  return escaped.replace(/\*/g, "%").replace(/\?/g, "_");
}

export function loader({ request }: LoaderFunctionArgs) {
  const user = requireUser(request);
  const url = new URL(request.url);
  const op = url.searchParams.get("op") || "get";
  const db = getDb();

  if (op === "get") {
    const key = url.searchParams.get("key") || "";
    if (!key) {
      return json({ error: "Missing key" }, { status: 400 });
    }
    const row = db
      .prepare(`SELECT value FROM kv_store WHERE user_id = ? AND key = ?`)
      .get(user.uuid, key) as { value: string } | undefined;
    return json({ value: row ? row.value : null });
  }

  if (op === "list") {
    const pattern = url.searchParams.get("pattern") || "*";
    const returnValues = url.searchParams.get("returnValues") === "true";
    const likePattern = globToSqlLike(pattern);

    const rows = db
      .prepare(
        `SELECT key, value FROM kv_store
         WHERE user_id = ? AND key LIKE ? ESCAPE '\\'
         ORDER BY updated_at DESC`
      )
      .all(user.uuid, likePattern) as Array<{ key: string; value: string }>;

    if (returnValues) {
      return json({ items: rows });
    }
    return json({ items: rows.map((r) => r.key) });
  }

  return json({ error: "Invalid op" }, { status: 400 });
}

export async function action({ request }: ActionFunctionArgs) {
  const user = requireUser(request);

  if (request.method !== "POST") {
    return json({ error: "Method not allowed" }, { status: 405 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  const record = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const op = typeof record.op === "string" ? record.op : "";
  const db = getDb();

  if (op === "set") {
    const key = typeof record.key === "string" ? record.key : "";
    const value = typeof record.value === "string" ? record.value : "";
    if (!key) {
      return json({ error: "Missing key" }, { status: 400 });
    }
    db.prepare(
      `INSERT INTO kv_store (user_id, key, value, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, key) DO UPDATE SET
         value = excluded.value,
         updated_at = excluded.updated_at`
    ).run(user.uuid, key, value, new Date().toISOString());
    return json({ ok: true });
  }

  if (op === "delete") {
    const key = typeof record.key === "string" ? record.key : "";
    if (!key) {
      return json({ error: "Missing key" }, { status: 400 });
    }
    db.prepare(`DELETE FROM kv_store WHERE user_id = ? AND key = ?`).run(user.uuid, key);
    return json({ ok: true });
  }

  if (op === "flush") {
    db.prepare(`DELETE FROM kv_store WHERE user_id = ?`).run(user.uuid);
    return json({ ok: true });
  }

  return json({ error: "Invalid op" }, { status: 400 });
}
