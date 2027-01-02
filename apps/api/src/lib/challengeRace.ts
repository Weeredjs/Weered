import type { PrismaClient } from "@prisma/client";
import { log, swallow } from "./logger";
import { completeTournament } from "./tournamentComplete";
import type { CreateNotification } from "./notifications";

/** A finished challenge counts in every race its winner is in. Both challenge
 *  workers call it: chess races never moved, as only one did. */
export async function creditChallengeRace(
  prisma: PrismaClient,
  userId: string,
  defId: string,
  defLobbyId: string | null | undefined,
  createNotification?: CreateNotification,
  awardPaper?: (
    userId: string,
    type: string,
    amount: number,
    description: string,
    refId?: string,
  ) => Promise<any>,
) {
  const tournaments: any[] = await prisma.tournament.findMany({
    where: {
      format: "CHALLENGE_RACE",
      status: "ACTIVE",
      entries: { some: { userId } },
    },
  });
  if (tournaments.length === 0) return;

  for (const t of tournaments) {
    const pool: string[] = Array.isArray(t.challengePoolIds) ? t.challengePoolIds : [];
    const poolEmpty = pool.length === 0;
    const inPool = pool.includes(defId);
    if (!inPool && !(poolEmpty && t.lobbyId && defLobbyId && t.lobbyId === defLobbyId)) continue;

    const entry = await prisma.tournamentEntry.findFirst({
      where: { tournamentId: t.id, userId },
    });
    if (!entry) continue;

    const points = Math.max(1, t.pointsPerCompletion || 100);
    const updated = await prisma.tournamentEntry.update({
      where: { id: entry.id },
      data: { score: { increment: points } },
    });

    if (createNotification) {
      createNotification({
        userId,
        type: "CHALLENGE_COMPLETED",
        title: `+${points} in ${t.title}`,
        body: `Score: ${updated.score}${t.pointsToWin ? ` / ${t.pointsToWin}` : ""}`,
        actionUrl: t.lobbyId ? `/lobby/${encodeURIComponent(t.lobbyId)}` : undefined,
        meta: { kind: "tournament_race_credit", tournamentId: t.id, points, score: updated.score },
      }).catch(swallow);
    }

    const wc = String(t.raceWinCondition || "DEADLINE").toUpperCase();
    let shouldComplete = false;

    if (wc === "THRESHOLD" && t.pointsToWin && updated.score >= t.pointsToWin) {
      shouldComplete = true;
    } else if (wc === "ALL_COMPLETED") {
      if (pool.length > 0) {
        const completedCount = await prisma.challengeEnrollment.count({
          where: {
            userId,
            status: "COMPLETED",
            completedAt: { gte: t.startsAt },
            instance: { definitionId: { in: pool } },
          },
        });
        if (completedCount >= pool.length) shouldComplete = true;
      }
    }

    if (shouldComplete) {
      log.log(`[tournaments] CHALLENGE_RACE "${t.title}" auto-completing (winner: ${userId})`);
      try {
        await completeTournament(prisma, t.id, { awardPaper, createNotification });
      } catch (err: any) {
        log.warn("[tournaments] auto-complete failed:", err?.message || err);
      }
    }
  }
}
