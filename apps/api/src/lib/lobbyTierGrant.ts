// What a paid lobby tier gives a member, and taking it back (routes/billing.ts
// for Stripe's events, routes/lobbyJoin.ts for a payer coming back in).
//
// The row remembers what the grant changed: priorLevel, the level before it (0:
// not a member), and grantedLevel, what it was raised to. Ending the tier
// undoes exactly that, unless an admin has changed their level since.
import { prisma } from "./prisma";
import { STRIPE_LIVE_STATUSES } from "./stripeTier";
import { applyLobbyRank } from "./lobbyRankLive";
import { stoppedRunning } from "./lobbyRooms";

const lobbyRoleFor = (level: number) => (level >= 4 ? "OWNER" : level >= 3 ? "MOD" : "MEMBER");

export type TierSubRow = {
  id: string;
  lobbyId: string;
  userId: string;
  lobbyTierId: string;
  priorLevel?: number | null;
  grantedLevel?: number | null;
};

/** The tier this person is paying for here, if any. */
export async function liveTierSub(lobbyId: string, userId: string) {
  const s = await prisma.lobbyTierSub
    .findUnique({ where: { lobbyId_userId: { lobbyId, userId } } })
    .catch(() => null);
  return s?.stripeSubId && STRIPE_LIVE_STATUSES.includes(String(s.status)) ? s : null;
}

/**
 * Give a subscriber their level, recording exactly what changed. Safe to
 * repeat: Stripe resends events, and a second run used to record "nothing
 * changed", so ending the tier later took nothing back.
 */
export async function grantLobbyTier(lts: TierSubRow, prior?: number) {
  const lobbyTier = await prisma.lobbyTier.findUnique({ where: { id: lts.lobbyTierId } });
  if (!lobbyTier) return null;
  const where = { lobbyId_userId: { lobbyId: lts.lobbyId, userId: lts.userId } };
  // Someone banned after paying keeps the ban: no seat comes with the tier.
  if (await prisma.lobbyBan.findUnique({ where, select: { id: true } }).catch(() => null))
    return null;
  const member = await prisma.lobbyMember.findUnique({ where });
  const level = member ? (member.roleLevel ?? 1) : 0;
  if (member && lts.grantedLevel != null && level === lts.grantedLevel) {
    // Given already. A tier switched for a higher one still goes up from here.
    if (level >= lobbyTier.grantLevel) return lobbyTier;
    prior ??= lts.priorLevel ?? undefined;
  }
  let granted: number | null = null;
  if (!member) {
    await prisma.lobbyMember.create({
      data: {
        lobbyId: lts.lobbyId,
        userId: lts.userId,
        roleLevel: lobbyTier.grantLevel,
        role: "MEMBER",
        name: "",
      },
    });
    granted = lobbyTier.grantLevel;
  } else if (level < lobbyTier.grantLevel || prior === 0) {
    granted = Math.max(level, lobbyTier.grantLevel);
    if (granted !== level)
      await prisma.lobbyMember.update({
        where,
        data: { roleLevel: granted, role: lobbyRoleFor(granted) },
      });
  }
  await prisma.lobbyTierSub.update({
    where: { id: lts.id },
    data: { priorLevel: prior ?? level, grantedLevel: granted },
  });
  if (granted != null) applyLobbyRank(lts.lobbyId, lts.userId, granted);
  return lobbyTier;
}

/**
 * Take back what a lobby-tier subscription gave, and only that: the member
 * returns to the level they had before, unless an admin has changed their
 * level since (that change is the admin's to keep). Someone who came in by
 * paying leaves a subscribers' lobby with the tier; elsewhere they stay on as a
 * plain member. Safe to repeat.
 */
export async function revokeLobbyTier(lts: TierSubRow) {
  const lobbyTier = await prisma.lobbyTier.findUnique({ where: { id: lts.lobbyTierId } });
  const where = { lobbyId_userId: { lobbyId: lts.lobbyId, userId: lts.userId } };
  const member = await prisma.lobbyMember.findUnique({ where });
  const had = member ? (member.roleLevel ?? 1) : 0;
  let level = had;
  if (member) {
    if (lts.priorLevel === null || lts.priorLevel === undefined) {
      // Subscribed before the change was recorded: the old rule.
      if (lobbyTier && level === lobbyTier.grantLevel) level = 1;
    } else if (lts.grantedLevel != null && level === lts.grantedLevel) {
      level = Math.max(1, lts.priorLevel);
      if (lts.priorLevel === 0) {
        const lobby = await prisma.lobby.findUnique({
          where: { id: lts.lobbyId },
          select: { joinMode: true },
        });
        if (lobby?.joinMode === "PAID") level = 0;
      }
    }
    if (level === 0) await prisma.lobbyMember.delete({ where });
    else if (level !== member.roleLevel)
      await prisma.lobbyMember.update({
        where,
        data: { roleLevel: level, role: lobbyRoleFor(level) },
      });
  }
  // Nothing is left to undo, whatever arrives next.
  await prisma.lobbyTierSub.update({
    where: { id: lts.id },
    data: { priorLevel: level, grantedLevel: null },
  });
  if (level !== had) applyLobbyRank(lts.lobbyId, lts.userId, level);
  await stoppedRunning(lts.lobbyId, lts.userId, had, level);
  return lobbyTier;
}
