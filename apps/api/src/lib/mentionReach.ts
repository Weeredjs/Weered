import { swallow } from "./logger";
import { lobbyLevelOf } from "./lobbyAccess";
import { isInvited, listedFor, privacyOf } from "./officeRoomAccess";
import { hasSeat } from "./officeSeats";
import { roomKeptFromFriends } from "./roomState";
import { keptOutOfRoom } from "./whoGetsIn";

/**
 * Whether an @mention in a room may reach this person. In a room anyone could
 * walk into, yes. In one that's kept to some (a firm's floor, a locked or staff
 * room, a private one, a community's own), only someone who could be there: "@mike" typed in a
 * firm's meeting sent the room's name and the line to whichever account on the
 * gaming site is called mike (hardening 2026-12-22).
 */
export async function mentionReaches(roomId: string, room: any, userId: string): Promise<boolean> {
  if (!room || room.users?.has(userId)) return true;
  if (!roomKeptFromFriends(roomId, room))
    return !(await keptOutOfRoom({ id: userId }, roomId, room.lobbyId));
  if (room.ownerId === userId || room.mods?.has(userId)) return true;
  if (hasSeat(roomId, userId) || isInvited(roomId, userId)) return true;
  if (room.locked || room.passwordHash || privacyOf(roomId) !== "open") return false;
  if (!room.lobbyId || !listedFor(roomId, userId)) return false;
  try {
    return (await lobbyLevelOf(userId, room.lobbyId)) >= Math.max(1, Number(room.minLevel) || 0);
  } catch (e) {
    swallow(e);
    return false;
  }
}
