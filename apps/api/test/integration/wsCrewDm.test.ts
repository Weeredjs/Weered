import { describe, it, expect, afterEach, afterAll } from "vitest";
import { handleCrewDm } from "../../src/sockets/messaging";
import { prisma } from "../../src/lib/prisma";

// crew:send is membership-gated: only members of a crew can post to its channel.
// DB-backed handler driven via the mock-socket harness.
let sent: any[];
function mkOpts(over: any = {}) {
  sent = [];
  return {
    checkUrlSpam: () => ({ ok: true }),
    checkChatRateLimit: () => ({ ok: true }),
    createNotification: async () => {},
    dmDeliver: () => {},
    resolveMentions: async () => [],
    resolveUserId: async (x: string) => x,
    send: (_ws: any, m: any) => sent.push(m),
    sendPush: async () => {},
    toggleReactionOnTarget: async () => {},
    awardNotoriety: async () => null,
    wss: { clients: new Set() },
    ...over,
  } as any;
}

const crews: string[] = [];
const users: string[] = [];
async function newUser(tag: string) {
  const stamp = Date.now() + "_" + Math.floor(performance.now()) + Math.floor(Math.random() * 1e6);
  const u = await prisma.user.create({
    data: { usernameKey: "itest_cd_" + tag + "_" + stamp, name: tag },
    select: { id: true },
  });
  users.push(u.id);
  return u.id;
}
async function newCrew(ownerId: string, members: string[]) {
  const stamp = Date.now() + "_" + Math.floor(performance.now()) + Math.floor(Math.random() * 1e6);
  const crew = await (prisma as any).crew.create({
    data: { name: "C" + stamp, tag: "CD", ownerId },
    select: { id: true },
  });
  crews.push(crew.id);
  for (const m of members)
    await (prisma as any).crewMember.create({
      data: { crewId: crew.id, userId: m, name: "m", role: m === ownerId ? "LEADER" : "MEMBER" },
    });
  return crew.id;
}

describe("ws handleCrewDm - membership-gated crew channel", () => {
  afterEach(async () => {
    for (const c of crews) {
      await (prisma as any).crewMessage.deleteMany({ where: { crewId: c } }).catch(() => {});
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

  it("a crew member can post; a non-member is silently dropped", async () => {
    const owner = await newUser("owner");
    const crewId = await newCrew(owner, [owner]);
    const ws = { user: { id: owner, name: "Owner" } };

    await handleCrewDm(ws, { type: "crew:send", crewId, body: "gm crew" }, mkOpts());
    expect(await (prisma as any).crewMessage.count({ where: { crewId } })).toBe(1);

    const stranger = await newUser("stranger");
    await handleCrewDm(
      { user: { id: stranger, name: "S" } },
      { type: "crew:send", crewId, body: "let me in" },
      mkOpts(),
    );
    expect(await (prisma as any).crewMessage.count({ where: { crewId } })).toBe(1); // unchanged
  });

  it("rejects URL spam with crew:rejected (no message written)", async () => {
    const owner = await newUser("o2");
    const crewId = await newCrew(owner, [owner]);
    await handleCrewDm(
      { user: { id: owner, name: "O" } },
      { type: "crew:send", crewId, body: "spam http://x", clientId: "opt_1" },
      mkOpts({ checkUrlSpam: () => ({ ok: false, reason: "no_links" }) }),
    );
    expect(sent.find((m) => m.type === "crew:rejected")?.reason).toBe("no_links");
    expect(sent[0].clientId).toBe("opt_1"); // the page takes that one off and gives the words back
    expect(await (prisma as any).crewMessage.count({ where: { crewId } })).toBe(0);
  });
});

// A direct message is drawn on the sender's page before the server has it. The
// page was never told the real id, so an edit, a delete, a reaction or an
// answer to a message just sent did nothing, without a word (2026-12-29).
describe("ws handleCrewDm - a message you just sent is yours to change", () => {
  afterEach(async () => {
    if (users.length) {
      const mine = { in: users };
      await prisma.directMessage.deleteMany({ where: { OR: [{ fromId: mine }, { toId: mine }] } });
      await prisma.user.deleteMany({ where: { id: mine } }).catch(() => {});
    }
    users.length = 0;
  });

  /** Two people, and every frame each of them gets. */
  async function pair(over: any = {}) {
    const [a, b] = [await newUser("a"), await newUser("b")];
    const got: { to: string; frame: any }[] = [];
    const opts = () =>
      mkOpts({ dmDeliver: (to: string, frame: any) => got.push({ to, frame }), ...over });
    const say = (msg: any) => handleCrewDm({ user: { id: a, name: "A" } }, msg, opts());
    const to = (id: string, type: string) =>
      got.filter((g) => g.to === id && g.frame.type === type).map((g) => g.frame);
    return { a, b, say, to };
  }

  it("tells the sender the id the server gave it, which can then be edited and deleted", async () => {
    const { a, b, say, to } = await pair();
    await say({ type: "dm:send", toId: b, body: "helo", clientId: "drawn1" });
    const [sentBack] = to(a, "dm:sent");
    expect(sentBack.clientId).toBe("drawn1");
    expect(sentBack.message).toMatchObject({ fromId: a, toId: b, body: "helo" });
    expect(to(b, "dm:message")[0].message.id).toBe(sentBack.message.id);
    expect(to(b, "dm:sent")).toEqual([]);

    const msgId = sentBack.message.id;
    await say({ type: "dm:edit", msgId, body: "hello" });
    expect((await prisma.directMessage.findUnique({ where: { id: msgId } }))?.body).toBe("hello");
    expect(to(b, "dm:edited")[0]).toMatchObject({ msgId, body: "hello" });

    await say({ type: "dm:delete", msgId });
    expect(
      (await prisma.directMessage.findUnique({ where: { id: msgId } }))?.deletedAt,
    ).toBeTruthy();
  });

  it("says which message was refused, and why", async () => {
    const { a, b, say, to } = await pair({
      checkChatRateLimit: () => ({ ok: false, reason: "Slow down", retryInMs: 900 }),
    });
    await say({ type: "dm:send", toId: b, body: "x", clientId: "drawn2" });
    expect(sent).toEqual([
      { type: "dm:rejected", clientId: "drawn2", reason: "Slow down", retryInMs: 900 },
    ]);
    expect(to(a, "dm:sent")).toEqual([]);
    expect(await prisma.directMessage.count({ where: { fromId: a } })).toBe(0);
  });

  it("an edit it won't take is answered, not dropped", async () => {
    const { a, b, say } = await pair();
    const old = await prisma.directMessage.create({
      data: { fromId: a, toId: b, body: "old", createdAt: new Date(Date.now() - 16 * 60_000) },
      select: { id: true },
    });
    await say({ type: "dm:edit", msgId: old.id, body: "new" });
    expect(sent[0]).toMatchObject({ type: "dm:rejected", reason: expect.stringMatching(/15 min/) });
    await say({ type: "dm:edit", msgId: "an-id-the-server-never-had", body: "new" });
    expect(sent[0]).toMatchObject({ type: "dm:rejected", reason: expect.any(String) });
    expect((await prisma.directMessage.findUnique({ where: { id: old.id } }))?.body).toBe("old");
  });
});
