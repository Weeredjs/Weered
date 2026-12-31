import { describe, it, expect, afterAll, beforeAll } from "vitest";
import jwt from "jsonwebtoken";
import { registerSessionFences } from "../../src/lib/sessionFence";
import { accountChecks } from "../../src/lib/sessionCutoff";
import { eraseAccount } from "../../src/lib/eraseAccount";
import { handOffCrew } from "../../src/lib/crewOwner";
import { unsay } from "../../src/lib/unsay";
import { makeEmptyRoom, rooms } from "../../src/lib/roomState";
import { lobbyRefuses } from "../../src/lib/chatPolicy";
import { applyAutoModSideEffects, fileAutoModReport } from "../../src/routes/forum-mod";
import crewsRoutes from "../../src/routes/crews";
import socialRoutes from "../../src/routes/social";
import invitesRoutes from "../../src/routes/invites";
import forumRoutes from "../../src/routes/forum";
import flairContestRoutes from "../../src/routes/flair-contests";
import { buildTestApp, testAuthFromHeader, testToken } from "../helpers/buildTestApp";
import { prisma } from "../../src/lib/prisma";

const SECRET = "weered-integration-test-secret";
const stamp = `${Date.now()}${Math.floor(performance.now())}`;
let n = 0;
const users: string[] = [];
const lobbies: string[] = [];
const crews: string[] = [];
const posts: string[] = [];
async function person(over: any = {}) {
  const u = await prisma.user.create({
    data: { name: `p${++n}`, usernameKey: `itest_h22c_${n}_${stamp}`, ...over },
  });
  users.push(u.id);
  return u;
}
async function lobby(over: any = {}) {
  const id = `itest-h22c-${++n}-${stamp}`;
  await prisma.lobby.create({ data: { id, name: id, ...over } });
  lobbies.push(id);
  return id;
}
const as = (id: string) => ({ authorization: `Bearer ${testToken(id)}` });

afterAll(async () => {
  await prisma.forumReport.deleteMany({ where: { postId: { in: posts } } }).catch(() => {});
  await prisma.forumPost.deleteMany({ where: { id: { in: posts } } }).catch(() => {});
  await prisma.invite.deleteMany({ where: { targetId: { in: crews } } }).catch(() => {});
  await prisma.crewMember.deleteMany({ where: { crewId: { in: crews } } }).catch(() => {});
  await prisma.crew.deleteMany({ where: { id: { in: crews } } }).catch(() => {});
  await prisma.lobby.deleteMany({ where: { id: { in: lobbies } } }).catch(() => {});
  await prisma.user.deleteMany({ where: { id: { in: users } } }).catch(() => {});
  await prisma.$disconnect();
});

describe("a session that has ended", () => {
  async function app() {
    return buildTestApp(async (a: any) => {
      // As index.ts has it: the cookie copied in and marked, then the checks.
      a.addHook("onRequest", async (req: any) => {
        const c = /weered_session=([^;]+)/.exec(String(req.headers.cookie || ""));
        if (c && !req.headers.authorization) {
          req.headers.authorization = `Bearer ${c[1]}`;
          req.fromCookie = true;
        }
      });
      registerSessionFences(a, {
        secret: SECRET,
        authFromHeader: testAuthFromHeader as any,
        isOfficeStaff: async () => false,
      });
      const who = async (req: any) => ({ me: testAuthFromHeader(req.headers.authorization)?.id });
      a.post("/auth/login", who);
      a.get("/public", who);
      a.get("/auth/ws-ticket", who);
    });
  }

  it("still in the browser's cookie, it can sign in again and read what's public", async () => {
    const u = await person({ tokensValidAfter: new Date() });
    accountChecks.delete(u.id);
    const old = jwt.sign(
      { sub: u.id, name: u.name, iat: Math.floor(Date.now() / 1000) - 60 },
      SECRET,
    );
    const a = await app();
    const cookie = `weered_session=${old}`;
    for (const [method, url] of [
      ["POST", "/auth/login"],
      ["GET", "/public"],
    ] as const) {
      const r = await a.inject({ method, url, headers: { cookie } });
      expect(r.statusCode, url).toBe(200);
      expect(r.json().me, url).toBeUndefined(); // as nobody, not as them
      expect(r.headers["set-cookie"], url).toBeUndefined();
    }
    // The call every page opens with takes the cookie back.
    const t = await a.inject({ method: "GET", url: "/auth/ws-ticket", headers: { cookie } });
    expect(String(t.headers["set-cookie"])).toContain("weered_token=;");
    // Sent as a key, it's refused as before.
    const key = await a.inject({
      method: "GET",
      url: "/public",
      headers: { authorization: `Bearer ${old}` },
    });
    expect(key.statusCode).toBe(401);
    await a.close();
  });

  it("a guest can go on to sign in", async () => {
    const g = await person({ isGuest: true, guestExpiresAt: new Date(Date.now() + 3600_000) });
    const tok = jwt.sign({ sub: g.id, name: g.name, guest: true }, SECRET);
    const a = await app();
    const r = await a.inject({
      method: "POST",
      url: "/auth/login",
      headers: { cookie: `weered_session=${tok}` },
    });
    expect(r.statusCode).toBe(200);
    await a.close();
  });
});

describe("deleting an account", () => {
  it("clears what's personal, passes the crew on, and works twice over", async () => {
    const [u, mate] = [
      await person({ email: `gone${stamp}@x.example`, lichessUsername: "hikaru", bio: "me" }),
      await person(),
    ];
    const crew = await prisma.crew.create({ data: { name: `c${stamp}`, ownerId: u.id } });
    crews.push(crew.id);
    for (const [id, role] of [
      [u.id, "LEADER"],
      [mate.id, "MEMBER"],
    ] as const)
      await prisma.crewMember.create({ data: { crewId: crew.id, userId: id, name: "", role } });
    await eraseAccount(u.id);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(row.deletedAt).not.toBeNull();
    expect([row.email, row.lichessUsername, row.bio]).toEqual([null, null, null]);
    expect(row.name).toMatch(/^deleted_[0-9a-f]{12}$/);
    expect((await prisma.crew.findUniqueOrThrow({ where: { id: crew.id } })).ownerId).toBe(mate.id);
  });

  it("leaves the old name on nothing they posted, open rooms included", async () => {
    const u = await person({ name: `wave${stamp}`, avatar: "/a.png" });
    const where = await lobby();
    await prisma.lobbyAdminMessage.create({
      data: { id: `am${stamp}`, lobbyId: where, userId: u.id, userName: u.name, body: "x" },
    });
    const mark = { targetHandle: "t", amount: 1 };
    const put = await prisma.windroseBounty.create({
      data: { ...mark, posterId: u.id, posterName: u.name },
    });
    const took = await prisma.windroseBounty.create({
      data: { ...mark, posterId: "x", posterName: "x", claimantId: u.id, claimantName: u.name },
    });
    const room = makeEmptyRoom(where);
    room.msgs = [
      { id: "1", user: { id: u.id, name: u.name, avatar: "/a.png" }, body: "Wsp", ts: 1 },
    ] as any;
    rooms.set(where, room);
    try {
      const gone = await eraseAccount(u.id);
      expect(room.msgs[0].user).toEqual({ id: u.id, name: gone });
      const said = await prisma.lobbyAdminMessage.findUniqueOrThrow({
        where: { id: `am${stamp}` },
      });
      const a = await prisma.windroseBounty.findUniqueOrThrow({ where: { id: put.id } });
      const b = await prisma.windroseBounty.findUniqueOrThrow({ where: { id: took.id } });
      expect([said.userName, a.posterName, b.posterName, b.claimantName]).toEqual([
        gone,
        gone,
        "x",
        gone,
      ]);
    } finally {
      rooms.delete(where);
      await prisma.windroseBounty.deleteMany({ where: { id: { in: [put.id, took.id] } } });
    }
  });

  it("a crew with nobody left closes", async () => {
    const u = await person();
    const crew = await prisma.crew.create({ data: { name: `d${stamp}`, ownerId: u.id } });
    await prisma.crewMember.create({
      data: { crewId: crew.id, userId: u.id, name: "", role: "LEADER" },
    });
    expect(await handOffCrew(crew.id, u.id)).toBe("closed");
    expect(await prisma.crew.findUnique({ where: { id: crew.id } })).toBeNull();
  });
});

describe("crew invitations", () => {
  it("an invitation reaches them as a link that lets them in, once", async () => {
    const [lead, guest] = [await person(), await person()];
    const crew = await prisma.crew.create({ data: { name: `e${stamp}`, ownerId: lead.id } });
    crews.push(crew.id);
    await prisma.crewMember.create({
      data: { crewId: crew.id, userId: lead.id, name: "", role: "LEADER" },
    });
    const told: any[] = [];
    const opts = {
      authFromHeader: testAuthFromHeader,
      verifyToken: (t: string) => testAuthFromHeader("Bearer " + t),
      awardNotoriety: async () => null,
      createNotification: async (o: any) => void told.push(o),
      rooms: new Map(),
      fetchReactionsForTargets: async () => ({}),
      getNotorietyRank: () => ({ title: "" }),
    } as any;
    const a = await buildTestApp(async (x: any) => {
      await crewsRoutes(x, opts);
      await x.register(invitesRoutes as any, opts);
    });
    const r = await a.inject({
      method: "POST",
      url: `/crews/${crew.id}/invite/${guest.id}`,
      headers: as(lead.id),
    });
    expect(r.statusCode).toBe(200);
    // Asked, not put in.
    expect(await prisma.crewMember.count({ where: { crewId: crew.id, userId: guest.id } })).toBe(0);
    const link = told.map((t) => String(t.actionUrl || "")).find((s) => s.includes("/invite/"));
    expect(link).toBeTruthy();
    const token = link!.split("/invite/")[1];
    const inv = await prisma.invite.findUniqueOrThrow({ where: { token } });
    expect([inv.type, inv.targetId, inv.maxUses]).toEqual(["CREW", crew.id, 1]);
    await a.close();
  });
});

describe("blocking", () => {
  it("ends the friendship, and a new request from them is refused", async () => {
    const [me, them] = [await person(), await person()];
    await prisma.friendRequest.create({
      data: { fromId: them.id, toId: me.id, status: "ACCEPTED" },
    });
    const a = await buildTestApp((x: any) =>
      socialRoutes(x, {
        authFromHeader: testAuthFromHeader,
        verifyToken: (t: string) => testAuthFromHeader("Bearer " + t),
        awardNotoriety: async () => null,
        createNotification: async () => null,
        rooms: new Map(),
      } as any),
    );
    const b = await a.inject({
      method: "POST",
      url: `/users/${them.id}/block`,
      headers: as(me.id),
    });
    expect(b.statusCode).toBe(200);
    const between = { OR: [{ fromId: them.id }, { toId: them.id }] };
    expect(await prisma.friendRequest.count({ where: between })).toBe(0);
    await a.inject({
      method: "POST",
      url: `/friends/request/${me.id}`,
      headers: as(them.id),
    });
    expect(await prisma.friendRequest.count({ where: between })).toBe(0);
    await a.close();
  });
});

describe("deleting a message", () => {
  it("empties the replies that quoted it and the alerts that carried it", async () => {
    const [from, to] = [await person(), await person()];
    const said = await prisma.directMessage.create({
      data: { fromId: from.id, toId: to.id, body: "secret" } as any,
    });
    const reply = await prisma.directMessage.create({
      data: {
        fromId: to.id,
        toId: from.id,
        body: "ok",
        replyToId: said.id,
        replyToBody: "secret",
      } as any,
    });
    const bell = await prisma.notification.create({
      data: {
        userId: to.id,
        type: "MENTION",
        title: "t",
        body: "secret",
        actorId: from.id,
        meta: { msgId: said.id },
      } as any,
    });
    await unsay("directMessage", said.id, from.id);
    const left: any = await prisma.directMessage.findUniqueOrThrow({ where: { id: reply.id } });
    expect(left.replyToBody).toBe("");
    expect(await prisma.notification.findUnique({ where: { id: bell.id } })).toBeNull();
  });
});

describe("a lobby's chat rules", () => {
  it("hold for whatever text is put to them, a message or an edit of one", async () => {
    const u = await person();
    const id = await lobby({ blockedWords: ["casino"], blockedDomains: ["bad.example"] });
    const room: any = { lobbyId: id };
    expect((await lobbyRefuses(room, u.id, "Best CASINO here"))?.reason).toBe("blocked_word");
    expect((await lobbyRefuses(room, u.id, "see https://bad.example/x"))?.reason).toBe(
      "blocked_domain",
    );
    expect(await lobbyRefuses(room, u.id, "hello")).toBeNull();
    expect(await lobbyRefuses({ lobbyId: null }, u.id, "casino")).toBeNull();
  });
});

describe("forum rules and bans", () => {
  let staff: any;
  beforeAll(async () => {
    staff = await person({ globalRole: "STAFF" });
    process.env.AUTOMOD_USER_ID = staff.id;
  });
  afterAll(() => {
    delete process.env.AUTOMOD_USER_ID;
  });
  const forum = () =>
    buildTestApp((x: any) =>
      forumRoutes(x, {
        authFromHeader: testAuthFromHeader,
        getGlobalRole: async () => "USER",
        canAccessStaff: () => false,
        getLobbyRole: async () => null,
        resolveMentions: async () => [],
        createNotification: async () => {},
      } as any),
    );

  it("a rule set to review files the post and leaves its tags alone", async () => {
    const [u, id] = [await person(), await lobby()];
    await prisma.lobbyMember.create({ data: { lobbyId: id, userId: u.id, name: "" } as any });
    await prisma.forumAutoModRule.create({
      data: {
        lobbyId: id,
        name: "watch",
        kind: "WORD_BLOCK",
        action: "REQUIRE_REVIEW",
        config: { words: ["flagme"] },
        createdById: u.id,
      } as any,
    });
    const side = await applyAutoModSideEffects(id, {
      kind: "POST",
      title: "x",
      body: "flagme",
      authorId: u.id,
    });
    expect(side.blocked).toBe(false);
    expect(side.action).toBe("REQUIRE_REVIEW");
    const a = await forum();
    const r = await a.inject({
      method: "POST",
      url: "/forum/posts",
      headers: as(u.id),
      payload: { title: "Hello", body: "flagme please", lobbyId: id, tags: ["news"] },
    });
    expect(r.statusCode, r.body).toBe(200);
    const post = r.json().post;
    posts.push(post.id);
    expect(JSON.stringify(post.tags || [])).not.toContain("requiresReview");
    await expect
      .poll(() => prisma.forumReport.count({ where: { postId: post.id } }), { timeout: 3000 })
      .toBe(1);
    await a.close();
  });

  it("someone banned from the lobby can't vote in it, nor post by its section alone", async () => {
    const [u, author, id] = [await person(), await person(), await lobby()];
    const post = await prisma.forumPost.create({
      data: { title: "t", body: "b", lobbyId: id, authorId: author.id, authorName: "a" } as any,
    });
    posts.push(post.id);
    const section = await prisma.forumSection.create({
      data: { lobbyId: id, name: "General", slug: `s${stamp}` } as any,
    });
    await prisma.lobbyBan.create({ data: { lobbyId: id, userId: u.id } as any });
    const a = await forum();
    const vote = await a.inject({
      method: "POST",
      url: `/forum/posts/${post.id}/vote`,
      headers: as(u.id),
      payload: { value: 1 },
    });
    expect(vote.statusCode).toBe(403);
    const made = await a.inject({
      method: "POST",
      url: "/forum/posts",
      headers: as(u.id),
      payload: { title: "Hello", body: "x", sectionId: section.id },
    });
    expect(made.statusCode).toBe(403);
    await a.close();
  });

  it("a report filed for a rule comes from staff", async () => {
    const author = await person();
    const post = await prisma.forumPost.create({
      data: { title: "t", body: "b", authorId: author.id, authorName: "a" } as any,
    });
    posts.push(post.id);
    await fileAutoModReport({ kind: "POST", id: post.id }, "rule", "why");
    const rep = await prisma.forumReport.findFirst({ where: { postId: post.id } });
    expect(rep?.reporterId).toBe(staff.id);
  });
});

describe("a contest's votes", () => {
  it("moves one vote once, however many times it's sent together", async () => {
    const [maker, voter] = [await person(), await person()];
    const c = await prisma.flairContest.create({
      data: {
        title: "t",
        status: "VOTING",
        createdById: maker.id,
        submissionOpensAt: new Date(Date.now() - 7200_000),
        submissionClosesAt: new Date(Date.now() - 3600_000),
        voteOpensAt: new Date(Date.now() - 3600_000),
        voteClosesAt: new Date(Date.now() + 3600_000),
      } as any,
    });
    const [a1, b1] = await Promise.all(
      ["a", "b"].map(async (x) =>
        prisma.flairSubmission.create({
          data: { contestId: c.id, userId: (await person()).id, imageUrl: `/${x}.webp` } as any,
        }),
      ),
    );
    const a = await buildTestApp((x: any) =>
      flairContestRoutes(x, {
        authFromHeader: testAuthFromHeader,
        getGlobalRole: async () => "USER",
      } as any),
    );
    const vote = (submissionId: string) =>
      a.inject({
        method: "POST",
        url: `/flair-contests/${c.id}/votes`,
        headers: as(voter.id),
        payload: { submissionId },
      });
    expect((await vote(a1.id)).statusCode).toBe(200);
    await Promise.all(Array.from({ length: 6 }, () => vote(b1.id)));
    const now = await prisma.flairSubmission.findMany({ where: { contestId: c.id } });
    expect(Object.fromEntries(now.map((s) => [s.id, s.voteCount]))).toEqual({
      [a1.id]: 0,
      [b1.id]: 1,
    });
    await prisma.flairContest.delete({ where: { id: c.id } }).catch(() => {});
    await a.close();
  });
});
