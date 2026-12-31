import type { ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { createSessionCookie, registerUser } from "~/lib/server/auth.server";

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
  const username = typeof record.username === "string" ? record.username : "";
  const email = typeof record.email === "string" ? record.email : "";
  const password = typeof record.password === "string" ? record.password : "";

  const result = await registerUser({ username, email, password });
  if (!result.user) {
    return json({ error: result.error || "Registration failed" }, { status: result.status || 400 });
  }

  const cookie = createSessionCookie(result.user.uuid, request);
  return json(
    { user: result.user },
    {
      status: 201,
      headers: { "Set-Cookie": cookie },
    }
  );
}

export function loader() {
  return json({ error: "Method not allowed" }, { status: 405 });
}
