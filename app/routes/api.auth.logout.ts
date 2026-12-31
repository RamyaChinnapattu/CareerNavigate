import type { ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { clearSessionCookie } from "~/lib/server/auth.server";

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== "POST") {
    return json({ error: "Method not allowed" }, { status: 405 });
  }

  const cookie = clearSessionCookie(request);
  return json(
    { ok: true },
    {
      status: 200,
      headers: { "Set-Cookie": cookie },
    }
  );
}

export function loader() {
  return json({ error: "Method not allowed" }, { status: 405 });
}
