// Asking for a room that isn't there makes one: it's how a room, or a lobby's
// own chat, first comes to be. Every path that joins by id asks here first,
// before the room is loaded.
import { BoundedMap } from "./boundedMap";
import { prisma } from "./prisma";
import { rooms } from "./roomState";

// Open, but not at socket speed: every new row lands at the top of everyone's
// list of rooms. Per person, per rolling hour.
const NEW_ROOMS_PER_HOUR = 30;
const made = new BoundedMap<string, number[]>(20_000);
function mayMakeRoom(userId: string): boolean {
  const now = Date.now();
  const recent = (made.get(userId) || []).filter((t) => now - t < 3_600_000);
  const ok = recent.length < NEW_ROOMS_PER_HOUR;
  if (ok) recent.push(now);
  made.set(userId, recent);
  return ok;
}

/** An id the "open a room" form gives out (shortRoomId in routes/rooms.ts). */
const FROM_THE_FORM = /^[A-Za-z0-9]{6}$/;

/** Why this join can't go on when it would make a room; "" when it can. On Reply
 *  All a room comes from its form, never from an address: an old invitation to
 *  one that was closed opened a blank, unlocked room that belonged to whoever
 *  pressed it first. */
export async function newRoomRefusal(
  ws: { user?: { id?: string } | null; site?: string },
  roomId: string,
): Promise<"" | "room_closed" | "rate_limited"> {
  if (rooms.has(roomId)) return "";
  const there = () => ({ id: roomId }); // a look-up error must not block a join
  const row = await prisma.room
    .findUnique({ where: { id: roomId }, select: { id: true } })
    .catch(there);
  if (row) return "";
  if (ws.site === "ra" && FROM_THE_FORM.test(roomId)) {
    const lobby = await prisma.lobby
      .findUnique({ where: { id: roomId }, select: { id: true } })
      .catch(there);
    if (!lobby) return "room_closed";
  }
  return mayMakeRoom(String(ws.user?.id || "")) ? "" : "rate_limited";
}
