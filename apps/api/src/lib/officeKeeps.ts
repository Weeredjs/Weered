import { isOfficeRoom } from "./officeRooms";
import { floorStaff, onFloor } from "./floorStaff";
import { prisma } from "./prisma";

/** The office's hosts (OFFICE_HOST_USER_IDS). */
function officeHosts(): Set<string> {
  return new Set(
    String(process.env.OFFICE_HOST_USER_IDS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

/** Whether the office keeps this room from this person: an office room is the
 *  office's to clear, close, rename or delete from (its hosts, or GOD), as its
 *  sockets already say. Weered's staff pages reached into it (hardening
 *  2026-12-20: delete, close, clear chat, rename, remove a message). */
export function officeKeeps(roomId: string, userId: string, globalRole: unknown): boolean {
  return isOfficeRoom(roomId) && String(globalRole || "") !== "GOD" && !officeHosts().has(userId);
}

/** The same for a room on a Reply All floor: the floor's, not Weered's staff
 *  pages', unless the account is one lib/floorStaff.ts names (James
 *  2026-12-21). The office's rule above still holds for its own rooms. */
export async function floorKeeps(
  roomId: string,
  userId: string,
  globalRole: unknown,
): Promise<boolean> {
  if (officeKeeps(roomId, userId, globalRole)) return true;
  if (floorStaff(userId, globalRole)) return false;
  if (onFloor(null, roomId)) return true;
  const row = await prisma.room
    .findUnique({ where: { id: roomId }, select: { lobbyId: true } })
    .catch(() => null);
  return onFloor(row?.lobbyId ?? null, roomId);
}
