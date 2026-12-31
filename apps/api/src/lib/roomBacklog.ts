import { prisma } from "./prisma";
import { swallow } from "./logger";
import { broadcast } from "./roomState";

/**
 * What a room keeps of its chat while it's open: the newest 200 messages, and
 * any pinned one however old (hardening 2026-12-22). A pin used to go with the
 * rest, and since it's taken off from its own message, a pin nobody could see
 * was one nobody could take off, until ten of them stopped any more.
 */
const KEEP = 200;
const ON_JOIN = 80;

type Line = { id: string };
type Backlog = { msgs: any[]; pinnedMsgs?: Set<string> };

export function addToBacklog(room: Backlog, m: Line) {
  room.msgs.push(m);
  const over = room.msgs.length - KEEP;
  if (over <= 0) return;
  const pins = room.pinnedMsgs;
  const kept = pins?.size ? room.msgs.slice(0, over).filter((x) => pins.has(x.id)) : [];
  room.msgs.splice(0, over, ...kept);
}

/** What someone coming in is sent: the newest, and the pinned ones before them. */
export function backlogOnJoin<T extends Line>(room: Backlog, msgs: T[]): T[] {
  const from = msgs.length - ON_JOIN;
  if (from <= 0) return msgs;
  return msgs.filter((m, i) => i >= from || !!room.pinnedMsgs?.has(m.id));
}

/** A deleted message is off the board as well. `room` is the live one, if open. */
export async function unpinDeleted(room: any | null | undefined, msgId: string): Promise<void> {
  if (room?.pinnedMsgs?.delete(msgId))
    broadcast(room, { type: "chat:pins", roomId: room.roomId, pinned: [...room.pinnedMsgs] });
  await prisma.roomMessage
    .updateMany({
      where: { id: msgId, pinnedAt: { not: null } } as any,
      data: { pinnedAt: null } as any,
    })
    .catch(swallow);
}
