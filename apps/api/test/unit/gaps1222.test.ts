import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

vi.mock("../../src/lib/prisma", () => ({
  prisma: new Proxy(
    {},
    {
      get: () =>
        new Proxy({}, { get: (_t, m) => async () => (m === "updateMany" ? { count: 0 } : null) }),
    },
  ),
}));
const calls = vi.hoisted(() => ({ answer: (_url: string): any => null }));
vi.mock("../../src/lib/fetchWithTimeout", () => ({
  fetchWithTimeout: async (url: string) => calls.answer(String(url)),
}));

import { addToBacklog, backlogOnJoin } from "../../src/lib/roomBacklog";
import { guestKeyFor, newVisit, visitByLink, visitOf } from "../../src/lib/guestVisit";
import { checkedLink, fathomCall, linkOf, seal } from "../../src/lib/fathomLink";
import { handleChat } from "../../src/sockets/messaging";
import { rooms } from "../../src/lib/roomState";

let dir = "";
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), "weered-gaps-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));

describe("a room's backlog", () => {
  const room = () => ({ msgs: [] as any[], pinnedMsgs: new Set<string>() });
  it("keeps the newest 200 and every pinned one, in order", () => {
    const r = room();
    for (let i = 0; i < 5; i++) addToBacklog(r, { id: `m${i}` });
    r.pinnedMsgs.add("m1").add("m3");
    for (let i = 5; i < 500; i++) addToBacklog(r, { id: `m${i}` });
    const ids = r.msgs.map((m) => m.id);
    expect(ids.slice(0, 2)).toEqual(["m1", "m3"]);
    expect(ids.slice(-1)).toEqual(["m499"]);
    expect(ids.length).toBeLessThanOrEqual(202);
    expect(new Set(ids).size).toBe(ids.length);
    r.pinnedMsgs.delete("m1");
    addToBacklog(r, { id: "last" });
    expect(r.msgs.some((m) => m.id === "m1")).toBe(false);
  });

  it("gives someone coming in the newest 80 and the pinned ones", () => {
    const r = room();
    for (let i = 0; i < 150; i++) addToBacklog(r, { id: `m${i}` });
    r.pinnedMsgs.add("m0");
    const got = backlogOnJoin(r, r.msgs).map((m) => m.id);
    expect(got).toHaveLength(81);
    expect([got[0], got[1], got[80]]).toEqual(["m0", "m70", "m149"]);
  });
});

describe("a guest's visit", () => {
  it("reads back from their key, and only from one of ours", () => {
    const v = newVisit("ckabc123");
    expect(visitOf(guestKeyFor(v))).toEqual(v);
    expect(visitOf(guestKeyFor(newVisit()))!.link).toBe("door");
    for (const k of ["guest_0123456789abcdef01234567", "alice", "", null])
      expect(visitOf(k)).toBe(null);
  });
  it("is one visit on a link made for one person, a new one on a link for many", () => {
    const inv = { id: "i1", token: "tok", createdBy: "u1", maxUses: 0 };
    expect(visitByLink(inv).visit).not.toBe(visitByLink(inv).visit);
    for (const mine of [
      { ...inv, createdBy: "floor:harbour" },
      { ...inv, note: "booking b_1", maxUses: 10 }, // from before they were marked
    ]) {
      expect(visitByLink(mine)).toEqual(visitByLink(mine));
      expect(visitByLink(mine).visit).not.toContain("tok");
    }
  });
});

describe("slow mode", () => {
  const say = async (body: string, sent: any[]) =>
    handleChat(
      { user: { id: "alice", name: "Alice" }, roomId: "slow1" },
      {
        type: "chat:send",
        roomId: "slow1",
        body,
      },
      {
        normalizeRoomId: (x: string) => x,
        loadExistingRoom: async (id: string) => rooms.get(id),
        rooms,
        send: (_ws: any, m: any) => sent.push(m),
        broadcast: () => {},
        isModOrOwner: () => false,
        checkUrlSpam: () => ({ ok: true }),
        checkChatRateLimit: () => ({ ok: true }),
        roleOf: () => "member",
        awardNotoriety: async () => null,
        resolveMentions: async () => [],
        createNotification: async () => {},
        getAI: async () => null,
        buildOperatorSystemPrompt: () => "",
      } as any,
    );
  it("starts the wait with a message that was posted, and lets only one through", async () => {
    const room: any = {
      roomId: "slow1",
      slowSec: 30,
      msgs: [],
      users: new Map([["alice", { id: "alice", name: "Alice" }]]),
      sockets: new Set(),
      banned: new Set(),
      muted: new Set(),
      mods: new Set(),
    };
    rooms.set("slow1", room);
    try {
      const sent: any[] = [];
      await say("x".repeat(4001), sent);
      expect(sent.at(-1).reason).toMatch(/too long/);
      sent.length = 0;
      await Promise.all([say("one", sent), say("two", sent), say("three", sent)]);
      expect(room.msgs.map((m: any) => m.body)).toEqual(["one"]);
      expect(sent.map((m) => m.reason).every((r) => /Slow mode/.test(r))).toBe(true);
      expect(sent).toHaveLength(2);
    } finally {
      rooms.delete("slow1");
    }
  });
});

describe("a member's Fathom link", () => {
  const reply = (status: number, body: any) => ({
    ok: status < 300,
    status,
    json: async () => body,
  });
  beforeEach(() => {
    process.env.FATHOM_LINKS_FILE = join(dir, "links.json");
    process.env.FATHOM_LINK_KEY = "ab".repeat(32);
  });
  afterEach(() => {
    delete process.env.FATHOM_LINKS_FILE;
    delete process.env.FATHOM_LINK_KEY;
  });
  const lapsed = () =>
    writeFileSync(
      join(dir, "links.json"),
      JSON.stringify({
        links: {
          u1: {
            fathomUserId: "f1",
            subscriber: true,
            refresh: seal("r"),
            access: seal("a"),
            accessExp: 0,
            checkedAt: 0,
          },
        },
      }),
    );

  it("outlives a Fathom that doesn't answer, and ends when Fathom says it has", async () => {
    lapsed();
    if (!linkOf("u1")) throw new Error("the store's shape changed: fix this test's lapsed()");
    for (const a of [
      null,
      reply(502, {}),
      reply(429, {}),
      reply(401, { error: "invalid_client" }),
    ]) {
      calls.answer = () => a;
      expect((await fathomCall("u1", "/x")).status).toBe(0);
      expect(await checkedLink("u1")).toBeTruthy();
    }
    calls.answer = () => reply(400, { error: "invalid_grant" });
    expect((await fathomCall("u1", "/x")).status).toBe(401);
    expect(linkOf("u1")).toBe(null);
  });
});
