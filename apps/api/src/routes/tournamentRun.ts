import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { swallow } from "../lib/logger";
import { isRealDate, sizeProblem } from "../lib/fieldSize";
import { canManageLobby } from "../lib/lobbyAccess";
import { refusedHere } from "../lib/lobbyBanGate";
import { staffHere } from "../lib/isStaffUser";
import type { CreateNotification } from "../lib/notifications";

// Running a tournament once it's made: editing, starting, calling it off, and
// what a lobby shows of it. The screens for all of this were there and these
// routes weren't, so a member's tournament could never start or be removed,
// and it counted as their one live tournament for good (hardening 2026-12-22).

type Opts = {
  authFromHeader: (h?: string) => { id: string } | null;
  createNotification?: CreateNotification;
};

/** Formats scored as people play. The others start with a draw. */
export const SCORED = ["CHALLENGE_RACE", "LEADERBOARD"];

/** How a leaderboard can be scored (challengeWorker.ts, tournamentCycle). */
const RULES = ["challenge_completions", "total_kills", "total_activities", "fastest_clear"];

/** A rule something actually scores: "manual" was what the form sent, and no
 *  screen enters a score, so those stayed at nought for everyone. */
export function scoringRuleFor(format: string, raw: any): Record<string, unknown> {
  if (format !== "LEADERBOARD") return raw && typeof raw === "object" ? raw : {};
  const type = RULES.includes(raw?.type) ? raw.type : "challenge_completions";
  const rule: Record<string, unknown> = { type };
  if (Array.isArray(raw?.definitionIds))
    rule.definitionIds = raw.definitionIds
      .filter((x: unknown) => typeof x === "string")
      .slice(0, 50);
  if (typeof raw?.activityHash === "string") rule.activityHash = raw.activityHash.slice(0, 40);
  return rule;
}

/** Everyone playing everyone is a lot of matches past a couple of dozen. */
export function entryCap(format: string, raw: unknown): number {
  const n = Number.parseInt(String(raw ?? ""), 10) || (format === "ROUND_ROBIN" ? 16 : 100);
  return Math.max(2, Math.min(format === "ROUND_ROBIN" ? 32 : 256, n));
}

type Run = { createdById: string; lobbyId: string | null };

/** Whoever made it, whoever runs its lobby, and staff. */
export async function runsTournament(userId: string, t: Run): Promise<boolean> {
  if (t.createdById === userId) return true;
  return t.lobbyId ? canManageLobby(userId, t.lobbyId) : staffHere(userId, null);
}

/** Settles a match without the players: whoever runs the tournament, unless
 *  they're in the match themselves. Weered's own staff always may. */
export async function judgesMatch(
  userId: string,
  m: { tournamentId: string; entryAId: string | null; entryBId: string | null },
): Promise<boolean> {
  const t = await prisma.tournament.findUnique({
    where: { id: m.tournamentId },
    select: { createdById: true, lobbyId: true },
  });
  if (!t) return false;
  if (await staffHere(userId, t.lobbyId)) return true;
  const ids = [m.entryAId, m.entryBId].filter((x): x is string => !!x);
  const playing = await prisma.tournamentEntry.count({ where: { id: { in: ids }, userId } });
  return playing === 0 && (await runsTournament(userId, t));
}

const idParam = { schema: { tags: ["tournaments"], params: z.object({ id: z.string().min(1) }) } };

export default function tournamentRunRoutes(app: FastifyInstance, opts: Opts) {
  const { authFromHeader, createNotification } = opts;

  /** The tournament, if this person runs it; answers the request if not. */
  async function mine(req: any, reply: any) {
    const u = authFromHeader(req.headers?.authorization);
    if (!u) return void reply.code(401).send({ ok: false, error: "unauthorized" });
    const t = await prisma.tournament.findUnique({
      where: { id: String(req.params?.id || "") },
      include: { _count: { select: { entries: true, matches: true } } },
    });
    if (!t) return void reply.code(404).send({ ok: false, error: "not_found" });
    if (await refusedHere(reply, t.lobbyId, u.id)) return;
    if (!(await runsTournament(u.id, t)))
      return void reply.code(403).send({ ok: false, error: "forbidden" });
    return { u, t };
  }

  app.patch("/tournaments/:id", idParam, async (req, reply) => {
    const got = await mine(req, reply);
    if (!got) return reply;
    const { t } = got;
    if (t.status === "COMPLETED" || t.status === "CANCELED")
      return reply.code(400).send({ ok: false, error: "tournament_closed" });
    const b = ((req as any).body || {}) as any;
    const big = sizeProblem(b, {
      title: 200,
      description: 4000,
      featuredMode: 80,
      raceWinCondition: 40,
      challengePoolIds: 4000,
    });
    if (big) return reply.code(400).send({ ok: false, ...big });
    const started = t.status === "ACTIVE" || t._count.matches > 0;
    const data: any = {};
    if (typeof b.title === "string" && b.title.trim()) data.title = b.title.trim();
    if (typeof b.description === "string") data.description = b.description.trim();
    if (b.featuredMode !== undefined)
      data.featuredMode = ["UPCOMING", "ACTIVE"].includes(b.featuredMode) ? b.featuredMode : null;
    for (const k of ["startsAt", "endsAt"] as const) {
      if (b[k] === undefined || (k === "startsAt" && started)) continue;
      if (!isRealDate(b[k])) return reply.code(400).send({ ok: false, error: "bad_date" });
      data[k] = new Date(b[k]);
    }
    if (
      (data.startsAt || data.endsAt) &&
      (data.endsAt || t.endsAt) <= (data.startsAt || t.startsAt)
    )
      return reply.code(400).send({
        ok: false,
        error: "bad_date",
        message: "It has to end after it starts.",
      });
    if (b.maxEntries !== undefined)
      data.maxEntries = Math.max(t._count.entries, entryCap(t.format, b.maxEntries));
    // What people signed up to is settled once it has started.
    if (!started && t.format === "CHALLENGE_RACE") {
      if (b.pointsPerCompletion !== undefined)
        data.pointsPerCompletion = Math.max(1, Number.parseInt(b.pointsPerCompletion) || 100);
      if (b.pointsToWin !== undefined)
        data.pointsToWin = b.pointsToWin === null ? null : Number.parseInt(b.pointsToWin) || null;
      if (["THRESHOLD", "DEADLINE", "ALL_COMPLETED"].includes(b.raceWinCondition))
        data.raceWinCondition = b.raceWinCondition;
      if (Array.isArray(b.challengePoolIds))
        data.challengePoolIds = b.challengePoolIds.filter((x: unknown) => typeof x === "string");
    }
    const tournament = await prisma.tournament.update({ where: { id: t.id }, data });
    return reply.send({ ok: true, tournament });
  });

  /** Starts one that's scored as people play; the others start with a draw. */
  app.post("/tournaments/:id/start", idParam, async (req, reply) => {
    const got = await mine(req, reply);
    if (!got) return reply;
    if (!SCORED.includes(got.t.format))
      return reply.code(400).send({ ok: false, error: "wrong_format" });
    if (got.t.endsAt <= new Date())
      return reply.code(400).send({
        ok: false,
        error: "already_over",
        message: "Its end time has passed. Move that first.",
      });
    const began = await prisma.tournament.updateMany({
      where: { id: got.t.id, status: "REGISTRATION" },
      data: { status: "ACTIVE", startsAt: new Date() },
    });
    if (began.count === 0) return reply.code(400).send({ ok: false, error: "already_started" });
    return reply.send({ ok: true });
  });

  /** Removed if nobody else is in it yet; called off, and people told, if so. */
  app.delete("/tournaments/:id", idParam, async (req, reply) => {
    const got = await mine(req, reply);
    if (!got) return reply;
    const { u, t } = got;
    if (t.status === "COMPLETED" && !(await staffHere(u.id, t.lobbyId)))
      return reply.code(400).send({
        ok: false,
        error: "tournament_closed",
        message: "A finished tournament stays in the record.",
      });
    const others = await prisma.tournamentEntry.findMany({
      where: { tournamentId: t.id, userId: { not: u.id } },
      select: { userId: true },
      take: 300,
    });
    const over = t.status === "COMPLETED" || t.status === "CANCELED";
    if (over || (others.length === 0 && t._count.matches === 0)) {
      await prisma.tournament.delete({ where: { id: t.id } });
      return reply.send({ ok: true, mode: "deleted" });
    }
    const off = await prisma.tournament.updateMany({
      where: { id: t.id, status: { in: ["REGISTRATION", "ACTIVE"] } },
      data: { status: "CANCELED" },
    });
    if (off.count > 0 && createNotification)
      for (const e of others)
        if (e.userId)
          await createNotification({
            userId: e.userId,
            type: "LOBBY_EVENT",
            title: `${t.title} was called off`,
            actionUrl: t.lobbyId ? `/lobby/${encodeURIComponent(t.lobbyId)}` : undefined,
            meta: { kind: "tournament_canceled", tournamentId: t.id },
          }).catch(swallow);
    return reply.send({ ok: true, mode: "canceled" });
  });

  /** The strip at the top of a lobby: matches on now, what's running, what's
   *  about to start, and who just won. */
  app.get("/tournaments/featured", async (req, reply) => {
    const lobbyId = String((req as any).query?.lobbyId || "").slice(0, 120);
    if (!lobbyId) return reply.send({ ok: true, items: [] });
    const now = Date.now();
    const rows = await prisma.tournament.findMany({
      where: {
        lobbyId,
        OR: [
          { status: "ACTIVE" },
          { status: "REGISTRATION", featuredMode: { not: null } },
          { status: "REGISTRATION", startsAt: { lte: new Date(now + 24 * 3600_000) } },
          { status: "COMPLETED", updatedAt: { gte: new Date(now - 48 * 3600_000) } },
        ],
      },
      orderBy: { startsAt: "asc" },
      take: 12,
      include: {
        _count: { select: { entries: true } },
        entries: { orderBy: [{ rank: "asc" }, { score: "desc" }], take: 1 },
      },
    });
    const running = rows.filter((t) => t.status === "ACTIVE");
    const live = running.length
      ? await prisma.tournamentMatch.findMany({
          where: { tournamentId: { in: running.map((t) => t.id) }, status: "LIVE" },
          orderBy: { liveAt: "desc" },
          take: 6,
        })
      : [];
    const ids = live.flatMap((m) => [m.entryAId, m.entryBId]).filter((x): x is string => !!x);
    const players = ids.length
      ? await prisma.tournamentEntry.findMany({
          where: { id: { in: ids } },
          select: { id: true, displayName: true, userId: true },
        })
      : [];
    const player = (id: string | null) => players.find((p) => p.id === id) || null;
    const brief = (t: (typeof rows)[number]) => ({
      id: t.id,
      title: t.title,
      format: t.format,
      lobbyId,
    });
    const top = (t: (typeof rows)[number]) =>
      t.entries[0]
        ? {
            displayName: t.entries[0].displayName,
            userId: t.entries[0].userId,
            score: t.entries[0].score,
          }
        : null;
    return reply.send({
      ok: true,
      items: [
        ...live.map((m) => ({
          kind: "live_match",
          id: m.id,
          round: m.round,
          bracketPosition: m.bracketPosition,
          bracketSide: m.bracketSide,
          scoreA: m.scoreA,
          scoreB: m.scoreB,
          liveAt: m.liveAt,
          twitchLogin: m.twitchLogin,
          pgcrInstanceId: m.pgcrInstanceId,
          tournament: brief(running.find((t) => t.id === m.tournamentId)!),
          entryA: player(m.entryAId),
          entryB: player(m.entryBId),
        })),
        ...rows
          .filter((t) => t.status !== "COMPLETED")
          .map((t) => ({
            kind: t.status === "ACTIVE" || t.featuredMode === "ACTIVE" ? "active" : "upcoming",
            tournament: {
              ...brief(t),
              description: t.description,
              status: t.status,
              startsAt: t.startsAt,
              endsAt: t.endsAt,
              registrationOpensAt: t.registrationOpensAt,
              maxEntries: t.maxEntries,
              minEntries: t.minEntries,
              entryCount: t._count.entries,
              pointsToWin: t.pointsToWin,
              leader: SCORED.includes(t.format) && t.entries[0]?.score ? top(t) : null,
            },
          })),
        ...rows
          .filter((t) => t.status === "COMPLETED" && t.entries[0]?.rank === 1)
          .map((t) => ({
            kind: "recent_champion",
            tournament: { ...brief(t), completedAt: t.updatedAt },
            champion: top(t),
          })),
      ],
    });
  });

  /** A race's challenges, and how far the person asking is with each. */
  app.get("/tournaments/:id/pool-status", idParam, async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    const t = await prisma.tournament.findUnique({
      where: { id: String((req as any).params?.id || "") },
      select: { challengePoolIds: true },
    });
    if (!t) return reply.code(404).send({ ok: false, error: "not_found" });
    const ids = (Array.isArray(t.challengePoolIds) ? t.challengePoolIds : []) as string[];
    if (!ids.length) return reply.send({ ok: true, pool: [] });
    const defs = await prisma.challengeDefinition.findMany({
      where: { id: { in: ids } },
      select: { id: true, title: true, description: true, category: true, status: true },
    });
    const open = await prisma.challengeInstance.findMany({
      where: { definitionId: { in: ids }, status: "ACTIVE" },
      orderBy: { startsAt: "desc" },
      select: { id: true, definitionId: true },
    });
    const took = u
      ? await prisma.challengeEnrollment.findMany({
          where: {
            userId: u.id,
            status: { not: "ABANDONED" },
            instance: { definitionId: { in: ids } },
          },
          orderBy: { createdAt: "desc" },
          include: { instance: { select: { definitionId: true } } },
        })
      : [];
    return reply.send({
      ok: true,
      pool: ids.flatMap((id) => {
        const d = defs.find((x) => x.id === id);
        if (!d) return [];
        const inst = open.find((i) => i.definitionId === id);
        const e =
          took.find((x) => x.instanceId === inst?.id) ||
          took.find((x) => x.instance.definitionId === id);
        return [
          {
            defId: id,
            title: d.title,
            description: d.description,
            category: d.category,
            defStatus: d.status,
            instanceId: inst?.id ?? null,
            enrolled: !!e,
            enrollmentStatus: e?.status ?? null,
            progress: e?.progress ?? null,
            completedAt: e?.completedAt ?? null,
          },
        ];
      }),
    });
  });
}
