import { afterAll, beforeAll, describe, expect, it } from "vitest";
import jwt from "jsonwebtoken";
import { prisma } from "../../src/lib/prisma";
import { buildTestApp, testAuthFromHeader, testToken } from "../helpers/buildTestApp";
import forumRoutes from "../../src/routes/forum";
import groupsRoutes from "../../src/routes/groups";
import guestJoinRoutes from "../../src/routes/guestJoin";
import invitesRoutes from "../../src/routes/invites";
import staffRoutes from "../../src/routes/staff";
import { cameOnOpenLink, floorMaker } from "../../src/lib/guestVisit";
import { makeEmptyRoom, rooms } from "../../src/lib/roomState";

// What the last look over the site found: a guest's ban that ended at the next
// door, one-use links used twice, votes counted twice, a group without an
// owner, a room cleared by the lobby's button (hardening 2026-12-22).
const SECRET = "weered-integration-test-secret";
const stamp = `${Date.now()}${Math.floor(performance.now())}`;
const FLOOR = `itest-h22e-floor-${stamp}`;
const FLOOR2 = `itest-h22e-floor2-${stamp}`;
const ROOM = `itest-h22e-room-${stamp}`;
const keep = process.env.OFFICE_SUITES;
let n = 0;
let app: any;
const users: string[] = [];
let owner = "";

async function person(over: any = {}) {
  const u = await prisma.user.create({
    data: { name: `p${++n}`, usernameKey: `itest_h22e_${n}_${stamp}`, ...over },
  });
  users.push(u.id);
  return u.id;
}
const as = (id: string) => ({ authorization: `Bearer ${testToken(id)}` });
const post = (url: string, payload: any, headers: any = {}) =>
  app.inject({ method: "POST", url, payload, headers });
const link = (over: any = {}) =>
  prisma.invite.create({
    data: { type: "GUEST", targetId: FLOOR, createdBy: owner, maxUses: 0, ...over },
  });

/** Through a guest link; the session they get, and who they are. */
async function walkIn(token: string, name: string, headers: any = {}) {
  const r = await post("/auth/guest-lobby", { inviteToken: token, name }, headers);
  const j = r.json();
  return { code: r.statusCode, ...j, ...sessionOf(r) };
}
function sessionOf(r: any) {
  const raw = r.cookies?.[0]?.value as string | undefined;
  if (!raw) return { id: "", headers: {} };
  const d: any = jwt.verify(raw, SECRET);
  users.push(d.sub);
  return { id: String(d.sub), headers: { authorization: `Bearer ${raw}` } };
}

beforeAll(async () => {
  process.env.OFFICE_SUITES = `${FLOOR},${FLOOR2}`;
  owner = await person();
  for (const id of [FLOOR, FLOOR2])
    await prisma.lobby.create({ data: { id, name: "Harbour", ownerId: owner } });
  await prisma.room.create({ data: { id: ROOM, name: "Boardroom", lobbyId: FLOOR } });
  const staffOpts: any = {
    authFromHeader: testAuthFromHeader,
    getGlobalRole: async (id: string) =>
      (await prisma.user.findUnique({ where: { id }, select: { globalRole: true } }))?.globalRole,
    canAccessStaff: (r: string) => ["STAFF", "ADMIN", "GOD"].includes(r),
    canAssignRoles: (r: string) => ["ADMIN", "GOD"].includes(r),
    globalAudit: async () => {},
    rooms,
    broadcast: () => {},
    publishState: () => {},
    audit: () => {},
    isModOrOwner: () => false,
    getWss: () => null,
    wss: { clients: new Set() },
  };
  app = await buildTestApp(async (a: any) => {
    await guestJoinRoutes(a, { JWT_SECRET: SECRET });
    await invitesRoutes(a, {
      authFromHeader: testAuthFromHeader,
      awardNotoriety: async () => null,
      getGlobalRole: async () => "USER",
      canAssignRoles: () => false,
      WEB_URL: "https://weered.ca",
    } as any);
    await forumRoutes(a, {
      authFromHeader: testAuthFromHeader,
      getGlobalRole: async () => "USER",
      canAccessStaff: () => false,
      getLobbyRole: async () => null,
      resolveMentions: async () => [],
      createNotification: async () => {},
    } as any);
    await groupsRoutes(a, {
      authFromHeader: testAuthFromHeader,
      resolveUserId: async (x: string) => x,
      dmDeliver: () => {},
      isUserOnline: () => false,
      sendPush: async () => {},
      resolveMentions: async () => [],
      createNotification: async () => {},
    } as any);
    await staffRoutes(a, staffOpts);
  });
});

afterAll(async () => {
  if (keep === undefined) delete process.env.OFFICE_SUITES;
  else process.env.OFFICE_SUITES = keep;
  rooms.delete(ROOM);
  await app?.close();
  await prisma.invite.deleteMany({ where: { targetId: { in: [FLOOR, FLOOR2] } } });
  await prisma.directMessage.deleteMany({ where: { toId: { in: users } } });
  await prisma.groupThread.deleteMany({ where: { createdById: { in: users } } });
  await prisma.forumPost.deleteMany({ where: { authorId: { in: users } } });
  await prisma.room.deleteMany({ where: { lobbyId: { in: [FLOOR, FLOOR2] } } });
  await prisma.lobby.deleteMany({ where: { id: { in: [FLOOR, FLOOR2] } } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
  await prisma.$disconnect();
});

describe("a guest who was put out", () => {
  const bans = (userId: string) => prisma.roomBan.count({ where: { userId, roomId: ROOM } });

  it("stays out under a new name, from the directory or the same link", async () => {
    const l = await link();
    const pat = await walkIn(l.token, "Pat One");
    expect(pat.code).toBe(200);
    const live = makeEmptyRoom(ROOM);
    live.lobbyId = FLOOR;
    live.banned.add(pat.id);
    (live as any).kickedUntil = new Map([[pat.id, Date.now() + 60_000]]);
    rooms.set(ROOM, live);
    await prisma.roomBan.create({ data: { roomId: ROOM, userId: pat.id } });

    const again = await post("/office/enter", { lobby: FLOOR, name: "Someone Else" }, pat.headers);
    expect(again.statusCode).toBe(200);
    const two = sessionOf(again);
    expect(two.id).not.toBe(pat.id);
    expect(await bans(two.id)).toBe(1);
    expect(live.banned.has(two.id)).toBe(true);
    expect((live as any).kickedUntil.get(two.id)).toBeGreaterThan(Date.now());

    // An older pass of theirs, and their own link again, are the same visit.
    const three = sessionOf(
      await post("/office/enter", { lobby: FLOOR2, name: "Third" }, pat.headers),
    );
    expect(await bans(three.id)).toBe(1);
    const four = await walkIn(l.token, "Fourth", two.headers);
    expect(await bans(four.id)).toBe(1);

    // Whoever banned them is told the link still opens, until it doesn't.
    expect(await cameOnOpenLink(four.id)).toBe(true);
    // Someone else on the same link is someone else.
    const other = await walkIn(l.token, "Robin");
    expect(await bans(other.id)).toBe(0);
    expect(live.banned.has(other.id)).toBe(false);
    await prisma.invite.delete({ where: { id: l.id } });
    expect(await cameOnOpenLink(four.id)).toBe(false);
  });

  it("isn't let back in by a link that was made for them alone", async () => {
    const l = await link({ createdBy: floorMaker(FLOOR), maxUses: 10, note: "booking b1" });
    const pat = await walkIn(l.token, "Pat Two");
    await prisma.roomBan.create({ data: { roomId: ROOM, userId: pat.id } });
    const back = await walkIn(l.token, "Not Pat"); // another browser: no pass sent
    expect(await bans(back.id)).toBe(1);
  });

  it("goes nowhere else once the link is deleted, or on a pass for one office", async () => {
    const l = await link();
    const pat = await walkIn(l.token, "Pat Three");
    await prisma.invite.delete({ where: { id: l.id } });
    const r = await post("/office/enter", { lobby: FLOOR2, name: "Pat Three" }, pat.headers);
    expect([r.statusCode, r.json().error]).toEqual([403, "invite_revoked"]);

    const client = await person({ isGuest: true, usernameKey: `guest_${stamp}one` });
    const pass = jwt.sign(
      { sub: client, name: "C", guest: true, scope: { lobby: FLOOR, room: ROOM } },
      SECRET,
      { expiresIn: 600 },
    );
    const w = await post(
      "/office/enter",
      { lobby: FLOOR, name: "Client" },
      { authorization: `Bearer ${pass}` },
    );
    expect([w.statusCode, w.json().error]).toEqual([403, "one_room"]);
  });
});

describe("a floor's own guest pass", () => {
  it("still opens the floor after it changes hands; an owner's link doesn't", async () => {
    const own = await link();
    const pass = await link({ createdBy: floorMaker(FLOOR), maxUses: 10, note: "rsvp e1" });
    const elsewhere = await link({ createdBy: floorMaker(FLOOR2), maxUses: 10 });
    const next = await person();
    await prisma.lobby.update({ where: { id: FLOOR }, data: { ownerId: next } });
    try {
      expect((await walkIn(pass.token, "Client")).code).toBe(200);
      expect((await walkIn(own.token, "Client")).code).toBe(403);
      expect((await walkIn(elsewhere.token, "Client")).code).toBe(403);
      const shown = await app.inject({ url: `/invites/${pass.token}` });
      expect(shown.json().invite.creatorName).toBe("Harbour");
    } finally {
      await prisma.lobby.update({ where: { id: FLOOR }, data: { ownerId: owner } });
    }
  });
});

describe("a one-use invite", () => {
  it("lets one person in, however many open it together, and isn't spent by a member", async () => {
    const l = await link({ type: "LOBBY", maxUses: 1 });
    const inside = await person();
    await prisma.lobbyMember.create({ data: { lobbyId: FLOOR, userId: inside, name: "" } });
    expect((await post(`/invites/${l.token}/accept`, {}, as(inside))).json().ok).toBe(true);
    expect((await prisma.invite.findUnique({ where: { id: l.id } }))!.uses).toBe(0);

    const people = await Promise.all([person(), person(), person(), person()]);
    const rs = await Promise.all(people.map((p) => post(`/invites/${l.token}/accept`, {}, as(p))));
    expect(rs.map((r) => r.statusCode).sort()).toEqual([200, 410, 410, 410]);
    expect(
      await prisma.lobbyMember.count({ where: { lobbyId: FLOOR, userId: { in: people } } }),
    ).toBe(1);
    // The owner hears of it on Reply All, whichever site the link was opened on.
    const told = await prisma.directMessage.findMany({ where: { toId: owner } });
    expect(told.map((m) => m.site)).toEqual(["ra"]);
  });
});

describe("a vote", () => {
  it("counts once, however fast it's changed", async () => {
    const author = await person();
    const voter = await person();
    const p = await prisma.forumPost.create({
      data: { title: "t", body: "b", authorId: author, score: 0 } as any,
    });
    const vote = (value: number) => post(`/forum/posts/${p.id}/vote`, { value }, as(voter));
    await vote(1);
    await Promise.all([vote(-1), vote(-1), vote(-1), vote(-1), vote(-1)]);
    const now = () => prisma.forumPost.findUnique({ where: { id: p.id } });
    expect((await now())!.score).toBe(-1);
    await Promise.all([vote(1), vote(0), vote(-1), vote(0), vote(1)]);
    const row = await prisma.forumVote.findFirst({ where: { postId: p.id, userId: voter } });
    expect((await now())!.score).toBe(row?.value ?? 0);
    expect((await vote(0)).json().score).toBe(0);
  });
});

describe("a group whose owner leaves", () => {
  it("goes to whoever has been in it longest, and the owner comes back a member", async () => {
    const [a, b, c] = [await person(), await person(), await person()];
    const t = await prisma.groupThread.create({ data: { createdById: a } as any });
    for (const [i, userId] of [a, b, c].entries())
      await prisma.groupMember.create({
        data: {
          threadId: t.id,
          userId,
          role: i ? "MEMBER" : "OWNER",
          joinedAt: new Date(Date.now() - (3 - i) * 60_000),
        },
      });
    const leave = (id: string) =>
      app.inject({ method: "DELETE", url: `/groups/${t.id}/members/${id}`, headers: as(id) });
    expect((await leave(a)).statusCode).toBe(200);
    const role = async (userId: string) =>
      (await prisma.groupMember.findFirst({ where: { threadId: t.id, userId } }))!.role;
    expect([await role(a), await role(b), await role(c)]).toEqual(["MEMBER", "OWNER", "MEMBER"]);
    // A member leaving changes nobody else.
    await leave(c);
    expect(await role(b)).toBe("OWNER");
  });
});

describe("Clear chat for a lobby", () => {
  it("clears lobbies, never a room given in one's place", async () => {
    const staff = await person({ globalRole: "STAFF" });
    await prisma.roomMessage.create({
      data: { id: `m-${stamp}`, roomId: ROOM, userId: owner, userName: "", body: "kept" } as any,
    });
    const r = await post("/staff/lobby/clear-chat", { lobbyId: ROOM }, as(staff));
    expect(r.statusCode).toBe(404);
    expect(await prisma.roomMessage.count({ where: { roomId: ROOM } })).toBe(1);
  });
});
