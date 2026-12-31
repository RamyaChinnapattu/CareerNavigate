import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { requireUser } from "~/lib/server/auth.server";
import { isAllowedOrigin } from "~/lib/server/security.server";
import {
  deleteUserFile,
  listUserFiles,
  readUserFile,
  saveUserFile,
  wipeUserFiles,
} from "~/lib/server/storage.server";

function isValidLogicalFilePath(filePath: string): boolean {
  if (!filePath || filePath.length > 512) return false;
  if (filePath.includes("..") || filePath.includes("\\") || filePath.includes("\0")) return false;
  return true;
}

const MAX_FILE_BYTES = 20 * 1024 * 1024; // 20 MB

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "text/plain",
]);

function isAllowedUpload(file: File): boolean {
  if (ALLOWED_MIME_TYPES.has(file.type)) return true;
  const lower = file.name.toLowerCase();
  return (
    lower.endsWith(".pdf") ||
    lower.endsWith(".png") ||
    lower.endsWith(".jpg") ||
    lower.endsWith(".jpeg") ||
    lower.endsWith(".webp") ||
    lower.endsWith(".txt")
  );
}

export function loader({ request }: LoaderFunctionArgs) {
  const user = requireUser(request);
  const url = new URL(request.url);
  const op = url.searchParams.get("op");
  const filePath = url.searchParams.get("path");

  if (op === "list" || !filePath) {
    const files = listUserFiles(user.uuid);
    return json({ files });
  }

  if (!isValidLogicalFilePath(filePath)) {
    return json({ error: "Invalid file path" }, { status: 400 });
  }

  const found = readUserFile(user.uuid, filePath);
  if (!found) {
    return json({ error: "File not found" }, { status: 404 });
  }

  return new Response(new Uint8Array(found.buffer), {
    status: 200,
    headers: {
      "Content-Type": found.mimeType,
      "Content-Length": String(found.buffer.length),
      "Cache-Control": "private, max-age=3600",
    },
  });
}

export async function action({ request }: ActionFunctionArgs) {
  if (!isAllowedOrigin(request)) {
    return json({ error: "Forbidden origin" }, { status: 403 });
  }

  const user = requireUser(request);

  if (request.method === "DELETE") {
    const url = new URL(request.url);
    const queryPath = url.searchParams.get("path");
    const op = url.searchParams.get("op");

    if (op === "wipe") {
      wipeUserFiles(user.uuid);
      return json({ ok: true });
    }

    let targetPath = queryPath || "";
    if (!targetPath) {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      if (typeof body.path === "string") targetPath = body.path;
    }

    if (!targetPath) {
      return json({ error: "Missing file path" }, { status: 400 });
    }
    if (!isValidLogicalFilePath(targetPath)) {
      return json({ error: "Invalid file path" }, { status: 400 });
    }

    deleteUserFile(user.uuid, targetPath);
    return json({ ok: true });
  }

  if (request.method !== "POST") {
    return json({ error: "Method not allowed" }, { status: 405 });
  }

  const contentType = request.headers.get("content-type") || "";
  if (!contentType.includes("multipart/form-data")) {
    return json({ error: "Expected multipart/form-data" }, { status: 400 });
  }

  const formData = await request.formData();
  const entries = formData.getAll("file");
  const uploadedFiles = entries.filter((entry): entry is File => entry instanceof File);

  if (uploadedFiles.length === 0) {
    return json({ error: "No file provided" }, { status: 400 });
  }

  const saved = [];
  for (const file of uploadedFiles) {
    if (file.size > MAX_FILE_BYTES) {
      return json(
        { error: `File "${file.name}" exceeds the 20 MB limit.` },
        { status: 413 }
      );
    }
    if (!isAllowedUpload(file)) {
      return json(
        { error: `Unsupported file type for "${file.name}". Allowed: PDF, PNG, JPEG, WEBP.` },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const mimeType =
      file.type ||
      (file.name.toLowerCase().endsWith(".pdf")
        ? "application/pdf"
        : file.name.toLowerCase().endsWith(".png")
        ? "image/png"
        : "application/octet-stream");

    saved.push(saveUserFile(user.uuid, file.name, buffer, mimeType));
  }

  return json({ file: saved[0], files: saved }, { status: 201 });
}
