// My office (James 2026-12-05): every Reply All member's own room, the
// briefcase. It floats (on no room list, reached by its link and the "My office"
// button) or is pinned to a floor, where it shows in that floor's rooms. The
// owner sets an office status, which shows as a dot on their name, and a door:
//
//   open    anyone may walk in
//   knock   locked: visitors knock and the owner lets them in
//   dnd     locked, and knocks are turned away
//
// It is an ordinary Room row (owned by the member, on a Reply All floor so its
// rooms carry Fathom and not Weered's robot); what is particular to it lives in
// a file beside the floors file, as the other office settings do. A floor's own
// admins don't pass its door: it's the member's own office.
import fs from "node:fs";
import { writeJsonFile } from "./jsonStore";
import crypto from "node:crypto";

export type Door = "open" | "knock" | "dnd";
export type StatusMode = "auto" | "available" | "busy" | "away";
export const DOORS: Door[] = ["open", "knock", "dnd"];
export const STATUS_MODES: StatusMode[] = ["auto", "available", "busy", "away"];

export type MyOffice = {
  roomId: string;
  /** The floor it sits on. */
  lobbyId: string;
  /** Shown in that floor's room list; otherwise it floats. */
  pinned: boolean;
  door: Door;
  mode: StatusMode;
  /** The owner's own words ("Back at 2"), shown beside the dot. */
  text: string;
  /** How they've done the place up (OfficeDecor.tsx). */
  look?: OfficeLook;
  at: number;
};

/** An office done up by its owner (James 2026-12-06: "because it is YOUR office
 *  you can jazz it up a bit"; 11-30: decorating "like it is their god damn
 *  cubicle full of beanie babies"). The wall is one of ours, never a link. */
export type OfficeLook = {
  wall: string;
  tint: string;
  fx: string;
  amount: number;
  shelf: string[];
};
export const WALLS = [
  "none",
  "navy",
  "dusk",
  "forest",
  "sunrise",
  "slate",
  "plum",
  "graph",
  "linen",
  "corkboard",
];
export const OFFICE_FX = [
  "none",
  "stars",
  "snow",
  "fireflies",
  "embers",
  "rain",
  "petals",
  "bubbles",
  "symbol",
];
export const SHELF_MAX = 8;

/** Emoji and the joiners, variation selectors and skin tones that build one. */
const EMOJI_PART = /\p{Extended_Pictographic}|\p{Emoji_Modifier}|‍|️/gu;
function isOneEmoji(x: string): boolean {
  return /^\p{Extended_Pictographic}/u.test(x) && x.replace(EMOJI_PART, "") === "";
}

/** The look as sent, made safe: known walls and effects, a #rrggbb tint, an
 *  amount in range, and at most eight short emoji for the shelf. */
export function cleanLook(v: unknown): OfficeLook {
  const b = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const wall = WALLS.includes(String(b.wall)) ? String(b.wall) : "none";
  const tint = /^#[0-9a-f]{6}$/i.test(String(b.tint || "")) ? String(b.tint).toLowerCase() : "";
  const fx = OFFICE_FX.includes(String(b.fx)) ? String(b.fx) : "none";
  const n = Number(b.amount);
  const amount = Number.isFinite(n) ? Math.min(1.4, Math.max(0.3, n)) : 0.9;
  const shelf = (Array.isArray(b.shelf) ? b.shelf : [])
    .map((x) => String(x || "").trim())
    // A single emoji (with its joiners and modifiers): no words, no links.
    .filter((x) => x.length <= 16 && isOneEmoji(x))
    .slice(0, SHELF_MAX);
  return { wall, tint, fx, amount, shelf };
}

type Store = { offices: Record<string, MyOffice> };

const FILE = () => process.env.MY_OFFICES_FILE || "/opt/weered/my-offices.json";

let cache: { mtime: number; store: Store } | null = null;

function readStore(): Store {
  const file = FILE();
  try {
    const mtime = fs.statSync(file).mtimeMs;
    if (cache && cache.mtime === mtime) return cache.store;
    const j = JSON.parse(fs.readFileSync(file, "utf8"));
    const store: Store = j && typeof j.offices === "object" ? j : { offices: {} };
    cache = { mtime, store };
    return store;
  } catch {
    return { offices: {} };
  }
}

function writeStore(s: Store) {
  const file = FILE();
  writeJsonFile(file, s);
  cache = null;
}

/** A new office's room id: random, so nobody can work out a member's office
 *  from their id and take the name first (the code is public). */
export function newOfficeRoomId(): string {
  return "my-" + crypto.randomBytes(6).toString("hex");
}

export function isMyOfficeRoom(roomId: string): boolean {
  return /^my-[0-9a-f]{12}$/.test(String(roomId || ""));
}

export function officeOfUser(userId: string): MyOffice | null {
  return readStore().offices[userId] || null;
}

/** Whose office this room is, if it's one. */
export function ownerOfOffice(roomId: string): string | null {
  if (!isMyOfficeRoom(roomId)) return null;
  for (const [uid, o] of Object.entries(readStore().offices)) if (o.roomId === roomId) return uid;
  return null;
}

export function saveOffice(userId: string, o: MyOffice) {
  const s = readStore();
  s.offices[userId] = { ...o, at: Date.now() };
  writeStore(s);
}

/** Their account is gone: the office, and the rooms they kept to hand. */
export function dropOffice(userId: string): void {
  const s = readStore();
  if (s.offices[userId]) {
    delete s.offices[userId];
    writeStore(s);
  }
  const p = readSpots();
  if (p.spots[userId]) {
    delete p.spots[userId];
    writeJsonFile(SPOTS_FILE(), p);
  }
}

export function allOffices(): MyOffice[] {
  return Object.values(readStore().offices);
}

/** Offices that float: on no room list. */
export function floatingOfficeIds(): Set<string> {
  const out = new Set<string>();
  for (const o of Object.values(readStore().offices)) if (!o.pinned) out.add(o.roomId);
  return out;
}

/** What the owner's own words may be. */
export function cleanStatusText(v: unknown): string {
  return String(v ?? "")
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
}

export type ShownStatus = {
  state: "available" | "occupied" | "busy" | "away" | "offline";
  label: string;
  roomId: string;
};

const LABEL: Record<ShownStatus["state"], string> = {
  available: "Available",
  occupied: "Occupied",
  busy: "Busy",
  away: "Away",
  offline: "Offline",
};

/**
 * What a member's dot says. Offline is offline whatever they set. In "auto",
 * someone in the office with them makes it Occupied; a closed door (dnd) is
 * Busy. Their own words, when they set some, replace the label.
 */
export function shownStatus(
  o: MyOffice,
  online: boolean,
  inOffice: { owner: boolean; others: number },
): ShownStatus {
  let state: ShownStatus["state"];
  if (!online) state = "offline";
  else if (o.mode === "busy" || o.mode === "away" || o.mode === "available") state = o.mode;
  else if (o.door === "dnd") state = "busy";
  else if (inOffice.owner && inOffice.others > 0) state = "occupied";
  else state = "available";
  const label =
    state === "offline"
      ? LABEL.offline
      : o.text || (state === "busy" && o.door === "dnd" ? "Do not disturb" : LABEL[state]);
  return { state, label, roomId: o.roomId };
}

// ---- Favourite spots (James 2026-12-05: "people can see a few favorite spots")
// Up to three rooms a member picks, shown on their card for anyone to go to.

type Spots = { spots: Record<string, string[]> };
const SPOTS_FILE = () => process.env.OFFICE_SPOTS_FILE || "/opt/weered/office-spots.json";

function readSpots(): Spots {
  try {
    const j = JSON.parse(fs.readFileSync(SPOTS_FILE(), "utf8"));
    return j && typeof j.spots === "object" ? j : { spots: {} };
  } catch {
    return { spots: {} };
  }
}

export function spotsOf(userId: string): string[] {
  return (readSpots().spots[userId] || []).slice(0, 3);
}

export function saveSpots(userId: string, roomIds: string[]) {
  const s = readSpots();
  s.spots[userId] = [...new Set(roomIds)].slice(0, 3);
  writeJsonFile(SPOTS_FILE(), s);
}
