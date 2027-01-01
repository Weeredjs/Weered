// Who is in an office's meeting (hardening 2026-12-22).
//
// An office (a member's own, lib/myOffice.ts, or an ECEB consult room) sees one
// client after another, and the room used to know only who is connected this
// second. So a client whose Wi-Fi blinked opened the door mid-meeting and had
// to knock again; one who walked out could stay in the call and hear the next
// client; and the next client was sent the last one's chat. Two things are
// kept here, in memory:
//
//   seat    a visitor whose connection dropped (not one who left) keeps their
//           place for SEAT_MS: the door stays as it was and they walk back in
//   visit   when this meeting began and who has been in it. A visitor is sent
//           the chat from there on, never an earlier client's; the owner is
//           sent all of it
//
// Seats are kept in any other locked or password room too: at every deploy, and
// whenever a laptop slept, everyone its host had let in was back at the door
// (2027-01-01).
import { isOfficeRoom } from "./officeRooms";
import { isMyOfficeRoom, ownerOfOffice } from "./myOffice";
import { existsSync, readFileSync, unlinkSync } from "node:fs";
import { writeJsonFile } from "./jsonStore";
import { swallow } from "./logger";

export const SEAT_MS = 60_000;
/** Everyone out this long and back again is a new meeting. */
export const VISIT_GAP_MS = 30 * 60_000;

/** A room where clients meet someone in private; the foyer is a waiting room. */
export function isPrivateOffice(roomId: string): boolean {
  const id = String(roomId || "");
  return isMyOfficeRoom(id) || (isOfficeRoom(id) && !id.endsWith("-foyer"));
}

type Person = { id?: string; isGuest?: boolean } | null | undefined;
type RoomLike = { users?: Map<string, any> } | null | undefined;

/** A visitor there: anyone but the owner of a member's office; a guest in a consult room. */
export function isVisitor(roomId: string, person: Person): boolean {
  const id = String(person?.id || "");
  if (!id || id === "operator") return false;
  return isMyOfficeRoom(roomId) ? id !== ownerOfOffice(roomId) : !!person?.isGuest;
}

function visitorsIn(roomId: string, room: RoomLike, except = ""): number {
  let n = 0;
  for (const [id, u] of room?.users || [])
    if (id !== except && isVisitor(roomId, { id, isGuest: !!u?.isGuest })) n++;
  return n;
}

const seats = new Map<string, Map<string, { until: number; guest: boolean }>>();

export function holdSeat(roomId: string, userId: string, guest: boolean, now = Date.now()) {
  let m = seats.get(roomId);
  if (!m) seats.set(roomId, (m = new Map()));
  m.set(userId, { until: now + SEAT_MS, guest });
}

/** The same, in a room that isn't an office: nothing else waits on the seat. */
export function keepSeat(roomId: string, userId: string, guest: boolean) {
  holdSeat(roomId, userId, guest);
  setTimeout(() => releaseIfLapsed(roomId, userId), SEAT_MS + 250).unref();
}

export function releaseSeat(roomId: string, userId: string) {
  const m = seats.get(roomId);
  m?.delete(userId);
  if (m && !m.size) seats.delete(roomId);
}

export function hasSeat(roomId: string, userId: string, now = Date.now()): boolean {
  return (seats.get(roomId)?.get(userId)?.until ?? 0) > now;
}

/** Link guests whose place is being kept: the door counts them as still in. */
export function heldGuests(roomId: string, now = Date.now()): number {
  let n = 0;
  for (const s of seats.get(roomId)?.values() || []) if (s.guest && s.until > now) n++;
  return n;
}

const visits = new Map<string, { since: number; people: Set<string>; emptyAt: number | null }>();
/** When the meeting before the one under way ended, per office. */
const endedBefore = new Map<string, number>();

/** When the last meeting here ended, for what it left behind (lib/officeVisit.ts). 0: none. */
export function lastMeetingEnded(roomId: string): number {
  return endedBefore.get(roomId) ?? 0;
}

/**
 * Someone new is about to sit down while a place is still being kept for the
 * last client, whose connection dropped. With no other client in, this is the
 * next meeting, not theirs: the kept places go. Whose they were.
 */
export function givenUpSeats(
  roomId: string,
  room: RoomLike,
  userId: string,
  now = Date.now(),
): string[] {
  if (visits.get(roomId)?.people.has(userId) || visitorsIn(roomId, room, userId) > 0) return [];
  const gone: string[] = [];
  for (const [id, s] of seats.get(roomId) || []) if (id !== userId && s.until > now) gone.push(id);
  for (const id of gone) releaseSeat(roomId, id);
  return gone;
}

/**
 * A visitor is about to sit down (call it before they're added to the room).
 * True when this starts a new meeting: nobody else is in, and they weren't
 * just here.
 */
export function visitorArrives(
  roomId: string,
  room: RoomLike,
  userId: string,
  now = Date.now(),
): boolean {
  releaseSeat(roomId, userId);
  const v = visits.get(roomId);
  const joining = visitorsIn(roomId, room, userId) > 0 || heldElse(roomId, userId, now);
  const back =
    !!v && v.people.has(userId) && (v.emptyAt === null || now - v.emptyAt < VISIT_GAP_MS);
  if (v && (joining || back)) {
    v.people.add(userId);
    v.emptyAt = null;
    return false;
  }
  endedBefore.set(roomId, v ? (v.emptyAt ?? now) : 0);
  visits.set(roomId, { since: now, people: new Set([userId]), emptyAt: null });
  return true;
}

function heldElse(roomId: string, userId: string, now: number): boolean {
  for (const [id, s] of seats.get(roomId) || []) if (id !== userId && s.until > now) return true;
  return false;
}

/** Someone has left the room: note when its last visitor went. */
export function visitorLeft(roomId: string, room: RoomLike, now = Date.now()) {
  const v = visits.get(roomId);
  if (v && v.emptyAt === null && visitorsIn(roomId, room) === 0) v.emptyAt = now;
}

/** The chat this person may be sent: all of it, but in a member's office a
 *  visitor gets only what was said since their meeting began. */
export function chatFor<T extends { ts: number }>(roomId: string, userId: string, msgs: T[]): T[] {
  if (!isMyOfficeRoom(roomId) || !isVisitor(roomId, { id: userId })) return msgs;
  const since = visits.get(roomId)?.since ?? Date.now();
  return msgs.filter((m) => m.ts >= since);
}

const SEATS_FILE = () => process.env.OFFICE_SEATS_FILE || "/opt/weered/office-seats.json";
/** How long after a restart the people in an office may walk back in. */
const RESTART_MS = 5 * 60_000;
type Kept = {
  at: number;
  seats: { roomId: string; userId: string; guest: boolean }[];
  visits: { roomId: string; since: number; people: string[] }[];
};

/** A room people have to be let into: its door is locked, or it has a password. */
export const hasDoor = (room: any): boolean => !!(room?.locked || room?.passwordHash);

/** Going down for a restart: note who was seated in an office, or behind a
 *  locked door. They had been let in, and used to find themselves knocking
 *  again mid-meeting. */
export function keepSeats(rooms: Map<string, any>, file = SEATS_FILE(), now = Date.now()) {
  const kept: Kept = { at: now, seats: [], visits: [] };
  for (const [roomId, room] of rooms) {
    const office = isPrivateOffice(roomId);
    if (!office && !hasDoor(room)) continue;
    for (const [userId, u] of room.users || [])
      if (office ? isVisitor(roomId, { id: userId, isGuest: !!u?.isGuest }) : userId !== "operator")
        kept.seats.push({ roomId, userId, guest: !!u?.isGuest });
    const v = visits.get(roomId);
    if (v) kept.visits.push({ roomId, since: v.since, people: [...v.people] });
  }
  if (!kept.seats.length) return;
  try {
    writeJsonFile(file, kept);
  } catch (e) {
    swallow(e);
  }
}

/** Back up: their places are held a few minutes, once. */
export function restoreSeats(file = SEATS_FILE(), now = Date.now()): number {
  try {
    if (!existsSync(file)) return 0;
    const kept = JSON.parse(readFileSync(file, "utf8")) as Kept;
    unlinkSync(file);
    if (!(now - kept.at < RESTART_MS)) return 0;
    for (const v of kept.visits || [])
      visits.set(v.roomId, { since: v.since, people: new Set(v.people), emptyAt: now });
    for (const s of kept.seats || []) {
      holdSeat(s.roomId, s.userId, !!s.guest, now + RESTART_MS - SEAT_MS);
      setTimeout(() => releaseIfLapsed(s.roomId, s.userId), RESTART_MS + 250).unref();
    }
    return kept.seats?.length || 0;
  } catch (e) {
    swallow(e);
    return 0;
  }
}
function releaseIfLapsed(roomId: string, userId: string) {
  if (!hasSeat(roomId, userId)) releaseSeat(roomId, userId);
}

/** Tests only. */
export function _resetSeats() {
  seats.clear();
  visits.clear();
  endedBefore.clear();
}
