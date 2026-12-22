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
import { isOfficeRoom } from "./officeRooms";
import { isMyOfficeRoom, ownerOfOffice } from "./myOffice";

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

/** Tests only. */
export function _resetSeats() {
  seats.clear();
  visits.clear();
}
