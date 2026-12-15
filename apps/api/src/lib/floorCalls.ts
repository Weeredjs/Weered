// People who ask a floor for a call (James 2026-12-15). A broker runs a session
// for an employer's staff; someone in it, on a guest pass, presses "I'd like a
// call" and leaves a name, how to reach them and what it's about. Only the
// floor's owner and admins ever see it, and it goes after 12 months
// (lib/retention.ts), as the privacy policy says. Nothing free-form is asked:
// nobody is invited to type in their health. One JSON file, no schema change.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { cleanEmail, cleanText } from "./officeBooking";

export const FLOOR_CALLS_FILE = () =>
  process.env.FLOOR_CALLS_FILE || "/opt/weered/floor-calls.json";

export const TOPICS = ["life", "disability", "critical", "other"] as const;
export type Topic = (typeof TOPICS)[number];

export type CallAsk = {
  id: string;
  /** The guest who asked: asking again changes their own, never adds another. */
  by: string;
  name: string;
  /** A phone number or an email address, as they gave it. */
  reach: string;
  about: Topic[];
  room: string;
  at: string;
  doneAt?: string;
};
export type FloorCalls = {
  asks: CallAsk[];
  /** The rooms where guests are offered the button, and since when. */
  offers: Record<string, string>;
};
export type CallsFile = { floors: Record<string, FloorCalls> };

const ID = /^[A-Za-z0-9_-]{1,64}$/;
/** A floor can't be filled up by one session gone wrong. */
export const MAX_ASKS = 2000;

/** A file that's there but can't be read throws: an empty start would be
 *  written over the names in it. */
export function readCalls(file = FLOOR_CALLS_FILE()): CallsFile {
  if (!existsSync(file)) return { floors: {} };
  const j = JSON.parse(readFileSync(file, "utf8"));
  return { floors: j?.floors && typeof j.floors === "object" ? j.floors : {} };
}

export function writeCalls(c: CallsFile, file = FLOOR_CALLS_FILE()): void {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(c, null, 2), { mode: 0o600 });
  renameSync(tmp, file);
}

export function callsOf(c: CallsFile, floorId: string): FloorCalls {
  if (!ID.test(floorId)) throw new Error("bad floor id");
  const f = Object.hasOwn(c.floors, floorId) ? c.floors[floorId] : undefined;
  if (f) return f;
  return (c.floors[floorId] = { asks: [], offers: {} });
}

export const offeredIn = (f: FloorCalls, roomId: string): boolean =>
  ID.test(roomId) && Object.hasOwn(f.offers, roomId);

/** A phone number or an email address we could use, or "". */
export function cleanReach(v: unknown): string {
  const s = cleanText(v, 120);
  if (s.includes("@")) return cleanEmail(s) || "";
  const digits = s.replace(/\D/g, "").length;
  return digits >= 7 && digits <= 15 && /^[\d\s()+.,x#extEXT-]+$/.test(s) ? s : "";
}

export function askForCall(
  f: FloorCalls,
  who: { by: string; name: unknown; reach: unknown; about: unknown; room: string },
  now = Date.now(),
): { ok: true; ask: CallAsk } | { ok: false; error: string } {
  const name = cleanText(who.name, 80);
  const reach = cleanReach(who.reach);
  const picked = Array.isArray(who.about) ? who.about : [];
  const about = TOPICS.filter((t) => picked.includes(t));
  if (!name) return { ok: false, error: "name_required" };
  if (!reach) return { ok: false, error: "reach_required" };
  if (!about.length) return { ok: false, error: "about_required" };
  const at = new Date(now).toISOString();
  const mine = f.asks.find((a) => a.by === who.by && !a.doneAt);
  if (mine) {
    Object.assign(mine, { name, reach, about, room: who.room, at });
    return { ok: true, ask: mine };
  }
  if (f.asks.length >= MAX_ASKS) return { ok: false, error: "full" };
  const ask: CallAsk = { id: randomUUID(), by: who.by, name, reach, about, room: who.room, at };
  f.asks.push(ask);
  return { ok: true, ask };
}
