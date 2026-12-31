import { afterAll, describe, expect, it } from "vitest";
import tournamentsRoutes from "../../src/routes/tournaments";
import challengesRoutes from "../../src/routes/challenges";
import { completeTournament } from "../../src/lib/tournamentComplete";
import { creditChallengeRace } from "../../src/lib/challengeRace";
import { leaveLobbyTournaments } from "../../src/lib/tournamentBracket";
import { startTournamentAutoDetect } from "../../src/tournamentAutoDetect";
import { buildTestApp, testAuthFromHeader, testToken } from "../helpers/buildTestApp";
import { prisma } from "../../src/lib/prisma";

// A tournament from being made to being won, by a member with no staff in the
// room (hardening 2026-12-22).

const stamp = `${Date.now()}${Math.floor(performance.now())}`;
let n = 0;
const users: string[] = [];
const lobbies: string[] = [];
const defs: string[] = [];
const tours: string[] = [];
async function person(over: any = {}) {
  const u = await prisma.user.create({
    data: { name: `p${++n}`, usernameKey: `itest_trun_${n}_${stamp}`, ...over },
  });
  users.push(u.id);
  return u.id;
}
async function lobbyWith(...members: string[]) {
  const id = `itest-trun-${++n}-${stamp}`;
  await prisma.lobby.create({ data: { id, name: id } });
  lobbies.push(id);
  for (const userId of members) await prisma.lobbyMember.create({ data: { lobbyId: id, userId } });
  return id;
}
const app = () =>
  buildTestApp(async (a: any) => {
    const opts: any = new Proxy(
      { authFromHeader: testAuthFromHeader },
      { get: (t: any, p: string) => (p in t ? t[p] : async () => null) },
    );
    await tournamentsRoutes(a, opts);
    await a.register(async (b: any) => challengesRoutes(b, opts));
  });
const call = (a: any, who: string, method: string, url: string, payload?: any) =>
  a.inject({ method, url, headers: { authorization: `Bearer ${testToken(who)}` }, payload });
const soon = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();
async function make(a: any, who: string, lobbyId: string, over: any = {}) {
  const r = await call(a, who, "POST", "/tournaments", {
    title: `T${++n} ${stamp}`,
    lobbyId,
    format: "BRACKET",
    startsAt: soon(1),
    endsAt: soon(48),
    ...over,
  });
  if (r.json().tournament) tours.push(r.json().tournament.id);
  return r;
}
const status = async (id: string) =>
  (await prisma.tournament.findUnique({ where: { id }, select: { status: true } }))?.status;

afterAll(async () => {
  await prisma.tournamentMatch.deleteMany({ where: { tournamentId: { in: tours } } });
  await prisma.tournament.deleteMany({ where: { id: { in: tours } } });
  await prisma.challengeEnrollment.deleteMany({ where: { userId: { in: users } } });
  await prisma.challengeInstance.deleteMany({ where: { definitionId: { in: defs } } });
  await prisma.challengeDefinition.deleteMany({ where: { id: { in: defs } } });
  await prisma.bungieActivityLog.deleteMany({ where: { userId: { in: users } } });
  await prisma.notorietyEvent.deleteMany({ where: { userId: { in: users } } });
  await prisma.userBadge.deleteMany({ where: { userId: { in: users } } });
  await prisma.challengeBadge.deleteMany({ where: { name: { contains: stamp } } });
  await prisma.lobby.deleteMany({ where: { id: { in: lobbies } } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
  await prisma.$disconnect();
});

describe("a member's bracket", () => {
  it("is entered, drawn, played and finished without staff", async () => {
    const a = await app();
    const people = [await person(), await person(), await person()];
    const [maker, two, three] = people;
    const lobby = await lobbyWith(...people);
    const id = (await make(a, maker, lobby)).json().tournament.id;
    const late = await person();
    await prisma.lobbyMember.create({ data: { lobbyId: lobby, userId: late } });
    for (const p of people)
      expect((await call(a, p, "POST", `/tournaments/${id}/register`)).json().ok).toBe(true);
    expect((await call(a, two, "POST", `/tournaments/${id}/bracket/start`)).statusCode).toBe(403);
    const both = await Promise.all([
      call(a, maker, "POST", `/tournaments/${id}/bracket/start`),
      call(a, maker, "POST", `/tournaments/${id}/bracket/start`),
    ]);
    expect(both.map((r) => r.statusCode).sort()).toEqual([200, 400]);
    const extra = await call(a, late, "POST", `/tournaments/${id}/register`);
    expect(extra.json().error).toBe("already_drawn");

    const names = await prisma.tournamentEntry.findMany({ where: { tournamentId: id } });
    const who = (entryId: string | null) => names.find((e) => e.id === entryId)!.userId!;
    for (let i = 0; i < 2; i++) {
      const m = await prisma.tournamentMatch.findFirst({
        where: { tournamentId: id, status: "READY" },
      });
      const [x, y] = [who(m!.entryAId), who(m!.entryBId)];
      // The player who isn't the maker reports, so the other has to agree.
      const [says, agrees] = x === maker ? [y, x] : [x, y];
      const url = `/tournaments/${id}/matches/${m!.id}`;
      const rep = await call(a, says, "POST", `${url}/report`, { winnerEntryId: m!.entryAId });
      expect(rep.json()).toMatchObject({ ok: true, autoConfirmed: false });
      expect((await call(a, agrees, "POST", `${url}/confirm`)).json().ok).toBe(true);
    }
    expect(await status(id)).toBe("COMPLETED");
    expect(await prisma.tournamentEntry.count({ where: { tournamentId: id, rank: 1 } })).toBe(1);
    // Three people in an afternoon: a result, and nothing minted.
    expect(await prisma.notorietyEvent.count({ where: { userId: { in: people } } })).toBe(0);
    expect((await call(a, three, "DELETE", `/tournaments/${id}/register`)).statusCode).toBe(400);
    await a.close();
  });

  it("someone leaving, or banned, gives their matches away", async () => {
    const a = await app();
    const people = [await person(), await person(), await person(), await person()];
    const lobby = await lobbyWith(...people);
    const id = (await make(a, people[0], lobby, { format: "ROUND_ROBIN" })).json().tournament.id;
    for (const p of people) await call(a, p, "POST", `/tournaments/${id}/register`);
    await call(a, people[0], "POST", `/tournaments/${id}/bracket/start`);
    expect((await call(a, people[1], "DELETE", `/tournaments/${id}/register`)).json().ok).toBe(
      true,
    );
    await leaveLobbyTournaments(prisma, lobby, people[2]);
    const open = await prisma.tournamentMatch.count({
      where: { tournamentId: id, status: "READY" },
    });
    expect(open).toBe(1); // the two still here
    expect(await prisma.tournamentEntry.count({ where: { tournamentId: id } })).toBe(4);
    await leaveLobbyTournaments(prisma, lobby, people[3]);
    expect(await status(id)).toBe("COMPLETED");
    const first = await prisma.tournamentEntry.findFirst({ where: { tournamentId: id, rank: 1 } });
    expect(first?.userId).toBe(people[0]);
    await a.close();
  });

  it("whoever runs it can put a result right, but not in their own match", async () => {
    const a = await app();
    const owner = await person();
    const people = [await person(), await person(), await person(), await person()];
    const lobby = await lobbyWith(...people);
    await prisma.lobby.update({ where: { id: lobby }, data: { ownerId: owner } });
    const id = (await make(a, people[0], lobby)).json().tournament.id;
    for (const p of people) await call(a, p, "POST", `/tournaments/${id}/register`);
    await call(a, owner, "POST", `/tournaments/${id}/bracket/start`);
    const maker = await prisma.tournamentEntry.findFirst({
      where: { tournamentId: id, userId: people[0] },
    });
    const all = await prisma.tournamentMatch.findMany({
      where: { tournamentId: id, round: 1 },
      orderBy: { bracketPosition: "asc" },
    });
    const mine = all.find((m) => m.entryAId === maker!.id || m.entryBId === maker!.id)!;
    const set = (who: string, m: any, winnerEntryId: string) =>
      call(a, who, "POST", `/tournaments/${id}/matches/${m.id}/admin-set`, { winnerEntryId });
    expect((await set(people[0], mine, maker!.id)).statusCode).toBe(403);
    const m = all[0];
    expect((await set(owner, m, m.entryAId!)).statusCode).toBe(200);
    expect((await set(owner, m, m.entryBId!)).statusCode).toBe(200);
    const final = await prisma.tournamentMatch.findFirst({ where: { tournamentId: id, round: 2 } });
    expect(final!.entryAId).toBe(m.entryBId);
    await a.close();
  });
});

describe("running one", () => {
  it("can be edited, started early, called off, and leaves room for another", async () => {
    const a = await app();
    const [maker, other] = [await person(), await person()];
    const lobby = await lobbyWith(maker, other);
    expect((await make(a, maker, lobby, { format: "BRACKET_DOUBLE" })).statusCode).toBe(400);
    const id = (await make(a, maker, lobby, { format: "LEADERBOARD" })).json().tournament.id;
    expect((await make(a, maker, lobby)).json().error).toBe("active_limit");
    const url = `/tournaments/${id}`;
    expect((await call(a, other, "PATCH", url, { title: "Mine now" })).statusCode).toBe(403);
    const saved = await call(a, maker, "PATCH", url, { title: "New name", endsAt: soon(72) });
    expect(saved.json().tournament.title).toBe("New name");
    expect((await call(a, maker, "PATCH", url, { endsAt: soon(-1) })).statusCode).toBe(400);
    expect((await call(a, maker, "POST", `${url}/start`)).json().ok).toBe(true);
    expect(await status(id)).toBe("ACTIVE");
    await call(a, other, "POST", `${url}/register`);
    const strip = await a.inject({ url: `/tournaments/featured?lobbyId=${lobby}` });
    expect(strip.json().items).toMatchObject([
      { kind: "active", tournament: { id, entryCount: 1 } },
    ]);
    expect((await call(a, maker, "DELETE", url)).json().mode).toBe("canceled");
    const next = (await make(a, maker, lobby)).json().tournament.id;
    expect((await call(a, maker, "DELETE", `/tournaments/${next}`)).json().mode).toBe("deleted");
    await a.close();
  });

  it("a race takes up its challenges, chess needs a chess name, and it finishes", async () => {
    const a = await app();
    const maker = await person({ lichessUsername: "someone" });
    const noChess = await person();
    const lobby = await lobbyWith(maker, noChess);
    const def = await prisma.challengeDefinition.create({
      data: {
        title: "Blitz",
        createdById: maker,
        lobbyId: lobby,
        objectives: [{ id: "w", type: "chess_wins", target: 5 }],
      },
    });
    defs.push(def.id);
    const inst = await prisma.challengeInstance.create({
      data: { definitionId: def.id, status: "ACTIVE", startsAt: new Date() },
    });
    const enroll = `/challenges/${inst.id}/enroll`;
    expect((await call(a, noChess, "POST", enroll)).json().error).toBe("chess_not_linked");

    const id = (
      await make(a, maker, lobby, {
        format: "CHALLENGE_RACE",
        challengePoolIds: [def.id],
        raceWinCondition: "ALL_COMPLETED",
      })
    ).json().tournament.id;
    await call(a, maker, "POST", `/tournaments/${id}/register`);
    const pool = async () =>
      (await call(a, maker, "GET", `/tournaments/${id}/pool-status`)).json().pool;
    expect(await pool()).toMatchObject([{ defId: def.id, instanceId: inst.id, enrolled: true }]);

    // Leaving a challenge and taking it up again works.
    await call(a, maker, "DELETE", enroll);
    expect((await pool())[0].enrolled).toBe(false);
    expect((await call(a, maker, "POST", enroll)).json().error).toBeUndefined();
    expect((await call(a, maker, "POST", enroll)).json().error).toBe("already_enrolled");
    const listed = await call(a, maker, "GET", `/challenges?lobbyId=${lobby}`);
    expect(listed.json().challenges[0].enrollment.status).toBe("ACTIVE");

    await call(a, maker, "POST", `/tournaments/${id}/start`);
    await prisma.challengeEnrollment.updateMany({
      where: { userId: maker },
      data: { status: "COMPLETED", completedAt: new Date() },
    });
    await creditChallengeRace(prisma, maker, def.id, lobby);
    expect(await status(id)).toBe("COMPLETED");
    await a.close();
  });

  it("nobody who never scored is champion, and small ones pay nothing", async () => {
    const maker = await person();
    const make4 = async (scores: number[], startedHoursAgo: number, by = maker) => {
      const t = await prisma.tournament.create({
        data: {
          title: `Pay ${++n} ${stamp}`,
          createdById: by,
          format: "LEADERBOARD",
          status: "ACTIVE",
          scoringRule: { type: "challenge_completions" },
          registrationOpensAt: new Date(),
          startsAt: new Date(Date.now() - startedHoursAgo * 3600_000),
          endsAt: new Date(),
        },
      });
      tours.push(t.id);
      const who: string[] = [];
      for (const score of scores) {
        const userId = await person();
        who.push(userId);
        await prisma.tournamentEntry.create({ data: { tournamentId: t.id, userId, score } });
      }
      return { id: t.id, who };
    };
    const empty = await make4([0, 0], 48);
    expect((await completeTournament(prisma, empty.id)).payouts).toEqual([]);
    const quick = await make4([4, 3, 2, 1], 1);
    expect((await completeTournament(prisma, quick.id)).payouts![0].notoriety).toBe(0);
    const real = await make4([4, 3, 2, 1], 30);
    expect((await completeTournament(prisma, real.id)).payouts![0].notoriety).toBeGreaterThan(0);
    const again = await make4([1, 1, 1], 30);
    await prisma.tournamentEntry.create({
      data: { tournamentId: again.id, userId: real.who[0], score: 9 },
    });
    expect((await completeTournament(prisma, again.id)).payouts![0].notoriety).toBe(0);
    // One finished twice at once pays once.
    const twice = await make4([4, 3, 2, 1], 30);
    const both = await Promise.all([1, 2].map(() => completeTournament(prisma, twice.id)));
    expect(both.filter((r) => r.ok)).toHaveLength(1);
  });

  it("a flair prize goes to the place it was set for", async () => {
    const maker = await person();
    const [first, second] = [await person(), await person()];
    const item = await prisma.storeItem.create({
      data: { name: `Prize ${stamp}`, category: "BADGE", price: 0 } as any,
    });
    const t = await prisma.tournament.create({
      data: {
        title: `Flair ${stamp}`,
        createdById: maker,
        format: "LEADERBOARD",
        status: "ACTIVE",
        scoringRule: {},
        registrationOpensAt: new Date(),
        startsAt: new Date(),
        endsAt: new Date(),
        rewards: [{ kind: "FLAIR", itemId: item.id, rank: 2 }],
        entries: {
          create: [
            { userId: first, score: 9 },
            { userId: second, score: 5 },
          ],
        },
      },
    });
    tours.push(t.id);
    await completeTournament(prisma, t.id);
    const got = await prisma.userItem.findMany({ where: { itemId: item.id } });
    expect(got.map((g) => g.userId)).toEqual([second]);
    await prisma.userItem.deleteMany({ where: { itemId: item.id } });
    await prisma.storeItem.delete({ where: { id: item.id } });
  });
});

describe("a match settled from the game's own record", () => {
  it("only by a game between two sides, after the draw, and once", async () => {
    const [a, b, maker] = [await person(), await person(), await person()];
    const t = await prisma.tournament.create({
      data: {
        title: `Auto ${stamp}`,
        createdById: maker,
        format: "ROUND_ROBIN",
        status: "ACTIVE",
        scoringRule: {},
        registrationOpensAt: new Date(),
        startsAt: new Date(),
        endsAt: new Date(Date.now() + 86400_000),
        entries: { create: [{ userId: a }, { userId: b }] },
      },
      include: { entries: true },
    });
    tours.push(t.id);
    const of = (u: string) => t.entries.find((e) => e.userId === u)!.id;
    const drawn = new Date(Date.now() - 3600_000);
    const match = (pos: number) =>
      prisma.tournamentMatch.create({
        data: {
          tournamentId: t.id,
          round: 1,
          bracketPosition: pos,
          entryAId: of(a),
          entryBId: of(b),
          status: "READY",
          createdAt: drawn,
        },
      });
    const [m1, m2] = [await match(0), await match(1)];
    const game = async (gid: string, minutesAgo: number, standing: [number, number]) => {
      for (const [i, userId] of [a, b].entries())
        await prisma.bungieActivityLog.create({
          data: {
            userId,
            membershipId: "m",
            activityInstanceId: `${gid}${stamp}`,
            activityHash: "1",
            mode: 5,
            period: new Date(Date.now() - minutesAgo * 60_000),
            kills: i ? 9 : 12,
            standing: standing[i],
          },
        });
    };
    const { detectMatch } = startTournamentAutoDetect(prisma, {});
    const look = async (m: any) =>
      detectMatch({
        ...(await prisma.tournamentMatch.findUnique({ where: { id: m.id } })),
        entryA: { userId: a },
        entryB: { userId: b },
      });
    await game("raid", 10, [0, 0]); // on the same side
    await game("before", 120, [0, 1]); // before the draw
    expect(await look(m1)).toBe(false);
    await game("real", 5, [1, 0]);
    expect(await look(m1)).toBe(true);
    expect(await look(m2)).toBe(false); // that game is spent
    const done = await prisma.tournamentMatch.findUnique({ where: { id: m1.id } });
    expect(done).toMatchObject({ status: "CONFIRMED", winnerEntryId: of(b) });
  });
});
