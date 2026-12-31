// Every Reply All floor's own calendar. The ECEB office's booking
// (lib/officeBooking.ts) made general: each floor has a booking page with its
// own hours and zone, its owner's private feed for Outlook or Google, and its
// events take RSVPs. Invites and reminders go from Reply All's calendar address
// (routes/floorCalendar.ts). One JSON file, no schema change.
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { writeJsonFile } from "./jsonStore";
import {
  TZ,
  ZONES,
  cleanEmail,
  cleanSettings,
  cleanText,
  defaultSettings,
  type Booking,
  type Settings,
  type Store,
} from "./officeBooking";

export const FLOOR_CAL_FILE = () =>
  process.env.FLOOR_CALENDARS_FILE || "/opt/weered/floor-calendars.json";

export type FloorBooking = Booking & {
  /** The link in their mails that lets them cancel without an account. */
  key?: string;
  reminded15At?: string;
  hostRemindedAt?: string;
  /** Their own way in: a guest link to the floor good until it ends (Reply
   *  All is accounts only). */
  pass?: string;
};

/** A floor's calendar: when it takes bookings, and who they reach. */
export type FloorCal = {
  /** Visitors can book (the owner turns it on; off until then). */
  open: boolean;
  /** Who they're meeting, as the page and the mails say it. */
  hostName: string;
  /** Where the floor's own copy of each booking goes ("" = the owner's account). */
  hostEmail: string;
  settings: Settings;
  bookings: FloorBooking[];
};

export type Rsvp = {
  id: string;
  userId?: string;
  name: string;
  email: string;
  key: string;
  at: string;
  reminded1dAt?: string;
  reminded15At?: string;
  /** Someone without an account: their guest link, good until it ends. */
  pass?: string;
};

export type CalFile = {
  floors: Record<string, FloorCal>;
  /** Event id → who's coming. */
  rsvps: Record<string, Rsvp[]>;
  /** Event id → when the floor's members were sent the invite. */
  invited: Record<string, string>;
};

const ID = /^[A-Za-z0-9_-]{1,64}$/;

export function readCal(file = FLOOR_CAL_FILE()): CalFile {
  try {
    if (existsSync(file)) {
      const j = JSON.parse(readFileSync(file, "utf8"));
      return {
        floors: j?.floors && typeof j.floors === "object" ? j.floors : {},
        rsvps: j?.rsvps && typeof j.rsvps === "object" ? j.rsvps : {},
        invited: j?.invited && typeof j.invited === "object" ? j.invited : {},
      };
    }
  } catch {
    /* a broken file reads as empty, and is never written over (lib/jsonStore.ts) */
  }
  return { floors: {}, rsvps: {}, invited: {} };
}

export function writeCal(c: CalFile, file = FLOOR_CAL_FILE()): void {
  writeJsonFile(file, c, 2);
}

/** Someone deleted their account: they're coming to nothing, and get no
 *  reminder of it. */
export function forgetRsvps(userId: string, file = FLOOR_CAL_FILE()): boolean {
  const c = readCal(file);
  let changed = false;
  for (const [eventId, list] of Object.entries(c.rsvps)) {
    const left = list.filter((r) => r.userId !== userId);
    if (left.length === list.length) continue;
    c.rsvps[eventId] = left;
    changed = true;
  }
  if (changed) writeCal(c, file);
  return changed;
}

export const newKey = () => randomBytes(18).toString("base64url");

/** A floor's calendar, made fresh (closed) the first time it's asked for. */
export function floorCal(c: CalFile, lobbyId: string, name: string): FloorCal {
  if (!ID.test(lobbyId)) throw new Error("bad floor id");
  const have = c.floors[lobbyId];
  if (have) {
    const base = defaultSettings();
    base.feedKey = have.settings?.feedKey || base.feedKey;
    have.settings = cleanSettings(have.settings, base);
    have.bookings = Array.isArray(have.bookings) ? have.bookings : [];
    return have;
  }
  const fresh: FloorCal = {
    open: false,
    hostName: name.slice(0, 80),
    hostEmail: "",
    settings: defaultSettings(),
    bookings: [],
  };
  c.floors[lobbyId] = fresh;
  return fresh;
}

/** The lib's booking store over a floor's calendar (openSlots, book). */
export const asStore = (f: FloorCal): Store => ({ settings: f.settings, bookings: f.bookings });

/** The owner's changes: open or not, who, where, the hours. */
export function applyFloorSettings(f: FloorCal, body: any): FloorCal {
  const b = body && typeof body === "object" ? body : {};
  if (typeof b.open === "boolean") f.open = b.open;
  if (typeof b.hostName === "string") f.hostName = cleanText(b.hostName, 80) || f.hostName;
  if (typeof b.hostEmail === "string")
    f.hostEmail = b.hostEmail.trim() ? cleanEmail(b.hostEmail) || f.hostEmail : "";
  f.settings = cleanSettings(b, f.settings);
  if (b.newFeedKey === true) f.settings.feedKey = newKey();
  return f;
}

/** The zone's name as people say it: "Eastern". */
export const zoneName = (tz?: string) => ZONES[tz || TZ] || "Atlantic";

/** "Tuesday, December 8 at 2:30 p.m. Eastern" in the floor's zone. */
export function whenIn(iso: string, tz?: string): string {
  const zone = tz && ZONES[tz] ? tz : TZ;
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(d);
  const time = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
  return `${day} at ${time} ${zoneName(zone)}`;
}

/** "2:30 p.m. Eastern". */
export function timeIn(iso: string, tz?: string): string {
  const zone = tz && ZONES[tz] ? tz : TZ;
  const time = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
  return `${time} ${zoneName(zone)}`;
}

/** A visitor's reminder in one sentence. The mail's page gets the name and the
 *  time in bold; its plain text gets them as they are. */
export const reminderLine = (soon: boolean, host: string, at: string, day: string): string =>
  soon
    ? `Your time with ${host} starts at ${at}. Come up to the floor.`
    : `A reminder: you meet ${host} ${day} at ${at}.`;

/** "today" or "tomorrow", by the floor's own clock. The day-before note goes
 *  out late after a stop, and used to say "tomorrow" on the day itself. */
export function dayWord(iso: string, tz?: string, now = Date.now()): "today" | "tomorrow" {
  const zone = tz && ZONES[tz] ? tz : TZ;
  const day = (t: number) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: zone, dateStyle: "short" }).format(t);
  return day(Date.parse(iso)) === day(now) ? "today" : "tomorrow";
}
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** One person's private address for a floor's calendar: their id, and a seal
 *  only this floor's key makes. The feed asks each time whether they still run
 *  the floor; one shared address went on showing clients' names to whoever had
 *  left (hardening 2026-12-22). */
export function feedFor(feedKey: string, userId: string): string {
  const seal = createHmac("sha256", feedKey).update(`feed:${userId}`).digest("base64url");
  return `${userId}.${seal.slice(0, 32)}`;
}
/** Whose address it is, and which floor's; null when it's nobody's. */
export function readFeed(c: CalFile, key: string): { floorId: string; userId: string } | null {
  const [userId, seal] = key.split(".");
  if (!userId || seal?.length !== 32) return null;
  for (const [floorId, cal] of Object.entries(c.floors)) {
    if (!cal.settings?.feedKey) continue;
    const want = Buffer.from(feedFor(cal.settings.feedKey, userId));
    const got = Buffer.from(key);
    if (want.length === got.length && timingSafeEqual(want, got)) return { floorId, userId };
  }
  return null;
}

/** At most this many people on one event's list. */
export const MAX_RSVPS = 500;

/** Put someone on an event's list, or find them already there. */
export function addRsvp(
  c: CalFile,
  eventId: string,
  who: { userId?: string; name: unknown; email: unknown },
  now = Date.now(),
): { ok: true; rsvp: Rsvp; fresh: boolean } | { ok: false; error: string } {
  const name = cleanText(who.name, 80);
  const email = cleanEmail(who.email);
  if (!name) return { ok: false, error: "name_required" };
  if (!email) return { ok: false, error: "email_invalid" };
  const list = (c.rsvps[eventId] ||= []);
  const same = list.find(
    (r) => (who.userId && r.userId === who.userId) || r.email.toLowerCase() === email.toLowerCase(),
  );
  if (same) return { ok: true, rsvp: same, fresh: false };
  if (list.length >= MAX_RSVPS) return { ok: false, error: "event_full" };
  const rsvp: Rsvp = {
    id: randomUUID(),
    ...(who.userId ? { userId: who.userId } : {}),
    name,
    email,
    key: newKey(),
    at: new Date(now).toISOString(),
  };
  list.push(rsvp);
  return { ok: true, rsvp, fresh: true };
}

/** What a reminder pass owes: day-before and 15-minute notes, each once. */
export type Due<T> = { item: T; kind: "day" | "soon" };

/** A booking's or RSVP's reminders now due (sets the marks; the caller sends). */
export function dueReminders(
  start: number,
  madeAt: number,
  marks: { day?: string; soon?: string },
  now = Date.now(),
): Array<"day" | "soon"> {
  const out: Array<"day" | "soon"> = [];
  const left = start - now;
  if (left <= 0) return out;
  // The day before: only for what was set up more than 30 hours ahead.
  if (!marks.day && left <= 24 * 3600_000 && left > 20 * 60_000 && start - madeAt >= 30 * 3600_000)
    out.push("day");
  // Fifteen minutes out: for anything made more than half an hour ahead.
  if (!marks.soon && left <= 15 * 60_000 && start - madeAt >= 30 * 60_000) out.push("soon");
  return out;
}
