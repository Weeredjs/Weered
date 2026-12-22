import { prisma } from "../prisma";
import { officeListed } from "../officeRoomAccess";
import type { JobCtx } from "./job";

/** The lobby's rooms a builder may name to this person: the ones they'd see on
 *  its own list. A private room's name can be a client's, and "describe an
 *  alert" read out every one (hardening 2026-12-22). */
export async function roomsToName(c: Pick<JobCtx, "user" | "lobby" | "level">) {
  if (!c.lobby?.id) return [];
  const rooms = await prisma.room
    .findMany({
      where: { lobbyId: String(c.lobby.id), minLevel: { lte: c.level ?? 1 } },
      select: { id: true, name: true },
      take: 200,
    })
    .catch(() => []);
  return officeListed(rooms, c.user);
}
