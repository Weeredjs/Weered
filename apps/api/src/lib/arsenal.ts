// The Arsenal (James 2026-12-05: "fire the PDF you have pinned in your
// 'arsenal' on screen or a live spreadsheet"): a member's own shelf of files,
// put on the screen of a room they're in for everyone there to see.
//
// Files sit on the droplet's disk, one folder per member, named by a random
// id; the index is a file beside them. A file is read by its owner, or by
// someone in the room it's on screen in, while it's there. Nothing else.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { broadcast, onPresenceChange, rooms } from "./roomState";

export type Kind = "pdf" | "image" | "sheet" | "csv";
export type ArsenalFile = {
  id: string;
  ownerId: string;
  name: string;
  kind: Kind;
  mime: string;
  ext: string;
  size: number;
  at: number;
};

export const MAX_BYTES = 15 * 1024 * 1024;
export const MAX_FILES = 60;
/** All of one account's files together (hardening 2026-12-11: 60 x 15 MB was
 *  900 MB a person, with no end). */
export const MAX_ACCOUNT_BYTES = 250 * 1024 * 1024;
/** The disk Postgres shares is never filled from here: no new file below this
 *  much free space. */
const MIN_FREE_BYTES = () => Number(process.env.ARSENAL_MIN_FREE_GB ?? 10) * 1024 ** 3;

function diskLow(dir: string): boolean {
  try {
    const st = fs.statfsSync(dir);
    return st.bavail * st.bsize < MIN_FREE_BYTES();
  } catch {
    return false;
  }
}

const DIR = () => process.env.ARSENAL_DIR || "/opt/weered/arsenal";
const INDEX = () => path.join(DIR(), "index.json");

type Index = { files: Record<string, ArsenalFile> };
let cache: { mtime: number; idx: Index } | null = null;

function readIndex(): Index {
  try {
    const mtime = fs.statSync(INDEX()).mtimeMs;
    if (cache && cache.mtime === mtime) return cache.idx;
    const j = JSON.parse(fs.readFileSync(INDEX(), "utf8"));
    const idx: Index = j && typeof j.files === "object" ? j : { files: {} };
    cache = { mtime, idx };
    return idx;
  } catch {
    return { files: {} };
  }
}

function writeIndex(idx: Index) {
  fs.mkdirSync(DIR(), { recursive: true, mode: 0o700 });
  const tmp = `${INDEX()}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(idx), { mode: 0o600 });
  fs.renameSync(tmp, INDEX());
  cache = null;
}

/** What a file is, by its first bytes and its name. Anything else is refused. */
export function sniff(buf: Buffer, name: string): { kind: Kind; mime: string; ext: string } | null {
  const lower = name.toLowerCase();
  const head = buf.subarray(0, 8);
  if (head.subarray(0, 5).toString("latin1") === "%PDF-")
    return { kind: "pdf", mime: "application/pdf", ext: "pdf" };
  if (head[0] === 0x89 && head.subarray(1, 4).toString("latin1") === "PNG")
    return { kind: "image", mime: "image/png", ext: "png" };
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)
    return { kind: "image", mime: "image/jpeg", ext: "jpg" };
  if (
    head.subarray(0, 4).toString("latin1") === "RIFF" &&
    buf.subarray(8, 12).toString("latin1") === "WEBP"
  )
    return { kind: "image", mime: "image/webp", ext: "webp" };
  if (head[0] === 0x50 && head[1] === 0x4b && lower.endsWith(".xlsx"))
    return {
      kind: "sheet",
      mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ext: "xlsx",
    };
  if (lower.endsWith(".csv") && !buf.subarray(0, 4096).includes(0))
    return { kind: "csv", mime: "text/csv; charset=utf-8", ext: "csv" };
  return null;
}

export function cleanName(v: unknown): string {
  return (
    String(v ?? "")
      .replace(/[\u0000-\u001f\u007f<>"\\/]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120) || "File"
  );
}

export function filesOf(ownerId: string): ArsenalFile[] {
  return Object.values(readIndex().files)
    .filter((f) => f.ownerId === ownerId)
    .sort((a, b) => b.at - a.at);
}

export function fileById(id: string): ArsenalFile | null {
  return /^[a-f0-9]{24}$/.test(id) ? readIndex().files[id] || null : null;
}

const pathOf = (f: ArsenalFile) =>
  path.join(DIR(), f.ownerId.replace(/[^A-Za-z0-9_-]/g, ""), `${f.id}.${f.ext}`);

export function saveFile(ownerId: string, name: string, buf: Buffer): ArsenalFile | string {
  if (buf.length > MAX_BYTES) return "too_big";
  const t = sniff(buf, name);
  if (!t) return "type";
  const mine = filesOf(ownerId);
  if (mine.length >= MAX_FILES) return "full";
  if (mine.reduce((n, f) => n + (f.size || 0), 0) + buf.length > MAX_ACCOUNT_BYTES) return "full";
  fs.mkdirSync(DIR(), { recursive: true, mode: 0o700 });
  if (diskLow(DIR())) return "disk";
  const f: ArsenalFile = {
    id: crypto.randomBytes(12).toString("hex"),
    ownerId,
    name: cleanName(name),
    ...t,
    size: buf.length,
    at: Date.now(),
  };
  const p = pathOf(f);
  fs.mkdirSync(path.dirname(p), { recursive: true, mode: 0o700 });
  fs.writeFileSync(p, buf, { mode: 0o600 });
  const idx = readIndex();
  idx.files[f.id] = f;
  writeIndex(idx);
  return f;
}

export function readFileBytes(f: ArsenalFile): Buffer | null {
  try {
    return fs.readFileSync(pathOf(f));
  } catch {
    return null;
  }
}

export function removeFile(ownerId: string, id: string): boolean {
  const idx = readIndex();
  const f = idx.files[id];
  if (!f || f.ownerId !== ownerId) return false;
  delete idx.files[id];
  writeIndex(idx);
  try {
    fs.unlinkSync(pathOf(f));
  } catch {}
  for (const [roomId, s] of screens) if (s.fileId === id) setScreen(roomId, null);
  return true;
}

// ---- What's on a room's screen ----------------------------------------------

export type Screen = {
  fileId: string;
  name: string;
  kind: Kind;
  byId: string;
  by: string;
  at: number;
};
const screens = new Map<string, Screen>();

export function screenOf(roomId: string): Screen | null {
  return screens.get(roomId) || null;
}

export function screenFrame(roomId: string, s: Screen | null) {
  return s
    ? {
        type: "arsenal:screen",
        roomId,
        open: true,
        fileId: s.fileId,
        name: s.name,
        kind: s.kind,
        by: s.by,
        byId: s.byId,
      }
    : { type: "arsenal:screen", roomId, open: false };
}

export function setScreen(roomId: string, s: Screen | null) {
  if (s) screens.set(roomId, s);
  else screens.delete(roomId);
  const room: any = rooms.get(roomId);
  if (room) broadcast(room, screenFrame(roomId, s));
}

/** May this person read this file now: its owner, or someone in a room it's on screen in. */
export function mayRead(f: ArsenalFile, userId: string, roomId: string): boolean {
  if (f.ownerId === userId) return true;
  const s = screens.get(roomId);
  if (!s || s.fileId !== f.id) return false;
  const room: any = rooms.get(roomId);
  return !!room?.users?.has(userId);
}

// An empty room's screen goes dark.
onPresenceChange((room: any) => {
  const id = room?.roomId;
  if (!id || !screens.has(id)) return;
  let anyone = false;
  for (const uid of room.users?.keys() || []) if (uid !== "operator") anyone = true;
  if (!anyone) screens.delete(id);
});
