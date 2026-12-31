import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import crewsRoutes from "../../src/routes/crews";
import profileRoutes from "../../src/routes/profile";
import rapSheetRoutes from "../../src/routes/rapSheet";
import searchRoutes from "../../src/routes/search";
import { OFFICE_SOURCE } from "../../src/lib/officeMember";
import { prisma } from "../../src/lib/prisma";
import { buildTestApp, testAuthFromHeader, testToken } from "../helpers/buildTestApp";

// A crew on Reply All is a firm's Team, in the same table as Weered's crews.
// Each site names its own (lib/teamSite.ts, 2026-12-29).
const stamp = Date.now().toString(36);
const WEERED = "api.weered.ca";
const REPLYALL = "replyall.group";
const COMMONS = `itest-commons-${stamp}`;
const rosters = join(tmpdir(), `itest-rosters-${stamp}.json`);
const was = { commons: process.env.OFFICE_COMMONS_LOBBY, rosters: process.env.FLOOR_ROSTERS_FILE };

const who: Record<string, string> = {};
/** Weered's own, and a firm's team made each of the three ways. */
const crew: Record<"weered" | "led" | "listed" | "rostered", string> = {
  weered: "",
  led: "",
  listed: "",
  rostered: "",
};
const FIRMS = ["led", "listed", "rostered"] as const;
let app: any;

beforeAll(async () => {
  for (const [k, signupSource] of [
    ["player", null],
    ["broker", OFFICE_SOURCE],
    ["both", null],
  ] as const)
    who[k] = (
      await prisma.user.create({
        data: { usernameKey: `itest_ts_${k}_${stamp}`, name: k, signupSource },
        select: { id: true },
      })
    ).id;
  let joined = Date.now() - 60_000;
  const make = async (k: keyof typeof crew, ownerId: string, publicInLobbies: string[] = []) => {
    joined += 1000;
    crew[k] = (
      await prisma.crew.create({
        data: {
          name: `Quillfeather ${stamp} ${k}`,
          ownerId,
          publicInLobbies,
          members: {
            create: { userId: ownerId, name: "x", role: "LEADER", joinedAt: new Date(joined) },
          },
        },
      })
    ).id;
  };
  // "both" was in a firm's team before they were in a crew.
  await make("listed", who.both, [COMMONS]);
  await make("rostered", who.player);
  await make("led", who.broker);
  await make("weered", who.both);
  process.env.OFFICE_COMMONS_LOBBY = COMMONS;
  process.env.FLOOR_ROSTERS_FILE = rosters;
  writeFileSync(
    rosters,
    JSON.stringify({ floors: { "itest-firm": { people: [], crewId: crew.rostered } } }),
  );
  const asked = {
    authFromHeader: testAuthFromHeader,
    verifyToken: (t: string) => testAuthFromHeader(`Bearer ${t}`),
    awardNotoriety: async () => null,
    createNotification: async () => {},
    rooms: new Map(),
    fetchReactionsForTargets: async () => ({}),
    getNotorietyRank: () => ({ title: "Unknown", min: 0, next: null }),
    publishState: () => {},
    getWss: () => ({ clients: new Set() }),
  } as any;
  app = await buildTestApp(async (a: any) => {
    await crewsRoutes(a, asked);
    await profileRoutes(a, asked);
    await rapSheetRoutes(a, asked);
    await searchRoutes(a, asked);
  });
});

afterAll(async () => {
  await app?.close();
  for (const [k, v] of [
    ["OFFICE_COMMONS_LOBBY", was.commons],
    ["FLOOR_ROSTERS_FILE", was.rosters],
  ] as const)
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  rmSync(rosters, { force: true });
  await prisma.crew.deleteMany({ where: { id: { in: Object.values(crew) } } });
  await prisma.user.deleteMany({ where: { id: { in: Object.values(who) } } });
  await prisma.$disconnect();
});

const get = async (host: string, url: string, userId?: string) => {
  const r = await app.inject({
    method: "GET",
    url,
    headers: { host, ...(userId ? { authorization: `Bearer ${testToken(userId)}` } : {}) },
  });
  return { status: r.statusCode, ...r.json() };
};
/** Which of ours are in a list. */
const ours = (list: { id: string }[]) =>
  Object.entries(crew)
    .filter(([, id]) => list.some((c) => c.id === id))
    .map(([k]) => k)
    .sort();

describe("a firm's team and Weered's crews", () => {
  it("are each found on their own site", async () => {
    const q = `/search?q=${encodeURIComponent(`Quillfeather ${stamp}`)}`;
    const found = (await get(WEERED, q)).crews;
    expect(ours(found)).toEqual(["weered"]);
    expect(Object.keys(found[0]).sort()).toEqual(
      ["_count", "accentColor", "id", "logoUrl", "name", "tag", "tagKey"].sort(),
    );
    expect(ours((await get(REPLYALL, q)).crews)).toEqual([...FIRMS].sort());
  });

  it("are listed on their own site: the ranking, and a floor's own list", async () => {
    // The ranking reads a hundred crews; a test database holds far fewer.
    const top = (await get(WEERED, "/crews/leaderboard?limit=50")).leaders;
    for (const k of FIRMS) expect(ours(top), k).not.toContain(k);
    for (const path of [`/lobbies/${COMMONS}/crews`, `/lobbies/${COMMONS}/crews/leaderboard`]) {
      const listed = (r: any) => r.crews || r.largest;
      expect(ours(listed(await get(WEERED, path))), path).toEqual([]);
      expect(ours(listed(await get(REPLYALL, path))), path).toEqual(["listed"]);
    }
  });

  it("a firm's team opens on Weered for its own people, and nobody else", async () => {
    expect((await get(WEERED, `/crews/${crew.weered}`)).status).toBe(200);
    for (const k of FIRMS) {
      expect((await get(WEERED, `/crews/${crew[k]}`)).status, k).toBe(404);
      expect((await get(REPLYALL, `/crews/${crew[k]}`)).status, k).toBe(200);
    }
    expect((await get(WEERED, `/crews/${crew.led}`, who.player)).status).toBe(404);
    expect((await get(WEERED, `/crews/${crew.led}`, who.broker)).status).toBe(200);
  });

  it("a person in one of each shows the one that belongs where they're seen", async () => {
    expect((await get(WEERED, `/profile/${who.both}`)).primaryCrew.id).toBe(crew.weered);
    expect((await get(REPLYALL, `/profile/${who.both}`)).primaryCrew.id).toBe(crew.listed);
    expect((await get(WEERED, `/rapsheet/${who.both}`)).sheet.crew.id).toBe(crew.weered);
    // Only in a firm's team: on Weered, in no crew.
    expect((await get(WEERED, `/profile/${who.player}`)).primaryCrew).toBeNull();
    expect((await get(WEERED, `/rapsheet/${who.player}`)).sheet.crew).toBeNull();
  });
});
