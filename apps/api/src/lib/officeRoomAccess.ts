// Who may come into a room made through Reply All's room setup (James
// 2026-12-05: "select authorized parties ... private or confidential that
// tightens it up and locks it by default ... an icon on the lobby and module
// room list").
//
//   open          anyone on the floor walks in
//   private       off the room list for anyone not invited; the invited walk
//                 in; anyone else may knock (by its link) and the host decides
//   confidential  on the list with a shield, so people see it's in use; the
//                 invited walk in; other members are turned away; a guest (a
//                 client has no account) knocks and the host decides
//
// The door is the room's own lock, so the existing knock queue does the rest.
// Kept in a file beside the floors file, as the other office settings are.
import fs from "node:fs";
import { floatingOfficeIds } from "./myOffice";

export type Privacy = "open" | "private" | "confidential";
export const PRIVACIES: Privacy[] = ["open", "private", "confidential"];

export type RoomAccess = {
  privacy: Privacy;
  ownerId: string;
  /** Members invited in by id. */
  allowed: string[];
  at: number;
};

type Store = { rooms: Record<string, RoomAccess> };

const FILE = () => process.env.ROOM_ACCESS_FILE || "/opt/weered/office-room-access.json";
let cache: { mtime: number; store: Store } | null = null;

function readStore(): Store {
  const file = FILE();
  try {
    const mtime = fs.statSync(file).mtimeMs;
    if (cache && cache.mtime === mtime) return cache.store;
    const j = JSON.parse(fs.readFileSync(file, "utf8"));
    const store: Store = j && typeof j.rooms === "object" ? j : { rooms: {} };
    cache = { mtime, store };
    return store;
  } catch (e: any) {
    // No file yet: no room has settings. A file that can't be read keeps the
    // last settings read, rather than opening every private room (hardening
    // 2026-12-20).
    if (e?.code === "ENOENT") return { rooms: {} };
    return cache?.store || { rooms: {} };
  }
}

function writeStore(s: Store) {
  const file = FILE();
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(s), { mode: 0o600 });
  fs.renameSync(tmp, file);
  cache = null;
}

export function roomAccess(roomId: string): RoomAccess | null {
  return readStore().rooms[String(roomId || "")] || null;
}

export function setRoomAccess(roomId: string, a: RoomAccess | null) {
  const s = readStore();
  if (a) s.rooms[roomId] = { ...a, allowed: [...new Set(a.allowed)].slice(0, 200), at: Date.now() };
  else delete s.rooms[roomId];
  writeStore(s);
}

/** Invited in (or the one who made it). */
export function isInvited(roomId: string, userId: string): boolean {
  const a = roomAccess(roomId);
  return !!a && (a.ownerId === userId || a.allowed.includes(userId));
}

/** May this viewer see the room on a list? Private rooms show only to the invited. */
export function listedFor(roomId: string, viewerId: string | null): boolean {
  const a = roomAccess(roomId);
  if (!a || a.privacy !== "private") return true;
  return !!viewerId && (a.ownerId === viewerId || a.allowed.includes(viewerId));
}

/** What a list shows beside the room: a lock or a shield. */
export function privacyOf(roomId: string): Privacy {
  return roomAccess(roomId)?.privacy || "open";
}

/**
 * At a locked door: walk in (invited), knock, or be turned away. A member who
 * isn't invited to a confidential room is turned away; a guest knocks.
 */
export function doorFor(roomId: string, userId: string, guest: boolean): "in" | "knock" | "refuse" {
  const a = roomAccess(roomId);
  if (!a) return "knock";
  if (a.ownerId === userId || a.allowed.includes(userId)) return "in";
  if (a.privacy === "confidential" && !guest) return "refuse";
  return "knock";
}

/** A floor's rooms as a list shows them to this viewer: no member's office that
 *  floats (lib/myOffice.ts), no private room they weren't invited to. */
export function officeListed<T extends { id: string }>(
  list: T[],
  viewer: { id: string } | null | undefined,
): T[] {
  const floating = floatingOfficeIds();
  const id = viewer?.id || null;
  return list.filter((r) => !floating.has(r.id) && listedFor(r.id, id));
}
