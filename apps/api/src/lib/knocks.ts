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
  if (room.knocks.length !== before) publishState(room);
}

const VISITOR_QUIET_MS = 15 * 60_000;
const OWNER_WINDOW_MS = 10 * 60_000;
const OWNER_MAX = 6;
const byVisitor = new BoundedMap<string, number>(5_000);
const byOwner = new BoundedMap<string, number[]>(5_000);

/** Whether this knock may ring the owner: once a quarter-hour for one visitor,
 *  six in ten minutes for everyone together. */
export function mayRing(ownerId: string, visitorId: string, now = Date.now()): boolean {
  const key = `${ownerId}|${visitorId}`;
  if (now - (byVisitor.get(key) ?? 0) < VISITOR_QUIET_MS) return false;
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
  if (await blockedEitherWay(owner, visitor.id).catch(() => false)) return;
  if (!mayRing(owner, visitor.id)) return;
  await createNotification({
    userId: owner,
    type: "SYSTEM",
    title: `${visitor.name || "Someone"} is knocking at your office`,
    body: "Go in to let them in.",
    actionUrl: `/room/${encodeURIComponent(roomId)}`,
    site: "ra",
  }).catch(swallow);
}
