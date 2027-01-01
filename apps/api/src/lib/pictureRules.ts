// Who may put a picture in a chat. On Weered it's earned: points, or a paid
// plan. A Reply All floor has no points to earn, so there a confirmed e-mail is
// enough, for a picture sent in that room; the screening, the daily limit and a
// media ban are the same everywhere (routes/chatMedia.ts).
import { everOfficeFloor } from "./officeFloors";
import { prisma } from "./prisma";

/** Is this chat on one of Reply All's floors: the floor's own, or a room's? */
export async function roomOnFloor(roomId: string): Promise<boolean> {
  if (!roomId) return false;
  if (everOfficeFloor(roomId)) return true;
  const r = await prisma.room
    .findUnique({ where: { id: roomId }, select: { lobbyId: true } })
    .catch(() => null);
  return everOfficeFloor(r?.lobbyId);
}

/** A picture let in for one of those rooms is for that room: without this, it
 *  could be sent in any of Weered's chats, past what those ask for. */
export async function pictureElsewhere(
  pictureRoom: string | null | undefined,
  roomId: string,
): Promise<boolean> {
  return !!pictureRoom && pictureRoom !== roomId && (await roomOnFloor(pictureRoom));
}
