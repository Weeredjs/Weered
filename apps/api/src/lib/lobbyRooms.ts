// Whose a lobby's rooms are, and which of them stay when they're empty.
//
// A room a member opens on Weered goes, with its chat, an hour after the last
// one leaves (index.ts). A lobby's own stay: its chat, its staff chat, every
// room on a Reply All floor, and the ones its moderators made.
import { prisma } from "./prisma";
import { swallow } from "./logger";
import { canAccessStaff, getGlobalRole } from "./lobbyAuth";
import { roleHere } from "./floorStaff";
import { isMyOfficeRoom } from "./myOffice";
import { keptWhenIdle } from "./roomKinds";
import { publishState, rooms } from "./roomState";

/** From this level up, someone helps run the lobby and its rooms. */
const RUNS_IT = 3;

/** Was it made by the lobby's staff: its owner, a moderator and up, or Weered's? */
async function madeByLobbyStaff(lobbyId: string, userId: string): Promise<boolean> {
  try {
    const lobby = await prisma.lobby.findUnique({
      where: { id: lobbyId },
      select: { ownerId: true },
    });
    if (lobby?.ownerId === userId) return true;
    if (canAccessStaff(roleHere(await getGlobalRole(userId), userId, lobbyId) as any)) return true;
    const m = await prisma.lobbyMember.findUnique({
      where: { lobbyId_userId: { lobbyId, userId } },
      select: { roleLevel: true },
    });
    return (m?.roleLevel ?? 0) >= RUNS_IT;
  } catch {
    return true; // when unsure, keep it
  }
}

/** An empty room the clean-up only drops from memory: its row and its chat stay
 *  (ensureRoomLoaded brings them back). Every lobby's chat was being deleted
 *  after an idle hour (found 2026-10-31). */
export async function staysWhenIdle(
  roomId: string,
  room: { lobbyId?: string | null; ownerId?: string | null },
): Promise<boolean> {
  if (keptWhenIdle(roomId, room.lobbyId)) return true;
  return !!room.lobbyId && !!room.ownerId && madeByLobbyStaff(room.lobbyId, room.ownerId);
}

/** One person's rooms in a lobby become its owner's, on file and live. Not
 *  their own office, which only stands there. In a lobby nobody owns they're
 *  pinned, so they stay. */
export async function giveRooms(lobbyId: string, from: string, to: string | null): Promise<void> {
  if (!from || from === to) return;
  const now = to ? { ownerId: to } : { ownerId: null, pinned: true };
  await prisma.room.updateMany({
    where: { lobbyId, ownerId: from, NOT: { id: { startsWith: "my-" } } },
    data: now,
  });
  for (const r of rooms.values()) {
    if (r.lobbyId !== lobbyId || r.ownerId !== from || isMyOfficeRoom(r.roomId)) continue;
    Object.assign(r, now);
    publishState(r);
  }
}

/** Someone who helped run a lobby no longer does: demoted, removed, banned,
 *  gone, or their paid rank ended. The rooms they made for it are the lobby's.
 *  Left in their name, each went with its whole chat an hour after it next
 *  emptied, and until then they still ran it (2027-01-01). */
export async function stoppedRunning(
  lobbyId: string,
  userId: string,
  had: number,
  has = 0,
): Promise<void> {
  if (had < RUNS_IT || has >= RUNS_IT) return;
  try {
    const lobby = await prisma.lobby.findUnique({
      where: { id: lobbyId },
      select: { ownerId: true },
    });
    if (lobby && lobby.ownerId !== userId) await giveRooms(lobbyId, userId, lobby.ownerId);
  } catch (e) {
    swallow(e);
  }
}
