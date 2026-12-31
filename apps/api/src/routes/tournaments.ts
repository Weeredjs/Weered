import { log, swallow } from "../lib/logger";
import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma";
import { z } from "zod";
import { isStaffUser as sharedIsStaffUser, staffHere } from "../lib/isStaffUser";
import { isStaffRole } from "../lib/lobbyAuth";
import { isRealDate, sizeProblem } from "../lib/fieldSize";
import { lobbyBanGate } from "../lib/lobbyBanGate";
import { completeTournament } from "../lib/tournamentComplete";
import { randomInt } from "node:crypto";
import { refusedHere } from "../lib/lobbyBanGate";
import { enrollIn } from "../lib/challengeEnroll";
import { drawRoundRobin, drawSingle } from "../lib/tournamentDraw";
import { advanceWinner, leaveTournament, notifyMatchReady } from "../lib/tournamentBracket";
import tournamentRunRoutes, {
  SCORED,
  entryCap,
  judgesMatch,
  runsTournament,
  scoringRuleFor,
} from "./tournamentRun";

// What a tournament may hold (lib/fieldSize.ts). The longest live title is 34
// characters and description 406; rules and rewards are under 100 as JSON.
const TOURNAMENT_LIMITS = {
  title: 200,
  description: 4000,
  iconUrl: 500,
  format: 40,
  entryType: 40,
  lobbyId: 64,
  featuredMode: 80,
  raceWinCondition: 40,
  scoringRule: 4000,
  rewards: 8000,
  challengePoolIds: 4000,
} as const;

type Opts = {
  authFromHeader: (h?: string) => { id: string; globalRole?: string } | null;
  awardNotoriety: (userId: string, action: string) => Promise<number | null>;
  awardPaper?: (
    userId: string,
    type: string,
    amount: number,
    description: string,
    refId?: string,
  ) => Promise<{ balance: number } | null>;
  getGlobalRole?: (userId: string) => Promise<string>;
  canAccessStaff?: (role: string) => boolean;
  createNotification?: (opts: {
    userId: string;
    type: string;
    title: string;
    body?: string;
    actionUrl?: string;
    actorId?: string;
    actorName?: string;
    meta?: any;
  }) => Promise<any>;
};

export default async function tournamentsRoutes(app: FastifyInstance, opts: Opts) {
  // Someone banned from a lobby changes nothing in it (lib/lobbyBanGate.ts).
  app.addHook(
    "preHandler",
    lobbyBanGate((h?: string) => opts.authFromHeader(h) as any),
  );
  const {
    authFromHeader,
    awardNotoriety: _awardNotoriety,
    awardPaper,
    createNotification,
    getGlobalRole,
    canAccessStaff,
  } = opts;

  // Staff, admin or the owner: support answers people and moderates, it does
  // not run prizes or pay-outs (fan-out audit, 2026-11-13).
  const isStaffUser = (userId: string) => sharedIsStaffUser(userId, getGlobalRole, isStaffRole);

  async function enrichRewards(rows: any[]): Promise<void> {
    const ids = new Set<string>();
    for (const t of rows) {
      const arr = Array.isArray(t?.rewards) ? t.rewards : [];
      for (const r of arr) if (r?.kind === "FLAIR" && r?.itemId) ids.add(r.itemId);
    }
    if (ids.size === 0) return;
    const items: any[] = await prisma.storeItem.findMany({
      where: { id: { in: Array.from(ids) } },
      select: { id: true, name: true, imageUrl: true, category: true, rarity: true },
    });
    const byId = new Map(items.map((i) => [i.id, i]));
    for (const t of rows) {
      const arr = Array.isArray(t?.rewards) ? t.rewards : [];
      t.rewards = arr.map((r: any) => {
        if (r?.kind === "FLAIR" && r?.itemId) {
          const it = byId.get(r.itemId);
          if (it) return { ...r, item: it };
        }
        return r;
      });
    }
  }

  /** A race counts challenges, so entering it takes up the ones in its pool.
   *  The page has always said so. */
  async function takeUpPool(t: { format: string; challengePoolIds: unknown }, userId: string) {
    const pool = Array.isArray(t.challengePoolIds) ? (t.challengePoolIds as string[]) : [];
    if (t.format !== "CHALLENGE_RACE" || !pool.length) return;
    const open = await prisma.challengeInstance.findMany({
      where: { definitionId: { in: pool }, status: "ACTIVE" },
      include: { definition: true },
      take: 20,
    });
    for (const inst of open) await enrollIn(inst, userId).catch(swallow);
  }

  app.get("/tournaments", async (req, reply) => {
    const { lobbyId, status } = req.query as any;
    const where: any = {};
    if (lobbyId) where.lobbyId = lobbyId;
    if (status === "all") {
    } else if (status) where.status = status;
    else where.status = { in: ["REGISTRATION", "ACTIVE"] };
    const tournaments = await prisma.tournament.findMany({
      where,
      include: { _count: { select: { entries: true } } },
      orderBy: { startsAt: "asc" },
      take: 50,
    });
    await enrichRewards(tournaments as any[]);
    return reply.send({ ok: true, tournaments });
  });

  app.get("/tournaments/:id", async (req, reply) => {
    const id = String((req as any).params?.id || "");
    const tournament = await prisma.tournament.findUnique({
      where: { id },
      include: {
        entries: { orderBy: { score: "desc" }, take: 100 },
        _count: { select: { entries: true } },
      },
    });
    if (!tournament) return reply.code(404).send({ ok: false, error: "not_found" });
    await enrichRewards([tournament] as any[]);
    return reply.send({ ok: true, tournament });
  });

  app.post(
    "/tournaments",
    {
      schema: { tags: ["tournaments"] },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const body = (req.body || {}) as any;
      // Sizes first (lib/fieldSize.ts): this stored whatever it was sent.
      const big = sizeProblem(body, TOURNAMENT_LIMITS);
      if (big) return reply.code(400).send({ ok: false, ...big });
      if (!isRealDate(body.startsAt) || !isRealDate(body.endsAt))
        return reply.code(400).send({
          ok: false,
          error: "bad_date",
          message: "A tournament needs a start and an end.",
        });
      const lobbyId = body.lobbyId || null;
      const staff = await staffHere(u.id, lobbyId);

      if (!staff) {
        if (!lobbyId) {
          return reply.code(403).send({
            ok: false,
            error: "forbidden",
            message: "Create tournaments from inside a lobby.",
          });
        }
        const lobby = await prisma.lobby.findUnique({
          where: { id: lobbyId },
          select: { name: true, ownerId: true },
        });
        if (lobby && lobby.ownerId !== u.id) {
          const member = await prisma.lobbyMember.findUnique({
            where: { lobbyId_userId: { lobbyId, userId: u.id } },
            select: { roleLevel: true },
          });
          if (!member) {
            return reply.code(403).send({
              ok: false,
              error: "not_a_member",
              message: `Join the ${lobby?.name || "lobby"} to create a tournament here.`,
            });
          }
        }
        const liveCount = await prisma.tournament.count({
          where: { createdById: u.id, status: { in: ["REGISTRATION", "ACTIVE"] } },
        });
        if (liveCount >= 1) {
          return reply.code(400).send({
            ok: false,
            error: "active_limit",
            message:
              "You already have a live tournament. Finish or remove it before starting another.",
          });
        }
      }

      // Double elimination was offered and could never be finished: at every
      // size it left one player waiting in the final.
      const format = body.format || "LEADERBOARD";
      if (![...SCORED, "BRACKET", "ROUND_ROBIN"].includes(format))
        return reply.code(400).send({
          ok: false,
          error: "bad_format",
          message: "Pick a race, a leaderboard, a bracket or a league.",
        });
      if (new Date(body.endsAt) <= new Date(body.startsAt))
        return reply.code(400).send({
          ok: false,
          error: "bad_date",
          message: "It has to end after it starts.",
        });
      const isRace = format === "CHALLENGE_RACE";
      const tournament = await prisma.tournament.create({
        data: {
          title: String(body.title || "").trim(),
          description: String(body.description || "").trim(),
          iconUrl: body.iconUrl || null,
          format,
          entryType: body.entryType || "SOLO",
          lobbyId,
          createdById: u.id,
          scoringRule: scoringRuleFor(format, body.scoringRule),
          registrationOpensAt: new Date(body.registrationOpensAt || Date.now()),
          startsAt: new Date(body.startsAt),
          endsAt: new Date(body.endsAt),
          maxEntries: entryCap(format, body.maxEntries),
          minEntries: Number.parseInt(body.minEntries) || 2,
          // Prizes are staff's to set (POST /tournaments/:id/rewards): a
          // member-made tournament could name any flair as its prize and have
          // it minted to the winner (fan-out audit, 2026-11-13).
          rewards: staff ? body.rewards || [] : [],
          featuredMode: body.featuredMode || null,
          pointsPerCompletion: isRace ? Number.parseInt(body.pointsPerCompletion) || 100 : 100,
          pointsToWin: isRace && body.pointsToWin != null ? Number(body.pointsToWin) : null,
          raceWinCondition: isRace ? body.raceWinCondition || "DEADLINE" : null,
          challengePoolIds:
            isRace && Array.isArray(body.challengePoolIds) ? body.challengePoolIds : [],
        } as any,
      });
      return reply.send({ ok: true, tournament });
    },
  );

  app.post(
    "/tournaments/:id/register",
    {
      schema: { tags: ["tournaments"], params: z.object({ id: z.string().min(1) }) },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const id = String((req as any).params?.id || "");
      const tournament = await prisma.tournament.findUnique({
        where: { id },
        include: { _count: { select: { entries: true } } },
      });
      if (!tournament) return reply.code(404).send({ ok: false, error: "not_found" });

      if (tournament.lobbyId) {
        const lobby = await prisma.lobby.findUnique({
          where: { id: tournament.lobbyId },
          select: { name: true, ownerId: true },
        });
        if (lobby && lobby.ownerId !== u.id) {
          const member = await prisma.lobbyMember.findUnique({
            where: { lobbyId_userId: { lobbyId: tournament.lobbyId, userId: u.id } },
            select: { roleLevel: true },
          });
          if (!member) {
            return reply.code(403).send({
              ok: false,
              error: "not_a_member",
              message: `Join the ${lobby.name} lobby to enter this tournament.`,
            });
          }
        }
      }
      if (tournament.status !== "REGISTRATION" && tournament.status !== "ACTIVE") {
        return reply.code(400).send({ ok: false, error: "registration_closed" });
      }

      if (tournament.lobbyId === "destiny2") {
        const acct = await prisma.userGameAccount.findFirst({
          where: { userId: u.id, gameType: "BUNGIE" },
        });
        if (!acct)
          return reply.code(400).send({
            ok: false,
            error: "bungie_not_linked",
            message: "Link your Bungie account in Settings before registering.",
          });
      }

      const userName =
        (await prisma.user.findUnique({ where: { id: u.id }, select: { name: true } }))?.name ||
        "Unknown";

      try {
        // Counted and added in one step, holding the tournament's row, as the
        // draw does: a full one took an extra, and a drawn one a name too many.
        const got = await prisma.$transaction(async (tx) => {
          const held = await tx.tournament.updateMany({
            where: { id, status: { in: ["REGISTRATION", "ACTIVE"] } },
            data: { updatedAt: new Date() },
          });
          if (held.count === 0) return { error: "registration_closed" };
          const mine = await tx.tournamentEntry.findFirst({
            where: { tournamentId: id, userId: u.id },
          });
          if (mine) return { already: true };
          if (await tx.tournamentMatch.count({ where: { tournamentId: id } }))
            return { error: "already_drawn", message: "The matches are already drawn." };
          const n = await tx.tournamentEntry.count({ where: { tournamentId: id } });
          if (n >= tournament.maxEntries) return { error: "tournament_full" };
          return {
            entry: await tx.tournamentEntry.create({
              data: { tournamentId: id, userId: u.id, displayName: userName },
            }),
          };
        });
        if (got.already) return reply.send({ ok: true, error: "already_registered" });
        if (!got.entry) return reply.code(400).send({ ok: false, ...got });
        await takeUpPool(tournament, u.id);
        return reply.send({ ok: true, entry: got.entry });
      } catch (e: any) {
        if (e.code === "P2002") return reply.send({ ok: true, error: "already_registered" });
        throw e;
      }
    },
  );

  app.delete(
    "/tournaments/:id/register",
    {
      schema: { tags: ["tournaments"], params: z.object({ id: z.string().min(1) }) },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const id = String((req as any).params?.id || "");
      const left = await leaveTournament(prisma, id, u.id, { createNotification, awardPaper });
      return left.ok ? reply.send(left) : reply.code(400).send(left);
    },
  );

  app.get("/tournaments/:id/leaderboard", async (req, reply) => {
    const id = String((req as any).params?.id || "");
    const entries = await prisma.tournamentEntry.findMany({
      where: { tournamentId: id },
      orderBy: { score: "desc" },
      take: 100,
    });
    const ranked = entries.map((e, i) => ({ ...e, rank: i + 1 }));
    return reply.send({ ok: true, leaderboard: ranked });
  });

  app.get("/tournaments/:id/race-leaderboard", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    const id = String((req as any).params?.id || "");
    const tournament: any = await prisma.tournament.findUnique({
      where: { id },
      include: { _count: { select: { entries: true } } },
    });
    if (!tournament) return reply.code(404).send({ ok: false, error: "not_found" });

    const poolIds: string[] = Array.isArray(tournament.challengePoolIds)
      ? (tournament.challengePoolIds as string[])
      : [];

    const poolDefs = poolIds.length
      ? await prisma.challengeDefinition.findMany({
          where: { id: { in: poolIds } },
          select: { id: true, title: true, iconUrl: true, category: true, difficulty: true },
        })
      : [];
    const defById: Record<string, any> = {};
    for (const d of poolDefs) defById[d.id] = d;
    const pool = poolIds.map((pid) => defById[pid]).filter(Boolean);

    const entries = await prisma.tournamentEntry.findMany({
      where: { tournamentId: id },
      orderBy: { score: "desc" },
      take: 100,
    });

    const userIds = entries.map((e) => e.userId).filter(Boolean) as string[];
    const lookupIds = u ? Array.from(new Set([...userIds, u.id])) : userIds;
    const completedByUser: Record<string, string[]> = {};
    if (lookupIds.length && poolIds.length) {
      const enrolls = await prisma.challengeEnrollment.findMany({
        where: {
          userId: { in: lookupIds },
          status: "COMPLETED",
          completedAt: { gte: tournament.startsAt },
          instance: { definitionId: { in: poolIds } },
        },
        select: { userId: true, instance: { select: { definitionId: true } } },
      });
      for (const en of enrolls) {
        const uid = en.userId;
        const did = (en as any).instance?.definitionId;
        if (!uid || !did) continue;
        const arr = completedByUser[uid] || (completedByUser[uid] = []);
        if (!arr.includes(did)) arr.push(did);
      }
    }

    const leaderboard = entries.map((e, i) => {
      const done = completedByUser[e.userId as string] || [];
      return {
        rank: i + 1,
        entryId: e.id,
        userId: e.userId,
        displayName: e.displayName || "Unknown",
        score: e.score,
        completions: done.length,
        completedDefinitionIds: done,
      };
    });

    let me: any = null;
    if (u) {
      const myEntry =
        entries.find((e) => e.userId === u.id) ||
        (await prisma.tournamentEntry.findFirst({ where: { tournamentId: id, userId: u.id } }));
      const myDone = completedByUser[u.id] || [];
      const statusOk = tournament.status === "REGISTRATION" || tournament.status === "ACTIVE";
      const full = tournament._count.entries >= tournament.maxEntries;
      me = {
        userId: u.id,
        isRegistered: !!myEntry,
        entryId: myEntry?.id || null,
        score: myEntry?.score ?? null,
        completions: myDone.length,
        completedDefinitionIds: myDone,
        canRegister: statusOk && !full,
      };
    }

    return reply.send({
      ok: true,
      tournament: {
        id: tournament.id,
        lobbyId: tournament.lobbyId,
        status: tournament.status,
        pointsPerCompletion: tournament.pointsPerCompletion,
        pointsToWin: tournament.pointsToWin ?? null,
        raceWinCondition: tournament.raceWinCondition ?? null,
        maxEntries: tournament.maxEntries,
        entryCount: tournament._count.entries,
      },
      pool,
      me,
      leaderboard,
    });
  });

  app.post(
    "/tournaments/:id/activate",
    {
      schema: { tags: ["tournaments"], params: z.object({ id: z.string().min(1) }) },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      if (!(await isStaffUser(u.id))) {
        return reply.code(403).send({ ok: false, error: "forbidden" });
      }
      const id = String((req as any).params?.id || "");
      const tournament = await prisma.tournament.update({
        where: { id },
        data: { status: "ACTIVE" },
      });
      return reply.send({ ok: true, tournament });
    },
  );

  app.post(
    "/tournaments/:id/rewards",
    {
      schema: { tags: ["tournaments"], params: z.object({ id: z.string().min(1) }) },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      if (!(await isStaffUser(u.id)))
        return reply.code(403).send({ ok: false, error: "forbidden" });
      const id = String((req as any).params?.id || "");
      const body = req.body as any;
      const incoming = Array.isArray(body?.rewards) ? body.rewards : [];
      const sanitized: any[] = [];
      for (const r of incoming) {
        if (!r || typeof r !== "object") continue;
        if (r.kind === "FLAIR" && typeof r.itemId === "string" && r.itemId) {
          const exists = await prisma.storeItem.findUnique({ where: { id: r.itemId } });
          if (!exists) continue;
          sanitized.push({ kind: "FLAIR", itemId: r.itemId, rank: Number(r.rank) || 1 });
        }
      }
      const tournament = await prisma.tournament.update({
        where: { id },
        data: { rewards: sanitized as any },
      });
      return reply.send({ ok: true, tournament });
    },
  );

  app.post(
    "/tournaments/:id/complete",
    {
      schema: { tags: ["tournaments"], params: z.object({ id: z.string().min(1) }) },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      if (!(await isStaffUser(u.id)))
        return reply.code(403).send({ ok: false, error: "forbidden" });
      const id = String((req as any).params?.id || "");

      // The same finish as one that runs out of time (lib/tournamentComplete.ts):
      // this door had a copy of its own that ranked a race by match wins.
      const done = await completeTournament(prisma, id, { awardPaper, createNotification });
      if (!done.ok)
        return reply
          .code(done.error === "not_found" ? 404 : 400)
          .send({ ok: false, error: done.error });
      return reply.send({ ok: true, tournament: done.tournament, payouts: done.payouts });
    },
  );

  app.get("/tournaments/archive", async (req, reply) => {
    const q = (req as any).query || {};
    const lobbyId = q.lobbyId ? String(q.lobbyId) : null;
    const limit = Math.max(1, Math.min(50, Number.parseInt(q.limit) || 20));

    const where: any = { status: "COMPLETED" };
    if (lobbyId) where.lobbyId = lobbyId;

    const tournaments = await prisma.tournament.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      take: limit,
      select: {
        id: true,
        title: true,
        description: true,
        format: true,
        lobbyId: true,
        startsAt: true,
        endsAt: true,
        updatedAt: true,
        _count: { select: { entries: true } },
      },
    });

    const archive = await Promise.all(
      tournaments.map(async (t: any) => {
        const top = await prisma.tournamentEntry.findMany({
          where: { tournamentId: t.id, rank: { lte: 3 } },
          orderBy: { rank: "asc" },
          select: { id: true, displayName: true, userId: true, rank: true, score: true },
        });
        return { ...t, top };
      }),
    );

    return reply.send({ ok: true, archive });
  });

  app.post(
    "/tournaments/:id/bracket/start",
    {
      schema: { tags: ["tournaments"], params: z.object({ id: z.string().min(1) }) },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const id = String((req as any).params?.id || "");
      const body: any = (req as any).body || {};

      const tourney = await prisma.tournament.findUnique({ where: { id } });
      if (!tourney) return reply.code(404).send({ ok: false, error: "not_found" });
      if (await refusedHere(reply, tourney.lobbyId, u.id)) return reply;
      if (!(await runsTournament(u.id, tourney)))
        return reply.code(403).send({ ok: false, error: "forbidden" });
      if (!["BRACKET", "ROUND_ROBIN"].includes(tourney.format))
        return reply.code(400).send({
          ok: false,
          error: "wrong_format",
          message: "Only a bracket or a league starts with a draw.",
        });
      if (tourney.status === "COMPLETED" || tourney.status === "CANCELED") {
        return reply.code(400).send({ ok: false, error: "tournament_closed" });
      }

      const seedingMode = String(body.seeding || "random");
      const notoriety = new Map<string, number>();
      // One draw: it and a late entry both hold the tournament's row, so nobody
      // signs up after the names are drawn, and a second press draws nothing.
      const drawn = await prisma.$transaction(
        async (tx) => {
          const held = await tx.tournament.updateMany({
            where: { id, status: { in: ["REGISTRATION", "ACTIVE"] } },
            data: { status: "ACTIVE" },
          });
          if (held.count === 0) return { error: "tournament_closed" };
          if (await tx.tournamentMatch.count({ where: { tournamentId: id } }))
            return { error: "bracket_exists", message: "Draw already generated." };
          const entries = await tx.tournamentEntry.findMany({ where: { tournamentId: id } });
          if (entries.length < Math.max(2, tourney.minEntries || 2)) {
            await tx.tournament.update({ where: { id }, data: { status: tourney.status } });
            return {
              error: "not_enough_entries",
              message: `It needs at least ${Math.max(2, tourney.minEntries || 2)} entries to start.`,
              count: entries.length,
              min: tourney.minEntries,
            };
          }
          let order = entries.map((e) => e.id);
          for (let i = order.length - 1; i > 0; i--) {
            const j = randomInt(i + 1);
            [order[i], order[j]] = [order[j], order[i]];
          }
          if (seedingMode === "rank") {
            const users = await tx.user.findMany({
              where: { id: { in: entries.map((e) => e.userId).filter((x): x is string => !!x) } },
              select: { id: true, notoriety: true },
            });
            for (const e of entries)
              notoriety.set(e.id, users.find((x) => x.id === e.userId)?.notoriety || 0);
            order.sort((a, b) => (notoriety.get(b) || 0) - (notoriety.get(a) || 0));
          } else if (seedingMode === "manual" && Array.isArray(body.entryOrder)) {
            const said = body.entryOrder.map(String);
            const at = (x: string) => (said.includes(x) ? said.indexOf(x) : said.length);
            order.sort((a, b) => at(a) - at(b));
          }
          const matches = tourney.format === "BRACKET" ? drawSingle(order) : drawRoundRobin(order);
          await tx.tournamentMatch.createMany({
            data: matches.map((m) => ({ ...m, tournamentId: id })),
          });
          return { matches };
        },
        { timeout: 20_000 },
      );
      if (!drawn.matches) return reply.code(400).send({ ok: false, ...drawn });
      for (const m of drawn.matches)
        if (m.status === "READY") await notifyMatchReady(prisma, m.id, { createNotification });
      return reply.send({
        ok: true,
        format: tourney.format,
        totalMatches: drawn.matches.length,
      });
    },
  );

  app.get("/tournaments/:id/standings", async (req, reply) => {
    const id = String((req as any).params?.id || "");
    const tourney = await prisma.tournament.findUnique({ where: { id } });
    if (!tourney) return reply.code(404).send({ ok: false, error: "not_found" });
    const entries = await prisma.tournamentEntry.findMany({ where: { tournamentId: id } });
    const matches = await prisma.tournamentMatch.findMany({
      where: { tournamentId: id, status: "CONFIRMED" },
    });
    const stats: Record<
      string,
      { wins: number; losses: number; pointsFor: number; pointsAgainst: number; alive: boolean }
    > = {};
    for (const e of entries)
      stats[e.id] = { wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0, alive: true };
    for (const m of matches) {
      if (!m.winnerEntryId) continue;
      const loserId = m.winnerEntryId === m.entryAId ? m.entryBId : m.entryAId;
      if (stats[m.winnerEntryId]) stats[m.winnerEntryId].wins++;
      if (loserId && stats[loserId]) {
        stats[loserId].losses++;
        if (tourney.format === "BRACKET") stats[loserId].alive = false;
      }
      if (m.scoreA != null && m.scoreB != null) {
        if (stats[m.entryAId!]) {
          stats[m.entryAId!].pointsFor += m.scoreA;
          stats[m.entryAId!].pointsAgainst += m.scoreB;
        }
        if (stats[m.entryBId!]) {
          stats[m.entryBId!].pointsFor += m.scoreB;
          stats[m.entryBId!].pointsAgainst += m.scoreA;
        }
      }
    }
    const ranked = entries
      .map((e: any) => ({
        ...e,
        wins: stats[e.id].wins,
        losses: stats[e.id].losses,
        pointsFor: stats[e.id].pointsFor,
        pointsAgainst: stats[e.id].pointsAgainst,
        diff: stats[e.id].pointsFor - stats[e.id].pointsAgainst,
        alive: stats[e.id].alive,
      }))
      .sort((a: any, b: any) => {
        if (b.wins !== a.wins) return b.wins - a.wins;
        if (b.diff !== a.diff) return b.diff - a.diff;
        return a.losses - b.losses;
      });
    ranked.forEach((e: any, i: number) => {
      e.rank = i + 1;
    });
    return reply.send({ ok: true, format: tourney.format, standings: ranked });
  });

  app.get("/tournaments/:id/matches", async (req, reply) => {
    const id = String((req as any).params?.id || "");
    const matches = await prisma.tournamentMatch.findMany({
      where: { tournamentId: id },
      orderBy: [{ round: "asc" }, { bracketPosition: "asc" }],
    });
    const entryIds = new Set<string>();
    for (const m of matches) {
      if (m.entryAId) entryIds.add(m.entryAId);
      if (m.entryBId) entryIds.add(m.entryBId);
      if (m.winnerEntryId) entryIds.add(m.winnerEntryId);
    }
    const entries = entryIds.size
      ? await prisma.tournamentEntry.findMany({ where: { id: { in: [...entryIds] } } })
      : [];
    const byId = new Map(entries.map((e: any) => [e.id, e]));
    const enriched = matches.map((m: any) => ({
      ...m,
      entryA: m.entryAId ? byId.get(m.entryAId) : null,
      entryB: m.entryBId ? byId.get(m.entryBId) : null,
    }));
    return reply.send({ ok: true, matches: enriched });
  });

  /**
   * A match belongs to the two entries playing it, and to staff. Reporting a
   * result, disputing one and marking a match live all ask this (hardening
   * pass, 2026-11-13).
   */
  async function mayActOnMatch(
    userId: string,
    m: { tournamentId: string; entryAId: string | null; entryBId: string | null },
  ): Promise<boolean> {
    if (await judgesMatch(userId, m)) return true;
    const ids = [m.entryAId, m.entryBId].filter((x): x is string => Boolean(x));
    if (!ids.length) return false;
    const mine = await prisma.tournamentEntry.findFirst({
      where: { id: { in: ids }, userId },
      select: { id: true },
    });
    return !!mine;
  }

  app.post(
    "/tournaments/:id/matches/:matchId/report",
    {
      schema: {
        tags: ["tournaments"],
        params: z.object({ id: z.string().min(1), matchId: z.string().min(1) }),
      },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const matchId = String((req as any).params?.matchId || "");
      const body: any = (req as any).body || {};

      const m = await prisma.tournamentMatch.findUnique({ where: { id: matchId } });
      if (!m) return reply.code(404).send({ ok: false, error: "not_found" });
      if (m.status === "CONFIRMED" || m.status === "CANCELED") {
        return reply.code(400).send({ ok: false, error: "match_closed" });
      }
      if (!m.entryAId || !m.entryBId)
        return reply.code(400).send({ ok: false, error: "not_ready" });
      const participantIds = await prisma.tournamentEntry.findMany({
        where: { id: { in: [m.entryAId, m.entryBId].filter((x): x is string => Boolean(x)) } },
        select: { userId: true },
      });
      const staffOk = await judgesMatch(u.id, m);
      const allowed = staffOk || participantIds.some((p: any) => p.userId === u.id);
      if (!allowed) return reply.code(403).send({ ok: false, error: "forbidden" });

      const winnerEntryId = String(body.winnerEntryId || "");
      if (![m.entryAId, m.entryBId].includes(winnerEntryId)) {
        return reply.code(400).send({ ok: false, error: "bad_winner" });
      }
      const scoreA =
        body.scoreA != null ? Math.max(0, Math.min(99, Number.parseInt(body.scoreA))) : null;
      const scoreB =
        body.scoreB != null ? Math.max(0, Math.min(99, Number.parseInt(body.scoreB))) : null;

      await prisma.tournamentMatch.update({
        where: { id: matchId },
        data: {
          winnerEntryId,
          scoreA,
          scoreB,
          status: "REPORTED",
          reportedById: u.id,
          reportedAt: new Date(),
        },
      });

      if (staffOk) {
        await prisma.tournamentMatch.update({
          where: { id: matchId },
          data: { status: "CONFIRMED", confirmedAt: new Date() },
        });
        await advanceWinner(prisma, matchId, { createNotification, awardPaper });
      }

      return reply.send({ ok: true, autoConfirmed: staffOk });
    },
  );

  app.post(
    "/tournaments/:id/matches/:matchId/confirm",
    {
      schema: {
        tags: ["tournaments"],
        params: z.object({ id: z.string().min(1), matchId: z.string().min(1) }),
      },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const matchId = String((req as any).params?.matchId || "");
      const m = await prisma.tournamentMatch.findUnique({ where: { id: matchId } });
      if (!m) return reply.code(404).send({ ok: false, error: "not_found" });
      if (m.status !== "REPORTED")
        return reply.code(400).send({ ok: false, error: "not_reported" });

      if (!(await judgesMatch(u.id, m))) {
        if (u.id === m.reportedById)
          return reply
            .code(403)
            .send({ ok: false, error: "self_confirm", message: "Opponent must confirm." });
        const participantIds = await prisma.tournamentEntry.findMany({
          where: { id: { in: [m.entryAId, m.entryBId].filter((x): x is string => Boolean(x)) } },
          select: { userId: true },
        });
        const isParticipant = participantIds.some((p: any) => p.userId === u.id);
        if (!isParticipant) return reply.code(403).send({ ok: false, error: "forbidden" });
      }

      const once = await prisma.tournamentMatch.updateMany({
        where: { id: matchId, status: "REPORTED" },
        data: { status: "CONFIRMED", confirmedAt: new Date() },
      });
      if (once.count > 0) await advanceWinner(prisma, matchId, { createNotification, awardPaper });
      return reply.send({ ok: true });
    },
  );

  app.post(
    "/tournaments/:id/matches/:matchId/dispute",
    {
      schema: {
        tags: ["tournaments"],
        params: z.object({ id: z.string().min(1), matchId: z.string().min(1) }),
      },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const matchId = String((req as any).params?.matchId || "");
      const m = await prisma.tournamentMatch.findUnique({ where: { id: matchId } });
      if (!m) return reply.code(404).send({ ok: false, error: "not_found" });
      if (!(await mayActOnMatch(u.id, m)))
        return reply.code(403).send({ ok: false, error: "forbidden" });
      if (m.status !== "REPORTED")
        return reply.code(400).send({ ok: false, error: "not_reported" });
      await prisma.tournamentMatch.update({
        where: { id: matchId },
        data: { status: "DISPUTED" },
      });
      return reply.send({ ok: true });
    },
  );

  app.post(
    "/tournaments/:id/matches/:matchId/live",
    {
      schema: {
        tags: ["tournaments"],
        params: z.object({ id: z.string().min(1), matchId: z.string().min(1) }),
      },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const matchId = String((req as any).params?.matchId || "");
      const m = await prisma.tournamentMatch.findUnique({ where: { id: matchId } });
      if (!m) return reply.code(404).send({ ok: false, error: "not_found" });
      if (!(await mayActOnMatch(u.id, m)))
        return reply.code(403).send({ ok: false, error: "forbidden" });
      if (m.status !== "READY" && m.status !== "LIVE")
        return reply.code(400).send({ ok: false, error: "not_ready" });
      await prisma.tournamentMatch.update({
        where: { id: matchId },
        data: { status: "LIVE", liveAt: new Date() },
      });
      return reply.send({ ok: true });
    },
  );

  app.patch(
    "/tournaments/:id/matches/:matchId",
    {
      schema: {
        tags: ["tournaments"],
        params: z.object({ id: z.string().min(1), matchId: z.string().min(1) }),
      },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const matchId = String((req as any).params?.matchId || "");
      const m = await prisma.tournamentMatch.findUnique({ where: { id: matchId } });
      if (!m) return reply.code(404).send({ ok: false, error: "not_found" });
      if (!(await judgesMatch(u.id, m)))
        return reply.code(403).send({ ok: false, error: "forbidden" });
      const body: any = (req as any).body || {};
      const data: any = {};
      if (body.scheduledAt !== undefined)
        data.scheduledAt = body.scheduledAt ? new Date(body.scheduledAt) : null;
      if (body.twitchLogin !== undefined)
        data.twitchLogin = body.twitchLogin ? String(body.twitchLogin).slice(0, 30) : null;
      if (body.notes !== undefined)
        data.notes = body.notes ? String(body.notes).slice(0, 500) : null;
      if (Object.keys(data).length === 0)
        return reply.code(400).send({ ok: false, error: "no_fields" });
      const updated = await prisma.tournamentMatch.update({
        where: { id: matchId },
        data,
      });
      return reply.send({ ok: true, match: updated });
    },
  );

  app.post(
    "/tournaments/:id/matches/:matchId/admin-set",
    {
      schema: {
        tags: ["tournaments"],
        params: z.object({ id: z.string().min(1), matchId: z.string().min(1) }),
      },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const matchId = String((req as any).params?.matchId || "");
      const body: any = (req as any).body || {};
      const m = await prisma.tournamentMatch.findUnique({ where: { id: matchId } });
      if (!m) return reply.code(404).send({ ok: false, error: "not_found" });
      if (!(await judgesMatch(u.id, m)))
        return reply.code(403).send({ ok: false, error: "forbidden" });
      const winnerEntryId = String(body.winnerEntryId || "");
      if (![m.entryAId, m.entryBId].includes(winnerEntryId)) {
        return reply.code(400).send({ ok: false, error: "bad_winner" });
      }
      // The next match takes the right player instead, unless it's been played.
      if (m.nextMatchId && m.winnerEntryId && m.winnerEntryId !== winnerEntryId) {
        const next = await prisma.tournamentMatch.findUnique({ where: { id: m.nextMatchId } });
        if (next && next.status !== "PENDING" && next.status !== "READY")
          return reply.code(400).send({
            ok: false,
            error: "next_match_played",
            message: "The next match has already been played, so this one stands.",
          });
      }
      const scoreA =
        body.scoreA != null ? Math.max(0, Math.min(99, Number.parseInt(body.scoreA))) : null;
      const scoreB =
        body.scoreB != null ? Math.max(0, Math.min(99, Number.parseInt(body.scoreB))) : null;
      await prisma.tournamentMatch.update({
        where: { id: matchId },
        data: {
          winnerEntryId,
          scoreA,
          scoreB,
          status: "CONFIRMED",
          reportedById: u.id,
          reportedAt: new Date(),
          confirmedAt: new Date(),
        },
      });
      await advanceWinner(prisma, matchId, { createNotification, awardPaper, replace: true });
      return reply.send({ ok: true });
    },
  );

  tournamentRunRoutes(app, { authFromHeader, createNotification });
}
