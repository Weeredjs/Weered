import { LobbyRole } from "@prisma/client";
import { prisma } from "./prisma";
import { logLobbyAudit } from "./lobbyAudit";

/** Staff take on a lobby that has no owner (POST /lobbies/:id/claim). Only an
 *  ownerless one: support could take any lobby this way, a paid Reply All
 *  floor too, with nothing recorded (hardening 2026-12-20). Moving an owned
 *  lobby is the staff handover, which keeps its own rules. */
export async function claimOwnerless(
  lobbyId: string,
  u: { id: string; name: string },
): Promise<{ code: number; body: Record<string, unknown> }> {
  const lobby = await prisma.lobby.findUnique({ where: { id: lobbyId } });
  if (!lobby) return { code: 404, body: { ok: false, error: "lobby_not_found" } };
  if (lobby.ownerId) return { code: 409, body: { ok: false, error: "has_owner" } };
  const taken = await prisma.lobby.updateMany({
    where: { id: lobbyId, ownerId: null },
    data: { ownerId: u.id, verified: true },
  });
  if (taken.count !== 1) return { code: 409, body: { ok: false, error: "has_owner" } };
  await prisma.lobbyMember.upsert({
    where: { lobbyId_userId: { lobbyId, userId: u.id } },
    update: { role: LobbyRole.OWNER, roleLevel: 5 },
    create: { lobbyId, userId: u.id, name: u.name, role: LobbyRole.OWNER, roleLevel: 5 },
  });
  await logLobbyAudit({ lobbyId, type: "claim", actorId: u.id, actorName: u.name }).catch(() => {});
  return { code: 200, body: { ok: true, lobbyId, claimed: true } };
}
