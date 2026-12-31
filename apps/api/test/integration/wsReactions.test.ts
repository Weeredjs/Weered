import { describe, it, expect, afterEach, afterAll } from "vitest";
import { handleReactionToggle } from "../../src/sockets/messaging";
import { fetchReactionsForTargets } from "../../src/lib/chatHelpers";
import { prisma } from "../../src/lib/prisma";

// DB-backed WS handler: same mock-socket harness as the unit WS tests, but run
// in the integration suite so prisma.reaction toggles hit the test DB.
let broadcasts: any[];
let sent: any[];
function mkRoom(roomId: string, msgId: string, uid: string) {
  return {
    roomId,
    banned: new Set<string>(),
    users: new Set<string>([uid]),
    msgs: [{ id: msgId }] as any[],
  };
}
function mkOpts(room: any) {
  broadcasts = [];
  sent = [];
  return {
    normalizeRoomId: (x: string) => x,
    loadExistingRoom: async () => room,
    send: (_ws: any, m: any) => sent.push(m),
    broadcast: (_r: any, m: any) => broadcasts.push(m),
  } as any;
}

const users: string[] = [];
const msgIds: string[] = [];
async function newUser() {
  const stamp = Date.now() + "_" + Math.floor(performance.now()) + Math.floor(Math.random() * 1e6);
  const u = await prisma.user.create({
    data: { usernameKey: "itest_rx_" + stamp, name: "rx" },
    select: { id: true },
  });
  users.push(u.id);
  return u.id;
}

describe("ws handleReactionToggle - emoji reactions (DB-backed)", () => {
  afterEach(async () => {
    if (msgIds.length)
      await prisma.reaction.deleteMany({ where: { targetId: { in: msgIds } } }).catch(() => {});
    if (users.length)
      await prisma.user.deleteMany({ where: { id: { in: users } } }).catch(() => {});
    msgIds.length = 0;
    users.length = 0;
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("toggles a reaction on then off, broadcasting each time", async () => {
    const uid = await newUser();
    const msgId = "rxmsg_" + Math.floor(Math.random() * 1e9);
    msgIds.push(msgId);
    const room = mkRoom("r1", msgId, uid);
    const ws = { user: { id: uid, name: "rx" } };

    await handleReactionToggle(
      ws,
      { type: "reaction:toggle", roomId: "r1", msgId, emoji: "🔥" },
      mkOpts(room),
    );
    expect(
      await prisma.reaction.count({ where: { targetId: msgId, userId: uid, emoji: "🔥" } }),
    ).toBe(1);
    expect(broadcasts.length).toBeGreaterThan(0);

    await handleReactionToggle(
      ws,
      { type: "reaction:toggle", roomId: "r1", msgId, emoji: "🔥" },
      mkOpts(room),
    );
    expect(
      await prisma.reaction.count({ where: { targetId: msgId, userId: uid, emoji: "🔥" } }),
    ).toBe(0);
  });

  it("ignores a banned user and an unknown message (no reaction written)", async () => {
    const uid = await newUser();
    const msgId = "rxmsg_" + Math.floor(Math.random() * 1e9);
    msgIds.push(msgId);
    const ws = { user: { id: uid, name: "rx" } };

    const banned = mkRoom("r1", msgId, uid);
    banned.banned.add(uid);
    await handleReactionToggle(
      ws,
      { type: "reaction:toggle", roomId: "r1", msgId, emoji: "👍" },
      mkOpts(banned),
    );
    expect(await prisma.reaction.count({ where: { targetId: msgId } })).toBe(0);

    // target message not in the room
    const empty = {
      roomId: "r1",
      banned: new Set<string>(),
      users: new Set<string>([uid]),
      msgs: [] as any[],
    };
    await handleReactionToggle(
      ws,
      { type: "reaction:toggle", roomId: "r1", msgId, emoji: "👍" },
      mkOpts(empty),
    );
    expect(await prisma.reaction.count({ where: { targetId: msgId } })).toBe(0);
  });

  it("takes only an emoji, and still counts text stored before that rule", async () => {
    const uid = await newUser();
    const msgId = "rxmsg_" + Math.floor(Math.random() * 1e9);
    msgIds.push(msgId);
    const room = mkRoom("r1", msgId, uid);
    const ws = { user: { id: uid, name: "rx" } };
    const react = (emoji: unknown) =>
      handleReactionToggle(
        ws,
        { type: "reaction:toggle", roomId: "r1", msgId, emoji },
        mkOpts(room),
      );

    for (const word of ["hello", "constructor", "__proto__", 7, { a: 1 }]) await react(word);
    expect(await prisma.reaction.count({ where: { targetId: msgId } })).toBe(0);

    const stored = { targetType: "ROOM_MESSAGE", targetId: msgId, userId: uid } as const;
    await prisma.reaction.create({ data: { ...stored, emoji: "__proto__" } });
    await react("👍");
    const want = [
      { emoji: "__proto__", count: 1, users: [uid] },
      { emoji: "👍", count: 1, users: [uid] },
    ];
    const byEmoji = (a: any, b: any) => a.emoji.localeCompare(b.emoji);
    expect([...broadcasts[0].reactions].sort(byEmoji)).toEqual([...want].sort(byEmoji));
    const read = await fetchReactionsForTargets("ROOM_MESSAGE", [msgId]);
    expect([...read[msgId]].sort(byEmoji)).toEqual([...want].sort(byEmoji));

    // And the next question to the database is still answered.
    expect(Object.keys(Object.prototype)).toEqual([]);
    expect(await prisma.user.count({ where: { id: uid } })).toBe(1);
  });
});
