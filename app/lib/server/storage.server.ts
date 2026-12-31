import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getDb, getStorageRoot } from "./db.server";

export interface StoredFileRecord {
  id: string;
  uid: string;
  name: string;
  path: string;
  is_dir: boolean;
  parent_id: string;
  parent_uid: string;
  created: number;
  modified: number;
  accessed: number;
  size: number;
  writable: boolean;
  mime_type: string;
}

function sanitizeSegment(segment: string): string {
  return segment.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function getUserUploadsDir(userId: string): string {
  const safeUser = sanitizeSegment(userId);
  const dir = path.resolve(getStorageRoot(), "uploads", safeUser);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function resolveSafeDiskPath(userId: string, storageKey: string): string {
  const userDir = getUserUploadsDir(userId);
  const cleanName = sanitizeSegment(path.basename(storageKey));
  const resolved = path.resolve(userDir, cleanName);
  if (!resolved.startsWith(userDir + path.sep) && resolved !== userDir) {
    throw new Error("Invalid file path");
  }
  return resolved;
}

export function saveUserFile(
  userId: string,
  originalName: string,
  buffer: Buffer,
  mimeType = "application/octet-stream"
): StoredFileRecord {
  const db = getDb();
  const id = crypto.randomUUID();
  const safeOriginal = sanitizeSegment(originalName || `file-${id}`);
  const uniqueName = `${id}-${safeOriginal}`;
  const logicalPath = `/${uniqueName}`;
  const diskPath = resolveSafeDiskPath(userId, uniqueName);
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();

  fs.writeFileSync(diskPath, buffer);

  db.prepare(
    `INSERT INTO files (id, user_id, name, path, disk_path, mime_type, size, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, userId, originalName, logicalPath, diskPath, mimeType, buffer.length, nowIso);

  return {
    id,
    uid: id,
    name: originalName,
    path: logicalPath,
    is_dir: false,
    parent_id: "root",
    parent_uid: "root",
    created: nowMs,
    modified: nowMs,
    accessed: nowMs,
    size: buffer.length,
    writable: true,
    mime_type: mimeType,
  };
}

export function readUserFile(
  userId: string,
  logicalPath: string
): { buffer: Buffer; mimeType: string; name: string } | null {
  const db = getDb();
  const row = db
    .prepare(`SELECT disk_path, mime_type, name FROM files WHERE user_id = ? AND path = ?`)
    .get(userId, logicalPath) as { disk_path: string; mime_type: string; name: string } | undefined;

  if (!row || !fs.existsSync(row.disk_path)) {
    return null;
  }

  return {
    buffer: fs.readFileSync(row.disk_path),
    mimeType: row.mime_type || "application/octet-stream",
    name: row.name,
  };
}

export function listUserFiles(userId: string): StoredFileRecord[] {
  const db = getDb();
  const rows = db
    .prepare(`SELECT id, name, path, mime_type, size, created_at FROM files WHERE user_id = ? ORDER BY created_at DESC`)
    .all(userId) as Array<{
    id: string;
    name: string;
    path: string;
    mime_type: string;
    size: number;
    created_at: string;
  }>;

  return rows.map((row) => {
    const ts = Date.parse(row.created_at) || Date.now();
    return {
      id: row.id,
      uid: row.id,
      name: row.name,
      path: row.path,
      is_dir: false,
      parent_id: "root",
      parent_uid: "root",
      created: ts,
      modified: ts,
      accessed: ts,
      size: row.size,
      writable: true,
      mime_type: row.mime_type,
    };
  });
}

export function deleteUserFile(userId: string, logicalPath: string): boolean {
  const db = getDb();
  const row = db
    .prepare(`SELECT disk_path FROM files WHERE user_id = ? AND path = ?`)
    .get(userId, logicalPath) as { disk_path: string } | undefined;

  if (!row) return false;

  if (fs.existsSync(row.disk_path)) {
    fs.unlinkSync(row.disk_path);
  }

  db.prepare(`DELETE FROM files WHERE user_id = ? AND path = ?`).run(userId, logicalPath);
  return true;
}

export function wipeUserFiles(userId: string): void {
  const db = getDb();
  const rows = db
    .prepare(`SELECT disk_path FROM files WHERE user_id = ?`)
    .all(userId) as Array<{ disk_path: string }>;

  for (const row of rows) {
    if (fs.existsSync(row.disk_path)) {
      fs.unlinkSync(row.disk_path);
    }
  }

  db.prepare(`DELETE FROM files WHERE user_id = ?`).run(userId);
}
