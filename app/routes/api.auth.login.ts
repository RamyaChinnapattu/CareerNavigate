import type { ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { createSessionCookie, loginUser } from "~/lib/server/auth.server";

export async function action({ request }: ActionFunctionArgs) {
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
  const identifier = typeof record.identifier === "string" ? record.identifier : "";
  const password = typeof record.password === "string" ? record.password : "";

  const result = await loginUser({ identifier, password });
  if (!result.user) {
    return json({ error: result.error || "Sign in failed" }, { status: result.status || 401 });
  }

  const cookie = createSessionCookie(result.user.uuid, request);
  return json(
    { user: result.user },
    {
      status: 200,
      headers: { "Set-Cookie": cookie },
    }
  );
}

export function loader() {
  return json({ error: "Method not allowed" }, { status: 405 });
}
