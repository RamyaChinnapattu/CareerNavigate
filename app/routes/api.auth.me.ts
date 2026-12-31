import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { getSessionUser } from "~/lib/server/auth.server";

export function loader({ request }: LoaderFunctionArgs) {
  const user = getSessionUser(request);
  return json({ user });
}
