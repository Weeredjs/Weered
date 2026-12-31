import { swallow } from "./logger";
import type { PrismaClient } from "@prisma/client";
import { completeTournament, type TournamentCompleteDeps } from "./tournamentComplete";

type CreateNotification = (n: {
  userId: string;
  type: string;
  title: string;
  body?: string;
  actionUrl?: string;
  actorId?: string;
  actorName?: string;
  meta?: any;
}) => Promise<any>;

export type BracketAdvanceOpts = {
  createNotification?: CreateNotification;
  awardPaper?: TournamentCompleteDeps["awardPaper"];
};

export async function notifyMatchReady(
  prisma: PrismaClient,
  matchId: string,
  opts: BracketAdvanceOpts = {},
) {
  const { createNotification } = opts;
  if (!createNotification) return;
  try {
    const m = await prisma.tournamentMatch.findUnique({
      where: { id: matchId },
      include: { tournament: { select: { id: true, title: true, lobbyId: true } } },
    });
    if (!m) return;
    const entryIds = [m.entryAId, m.entryBId].filter((x): x is string => Boolean(x));
    const entries = await prisma.tournamentEntry.findMany({
      where: { id: { in: entryIds } },
      select: { userId: true, displayName: true },
    });
    const opponentName = (uid: string) => {
      for (const e of entries) if (e.userId && e.userId !== uid) return e.displayName;
      return "your opponent";
    };
    for (const e of entries) {
      if (!e.userId) continue;
      await createNotification({
        userId: e.userId,
        type: "LOBBY_EVENT",
        title: `Your ${m.tournament.title} match is ready`,
        body: `vs. ${opponentName(e.userId)} — Round ${m.round}${m.bracketSide ? ` (${m.bracketSide})` : ""}.`,
        actionUrl: m.tournament.lobbyId
          ? `/lobby/${encodeURIComponent(m.tournament.lobbyId)}`
          : undefined,
        meta: { kind: "tournament_match_ready", tournamentId: m.tournament.id, matchId },
      });
    }
  } catch (e) {
    swallow(e);
  }
}

/** Someone who left after the draw: they keep their place in the record, and
 *  every match they haven't played goes to whoever they'd have met. */
const hasLeft = (e: { scoreBreakdown: unknown } | null | undefined) =>
  !!(e?.scoreBreakdown as { withdrawn?: boolean } | null)?.withdrawn;

const OPEN = ["PENDING", "READY", "LIVE", "REPORTED", "DISPUTED"] as const;

/** Puts the winner through to the next match, and finishes the tournament
 *  after the last one. `replace` is for a result put right by whoever runs it:
 *  the wrong player gives up their place in a match not yet played. */
export async function advanceWinner(
  prisma: PrismaClient,
  matchId: string,
  opts: BracketAdvanceOpts & { replace?: boolean } = {},
): Promise<void> {
  const m = await prisma.tournamentMatch.findUnique({ where: { id: matchId } });
  if (!m || !m.winnerEntryId) return;

  if (m.nextMatchId) {
    const slot = m.bracketPosition % 2 === 0 ? "entryAId" : "entryBId";
    const placed = await prisma.tournamentMatch.updateMany({
      where: opts.replace
        ? { id: m.nextMatchId, status: { in: ["PENDING", "READY"] } }
        : { id: m.nextMatchId, [slot]: null },
      data: { [slot]: m.winnerEntryId },
    });
    if (placed.count > 0) {
      // Set by whichever of the two feeders lands second, both at once included.
      const ready = await prisma.tournamentMatch.updateMany({
        where: {
          id: m.nextMatchId,
          status: "PENDING",
          entryAId: { not: null },
          entryBId: { not: null },
        },
        data: { status: "READY" },
      });
      if (!(await walkover(prisma, m.nextMatchId, opts)) && ready.count > 0)
        await notifyMatchReady(prisma, m.nextMatchId, opts);
    }
  }

  const left = await prisma.tournamentMatch.count({
    where: { tournamentId: m.tournamentId, status: { in: [...OPEN] } },
  });
  if (left === 0) await completeTournament(prisma, m.tournamentId, opts);
}

/** An open match with both players named, one of whom has left: the other
 *  wins it. True when it was settled. */
async function walkover(
  prisma: PrismaClient,
  matchId: string,
  opts: BracketAdvanceOpts,
): Promise<boolean> {
  const m = await prisma.tournamentMatch.findUnique({ where: { id: matchId } });
  if (!m?.entryAId || !m.entryBId) return false;
  const two = await prisma.tournamentEntry.findMany({
    where: { id: { in: [m.entryAId, m.entryBId] } },
    select: { id: true, scoreBreakdown: true },
  });
  const gone = two.find(hasLeft);
  if (!gone) return false;
  const settled = await prisma.tournamentMatch.updateMany({
    where: { id: m.id, status: { in: [...OPEN] } },
    data: {
      status: "CONFIRMED",
      winnerEntryId: gone.id === m.entryAId ? m.entryBId : m.entryAId,
      scoreA: null,
      scoreB: null,
      confirmedAt: new Date(),
      notes: "Walkover",
    },
  });
  if (settled.count > 0) await advanceWinner(prisma, m.id, opts);
  return true;
}

/** Leaving a tournament. Before the draw the entry goes; after it, their open
 *  matches are walkovers: deleting the entry left the other player with
 *  nobody to confirm a result (hardening 2026-12-22). */
export async function leaveTournament(
  prisma: PrismaClient,
  tournamentId: string,
  userId: string,
  opts: BracketAdvanceOpts = {},
): Promise<{ ok: boolean; error?: string }> {
  const t = await prisma.tournament.findUnique({
    where: { id: tournamentId },
    select: { status: true, _count: { select: { matches: true } } },
  });
  const entry = await prisma.tournamentEntry.findFirst({ where: { tournamentId, userId } });
  if (!t || !entry) return { ok: true };
  if (t.status === "COMPLETED" || t.status === "CANCELED")
    return { ok: false, error: "tournament_closed" };
  if (t._count.matches === 0) {
    await prisma.tournamentEntry.deleteMany({ where: { id: entry.id } });
    return { ok: true };
  }
  await prisma.tournamentEntry.update({
    where: { id: entry.id },
    data: { scoreBreakdown: { ...((entry.scoreBreakdown as object) || {}), withdrawn: true } },
  });
  const open = await prisma.tournamentMatch.findMany({
    where: {
      tournamentId,
      status: { in: [...OPEN] },
      OR: [{ entryAId: entry.id }, { entryBId: entry.id }],
    },
    select: { id: true },
  });
  for (const m of open) await walkover(prisma, m.id, opts);
  return { ok: true };
}

/** Banned from a lobby: out of every tournament still running in it. */
export async function leaveLobbyTournaments(
  prisma: PrismaClient,
  lobbyId: string,
  userId: string,
): Promise<void> {
  const mine = await prisma.tournamentEntry.findMany({
    where: { userId, tournament: { lobbyId, status: { in: ["REGISTRATION", "ACTIVE"] } } },
    select: { tournamentId: true },
  });
  for (const e of mine) await leaveTournament(prisma, e.tournamentId, userId).catch(swallow);
}
