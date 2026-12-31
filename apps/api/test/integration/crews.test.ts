import { describe, it, expect, afterEach, afterAll } from "vitest";
import jwt from "jsonwebtoken";
import crewsRoutes from "../../src/routes/crews";
import { buildTestApp, testToken } from "../helpers/buildTestApp";
import { prisma } from "../../src/lib/prisma";

const SECRET = "weered-integration-test-secret";
const verifyToken = (token: string) => {
  try {
    const d: any = jwt.verify(token, SECRET);
    return d?.sub ? { id: String(d.sub), name: String(d.name || d.sub) } : null;
  } catch {
    return null;
  }
};

async function makeApp() {
  return buildTestApp((app: any) =>
    crewsRoutes(app, {
      authFromHeader: (h?: string) => verifyToken(String(h || "").replace(/^Bearer\s+/i, "")),
      verifyToken,
      awardNotoriety: async () => null,
      createNotification: async () => {},
      rooms: new Map(),
      fetchReactionsForTargets: async () => ({}),
      getNotorietyRank: () => ({ title: "Unknown" }),
    } as any),
  );
}

const crews: string[] = [];
const users: string[] = [];
const lobbies: string[] = [];
async function newUser(tag: string) {
  const stamp = Date.now() + "_" + Math.floor(performance.now());
  const u = await prisma.user.create({
    data: { usernameKey: "itest_crew_" + tag + "_" + stamp, name: tag },
    select: { id: true },
  });
  users.push(u.id);
  return u.id;
}

describe("crews - create / invite / join-request", () => {
  afterEach(async () => {
    if (lobbies.length) {
      await prisma.lobbyMember.deleteMany({ where: { lobbyId: { in: lobbies } } }).catch(() => {});
      await prisma.lobby.deleteMany({ where: { id: { in: lobbies } } }).catch(() => {});
      lobbies.length = 0;
    }
    for (const c of crews) {
      await (prisma as any).crewJoinRequest.deleteMany({ where: { crewId: c } }).catch(() => {});
      await (prisma as any).crewMember.deleteMany({ where: { crewId: c } }).catch(() => {});
    }
    if (crews.length)
      await (prisma as any).crew.deleteMany({ where: { id: { in: crews } } }).catch(() => {});
    if (users.length)
      await prisma.user.deleteMany({ where: { id: { in: users } } }).catch(() => {});
    crews.length = 0;
    users.length = 0;
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("creates a crew with the creator as LEADER", async () => {
    const app = await makeApp();
    const owner = await newUser("owner");
    const r = await app.inject({
      method: "POST",
      url: "/crews",
      headers: { authorization: `Bearer ${testToken(owner)}` },
      payload: { name: "Test Crew", tag: "TST" },
    });
    expect(r.statusCode).toBe(200);
    const crew = r.json().crew;
    crews.push(crew.id);
    const lead = await (prisma as any).crewMember.findUnique({
      where: { crewId_userId: { crewId: crew.id, userId: owner } },
    });
    expect(lead.role).toBe("LEADER");
    await app.close();
  });

  it("rejects no-auth (401) and empty name (400)", async () => {
    const app = await makeApp();
    const owner = await newUser("noauth");
    expect(
      (await app.inject({ method: "POST", url: "/crews", payload: { name: "X" } })).statusCode,
    ).toBe(401);
    const r = await app.inject({
      method: "POST",
      url: "/crews",
      headers: { authorization: `Bearer ${testToken(owner)}` },
      payload: { name: "" },
    });
    expect(r.statusCode).toBe(400);
    await app.close();
  });

  it("leader can invite; a plain member cannot (403)", async () => {
    const app = await makeApp();
    const owner = await newUser("ldr");
    const target = await newUser("tgt");
    const created = await app.inject({
      method: "POST",
      url: "/crews",
      headers: { authorization: `Bearer ${testToken(owner)}` },
      payload: { name: "Inv Crew" },
    });
    const crewId = created.json().crew.id;
    crews.push(crewId);

    const inv = await app.inject({
      method: "POST",
      url: `/crews/${crewId}/invite/${target}`,
      headers: { authorization: `Bearer ${testToken(owner)}` },
    });
    expect(inv.statusCode).toBe(200);
    // Asked, not put in: an invitation used to make them a member on the spot.
    const where = { crewId_userId: { crewId, userId: target } };
    expect(await prisma.crewMember.findUnique({ where })).toBeNull();
    await prisma.crewMember.create({ data: { crewId, userId: target, name: "", role: "MEMBER" } });

    // target (a MEMBER) tries to invite someone else -> 403
    const other = await newUser("oth");
    const bad = await app.inject({
      method: "POST",
      url: `/crews/${crewId}/invite/${other}`,
      headers: { authorization: `Bearer ${testToken(target)}` },
    });
    expect(bad.statusCode).toBe(403);
    await app.close();
  });

  it("join-request: 404 unknown crew, 409 when already a member", async () => {
    const app = await makeApp();
    const owner = await newUser("jrldr");
    const created = await app.inject({
      method: "POST",
      url: "/crews",
      headers: { authorization: `Bearer ${testToken(owner)}` },
      payload: { name: "JR Crew" },
    });
    const crewId = created.json().crew.id;
    crews.push(crewId);

    const unknown = await app.inject({
      method: "POST",
      url: "/crews/does_not_exist/requests",
      headers: { authorization: `Bearer ${testToken(owner)}` },
      payload: {},
    });
    expect(unknown.statusCode).toBe(404);
    // owner is already a member -> 409
    const already = await app.inject({
      method: "POST",
      url: `/crews/${crewId}/requests`,
      headers: { authorization: `Bearer ${testToken(owner)}` },
      payload: {},
    });
    expect(already.statusCode).toBe(409);
    await app.close();
  });

  // The crew badge wears the corners its leader picked (web crew/CrewBadge.tsx).
  // The crew page's editor starts from GET /crews/:id, so without the shape
  // there it reset every square or pill crew to rounded on save.
  it("every crew read carries the badge's shape", async () => {
    const app = await makeApp();
    const owner = await newUser("shape");
    const auth = { authorization: `Bearer ${testToken(owner)}` };
    const lobbyId = "itest_shape_" + Date.now();
    // A crew is shown only in communities its leader belongs to (hardening
    // 2026-12-11), so the leader is a member of this one.
    await prisma.lobby.create({ data: { id: lobbyId, name: "Shape lobby", ownerId: owner } });
    await prisma.lobbyMember.create({
      data: { lobbyId, userId: owner, roleLevel: 5, name: "shape" } as any,
    });
    lobbies.push(lobbyId);
    const created = await app.inject({
      method: "POST",
      url: "/crews",
      headers: auth,
      payload: { name: "Shape Crew" },
    });
    const crewId = created.json().crew.id;
    crews.push(crewId);
    const patched = await app.inject({
      method: "PATCH",
      url: `/crews/${crewId}`,
      headers: auth,
      payload: {
        tagShape: "square",
        accentColor: "#ff4f9a",
        publicInLobbies: [lobbyId, "itest_not_theirs_" + Date.now(), "u-someones-place"],
      },
    });
    expect(patched.statusCode).toBe(200);
    // Only the community its leader belongs to is kept.
    expect(patched.json().crew.publicInLobbies).toEqual([lobbyId]);

    const one = (await app.inject({ method: "GET", url: `/crews/${crewId}` })).json().crew;
    expect(one.tagShape).toBe("square");
    const mine = (await app.inject({ method: "GET", url: "/crews/mine", headers: auth })).json();
    expect(mine.crews.find((c: any) => c.id === crewId).tagShape).toBe("square");
    const here = (await app.inject({ method: "GET", url: `/lobbies/${lobbyId}/crews` })).json();
    expect(here.crews.find((c: any) => c.id === crewId).tagShape).toBe("square");
    const board = (
      await app.inject({ method: "GET", url: `/lobbies/${lobbyId}/crews/leaderboard` })
    ).json();
    expect(board.largest.find((c: any) => c.id === crewId).tagShape).toBe("square");
    await app.close();
  });
});
