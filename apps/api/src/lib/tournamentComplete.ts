import { log, swallow } from "./logger";
import type { PrismaClient } from "@prisma/client";
import { grantFlairToUser } from "./flair";
import { isStaffUser } from "./isStaffUser";

type CreateNotification = (opts: {
  userId: string;
  type: string;
  title: string;
  body?: string;
  actionUrl?: string;
  actorId?: string;
  actorName?: string;
  meta?: any;
}) => Promise<any>;

type AwardPaper = (
  userId: string,
  type: string,
  amount: number,
  description: string,
  refId?: string,
) => Promise<{ balance: number } | null>;

export type TournamentCompleteDeps = {
  awardPaper?: AwardPaper;
  createNotification?: CreateNotification;
};

export type TournamentCompleteResult = {
  ok: boolean;
  error?: string;
  tournament?: any;
  payouts?: any[];
};

export async function completeTournament(
  prisma: PrismaClient,
  tournamentId: string,
  deps: TournamentCompleteDeps = {},
): Promise<TournamentCompleteResult> {
  const { awardPaper, createNotification } = deps;

  const tournament = await prisma.tournament.findUnique({ where: { id: tournamentId } });
  if (!tournament) return { ok: false, error: "not_found" };
  if (tournament.status === "COMPLETED" || tournament.status === "CANCELED") {
    return { ok: false, error: "already_finalized" };
  }
  // Finish once: two finishes at the same moment would each pay the prizes.
  const claim = await prisma.tournament.updateMany({
    where: { id: tournamentId, status: { notIn: ["COMPLETED", "CANCELED"] } },
    data: { status: "COMPLETED" },
  });
  if (claim.count === 0) return { ok: false, error: "already_finalized" };
  // Paper prizes come from tournaments Weered staff set up. A member's own
  // tournament, filled with their own second accounts, would otherwise print
  // Paper (fan-out audit, 2026-11-13). Ranks, badges and notoriety stand.
  const paysPaper = await isStaffUser(tournament.createdById).catch(() => false);

  let entries: any[];
  // Only people who scored or played a match have a place: with nobody scored,
  // the first row back was champion.
  let took = (e: any) => e.score > 0;
  if (tournament.format === "LEADERBOARD" || tournament.format === "CHALLENGE_RACE") {
    entries = await prisma.tournamentEntry.findMany({
      where: { tournamentId },
      orderBy: { score: "desc" },
    });
  } else {
    const allEntries = await prisma.tournamentEntry.findMany({ where: { tournamentId } });
    const matches = await prisma.tournamentMatch.findMany({
      where: { tournamentId, status: "CONFIRMED" },
    });
    const stats: Record<string, { wins: number; losses: number; diff: number }> = {};
    for (const e of allEntries) stats[e.id] = { wins: 0, losses: 0, diff: 0 };
    for (const m of matches) {
      if (!m.winnerEntryId) continue;
      const loserId = m.winnerEntryId === m.entryAId ? m.entryBId : m.entryAId;
      if (stats[m.winnerEntryId]) stats[m.winnerEntryId].wins++;
      if (loserId && stats[loserId]) stats[loserId].losses++;
      if (m.scoreA != null && m.scoreB != null && m.entryAId && m.entryBId) {
        if (stats[m.entryAId!]) stats[m.entryAId!].diff += m.scoreA - m.scoreB;
        if (stats[m.entryBId!]) stats[m.entryBId!].diff += m.scoreB - m.scoreA;
      }
    }
    took = (e: any) => e._wins + e._losses > 0;
    entries = allEntries
      .map((e: any) => ({
        ...e,
        _wins: stats[e.id].wins,
        _losses: stats[e.id].losses,
        _diff: stats[e.id].diff,
      }))
      .sort((a: any, b: any) => {
        if (b._wins !== a._wins) return b._wins - a._wins;
        if (b._diff !== a._diff) return b._diff - a._diff;
        return a._losses - b._losses;
      });
  }

  entries = entries.filter(took);
  for (let i = 0; i < entries.length; i++) {
    await prisma.tournamentEntry.update({
      where: { id: entries[i].id },
      data: { rank: i + 1 },
    });
  }
  // A member's own tournament can start by itself, so a string of tiny ones
  // between second accounts would pay out all day: it counts for badges and
  // notoriety with four people who took part and a day's running, and once a
  // week each (hardening 2026-12-22). Weered's own always count.
  const counts =
    paysPaper ||
    (entries.length >= 4 && Date.now() - tournament.startsAt.getTime() >= 24 * 3600_000);
  const lately =
    paysPaper || !counts
      ? new Set<string>()
      : new Set(
          (
            await prisma.notorietyEvent.findMany({
              where: {
                userId: { in: entries.map((e) => e.userId).filter(Boolean) },
                action: { startsWith: "TOURNAMENT_" },
                createdAt: { gte: new Date(Date.now() - 7 * 86400_000) },
              },
              select: { userId: true },
            })
          ).map((x) => x.userId),
        );

  const tier = (rank: number, total: number) => {
    if (rank === 1) return "CHAMPION";
    if (rank <= 3) return "PODIUM";
    if (rank <= 8 && total >= 8) return "TOP8";
    if (rank <= 16 && total >= 16) return "TOP16";
    return null;
  };
  const defaultPayout = (t: string, total: number) => {
    const scale = Math.min(1.0, Math.log2(Math.max(2, total)) / 4);
    switch (t) {
      case "CHAMPION":
        return { paper: Math.round(2000 * scale), notoriety: Math.round(500 * scale) };
      case "PODIUM":
        return { paper: Math.round(1000 * scale), notoriety: Math.round(250 * scale) };
      case "TOP8":
        return { paper: Math.round(500 * scale), notoriety: Math.round(100 * scale) };
      case "TOP16":
        return { paper: Math.round(200 * scale), notoriety: Math.round(50 * scale) };
      default:
        return { paper: 0, notoriety: 0 };
    }
  };

  const total = entries.length;
  const payouts: any[] = [];
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const t = tier(i + 1, total);
    if (!t || !e.userId) continue;
    const p = defaultPayout(t, total);
    if (!paysPaper) p.paper = 0;
    if (!counts || lately.has(e.userId)) p.notoriety = 0;
    payouts.push({ userId: e.userId, displayName: e.displayName, rank: i + 1, tier: t, ...p });
    if (awardPaper && p.paper > 0) {
      await awardPaper(
        e.userId,
        "EARN_COMPETITION",
        p.paper,
        `${tournament.title} · ${t}`,
        tournamentId,
      ).catch(swallow);
    }
    if (p.notoriety > 0) {
      try {
        await prisma.notorietyEvent.create({
          data: {
            userId: e.userId,
            action: `TOURNAMENT_${t}`,
            points: p.notoriety,
            refId: tournamentId,
          },
        });
        await prisma.user.update({
          where: { id: e.userId },
          data: { notoriety: { increment: p.notoriety } },
        });
      } catch (e) {
        swallow(e);
      }
    }

    if (counts && (t === "CHAMPION" || t === "PODIUM")) {
      try {
        const rankLabel = i + 1 === 1 ? "Champion" : i + 1 === 2 ? "Runner-Up" : "3rd Place";
        const badgeName = `${tournament.title} · ${rankLabel}`;
        let badge = await prisma.challengeBadge.findFirst({ where: { name: badgeName } });
        if (!badge) {
          badge = await prisma.challengeBadge.create({
            data: {
              name: badgeName,
              description: `Top ${i + 1} finish · ${tournament.format}`,
              rarity: i + 1 === 1 ? 4 : 3,
            },
          });
        }
        await prisma.userBadge.upsert({
          where: { userId_badgeId: { userId: e.userId, badgeId: badge.id } },
          update: {},
          create: { userId: e.userId, badgeId: badge.id },
        });
      } catch (err) {
        log.warn("[tournament] badge award failed:", err);
      }
    }

    if (createNotification) {
      await createNotification({
        userId: e.userId,
        type: "CHALLENGE_COMPLETED",
        title:
          t === "CHAMPION"
            ? `🏆 You won ${tournament.title}`
            : `Top ${i + 1} in ${tournament.title}`,
        body:
          p.paper > 0 || p.notoriety > 0
            ? `Awarded ${p.paper > 0 ? `${p.paper}P` : ""}${p.paper > 0 && p.notoriety > 0 ? " + " : ""}${p.notoriety > 0 ? `${p.notoriety} Notoriety` : ""}.`
            : "Honor only — no payout.",
        actionUrl: tournament.lobbyId
          ? `/lobby/${encodeURIComponent(tournament.lobbyId)}`
          : undefined,
        meta: { kind: "tournament_complete", tournamentId, rank: i + 1, tier: t },
      }).catch(swallow);
    }
  }

  // Flair for a place, as POST /tournaments/:id/rewards saves it. It was looked
  // for under a name that route never used, so none was given when a
  // tournament finished by itself (hardening 2026-12-22).
  for (const rw of Array.isArray(tournament.rewards) ? (tournament.rewards as any[]) : []) {
    if (rw?.kind !== "FLAIR") continue;
    const winner = entries[(Number(rw.rank) || 1) - 1];
    if (!winner?.userId) continue;
    const userId = winner.userId;
    const acquiredFrom = `tournament:${tournamentId}`;
    try {
      if (rw.flairItemId)
        await grantFlairToUser(prisma, userId, String(rw.flairItemId), acquiredFrom);
      const itemId = String(rw.itemId || "");
      if (!itemId || (await prisma.userItem.findFirst({ where: { userId, itemId, acquiredFrom } })))
        continue;
      await prisma.userItem.create({ data: { userId, itemId, acquiredFrom, acquiredPrice: 0 } });
      await prisma.storeItem.update({
        where: { id: itemId },
        data: { totalMinted: { increment: 1 } },
      });
    } catch (err) {
      log.warn("[tournament] flair grant failed:", err);
    }
  }

  const updated = await prisma.tournament.update({
    where: { id: tournamentId },
    data: { status: "COMPLETED" },
  });

  return { ok: true, tournament: updated, payouts };
}
