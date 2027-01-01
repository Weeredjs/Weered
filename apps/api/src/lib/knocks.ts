import { blockedEitherWay } from "./blocks";
import { BoundedMap } from "./boundedMap";
import { ownerOfOffice } from "./myOffice";
import { createNotification } from "./notifications";
import { publishState, rooms } from "./roomState";
import { swallow } from "./logger";

/**
 * A person waiting at a door stops waiting: they cancelled, went to another
 * room, or closed the page. Their knock goes with them. It used to stay on the
 * owner's screen, where Let in did nothing, or fetched them out of the room
 * they had gone to instead (hardening 2026-12-22).
 */
export function withdrawKnock(ws: any): void {
  const room: any = ws.pendingRoomId ? rooms.get(ws.pendingRoomId) : null;
  ws.pendingRoomId = undefined;
  const uid = ws.user?.id;
  if (!room || !uid) return;
  const waiting = room.pending.get(uid);
  waiting?.delete(ws);
  if (waiting?.size) return; // another of their tabs is still at the door
  room.pending.delete(uid);
  const before = room.knocks.length;
  room.knocks = room.knocks.filter((k: any) => k.userId !== uid);
  if (room.knocks.length === before) return;
  gone.set(`${room.roomId}|${uid}`, true);
  publishState(room);
}

/** Knocks that left a door unanswered: `<room>|<visitor>`. */
const gone = new BoundedMap<string, true>(5_000);
const VISITOR_QUIET_MS = 15 * 60_000;
const BACK_QUIET_MS = 2 * 60_000;

/** How long a visitor's next knock here stays quiet after one that rang: a
 *  quarter-hour while it stands, a couple of minutes once it has gone from the
 *  owner's screen. Someone who knocked early and came back at the hour was
 *  told the owner had been told, and nobody had (hardening 2027-01-01). */
export function knockQuietMs(roomId: string, visitorId: string): number {
  return gone.delete(`${roomId}|${visitorId}`) ? BACK_QUIET_MS : VISITOR_QUIET_MS;
}

const OWNER_WINDOW_MS = 10 * 60_000;
const OWNER_MAX = 6;
const byVisitor = new BoundedMap<string, number>(5_000);
const byOwner = new BoundedMap<string, number[]>(5_000);

/** Whether this knock may ring the owner: once in `quietMs` for one visitor,
 *  six in ten minutes for everyone together. */
export function mayRing(
  ownerId: string,
  visitorId: string,
  now = Date.now(),
  quietMs = VISITOR_QUIET_MS,
): boolean {
  const key = `${ownerId}|${visitorId}`;
  if (now - (byVisitor.get(key) ?? 0) < quietMs) return false;
  const recent = (byOwner.get(ownerId) || []).filter((t) => now - t < OWNER_WINDOW_MS);
  if (recent.length >= OWNER_MAX) return false;
  byVisitor.set(key, now);
  byOwner.set(ownerId, [...recent, now]);
  return true;
}

/** Someone knocked at a member's own office while its owner is elsewhere: the
 *  owner hears it, wherever they are. Only people inside the room were told,
 *  so the visitor waited at a door nobody knew about. */
export async function tellOwnerOfKnock(
  roomId: string,
  room: any,
  visitor: { id: string; name: string },
): Promise<void> {
  const owner = ownerOfOffice(roomId);
  if (!owner || owner === visitor.id || room.users.has(owner)) return;
  const quiet = knockQuietMs(roomId, visitor.id);
  if (await blockedEitherWay(owner, visitor.id).catch(() => false)) return;
  if (!mayRing(owner, visitor.id, Date.now(), quiet)) return;
  await createNotification({
    userId: owner,
    type: "SYSTEM",
    title: `${visitor.name || "Someone"} is knocking at your office`,
    body: "Go in to let them in.",
    actionUrl: `/room/${encodeURIComponent(roomId)}`,
    site: "ra",
  }).catch(swallow);
}
