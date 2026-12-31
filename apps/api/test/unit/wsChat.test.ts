import { afterEach, describe, it, expect, beforeEach, vi } from "vitest";
import { handleChat } from "../../src/sockets/messaging";

// WS-handler test harness: the extracted handlers take (ws, msg, opts), so we
// drive them with a mock socket + capture the frames they emit via the `send`
// and `broadcast` opts. The pin/typing/ban/mute/spam/rate paths return before
// any DB write, so these are pure (no DB).

type Frame = { ws: any; payload: any };
let sent: Frame[];
let broadcasts: any[];
let rooms: Map<string, any>;

function mkRoom(roomId: string) {
  return {
    roomId,
    lobbyId: null,
    users: new Map<string, any>(),
    banned: new Set<string>(),
    muted: new Set<string>(),
    msgs: [] as any[],
  };
}
function mkWs(userId: string, roomId: string, globalRole?: string) {
  return { user: { id: userId, name: "u_" + userId, globalRole }, roomId };
}
function baseOpts(over: any = {}) {
  return {
    normalizeRoomId: (x: string) => x,
    loadExistingRoom: async (id: string) => rooms.get(id) ?? null,
    rooms,
    send: (ws: any, payload: any) => sent.push({ ws, payload }),
    broadcast: (_room: any, payload: any) => broadcasts.push(payload),
    isModOrOwner: () => false,
    checkUrlSpam: () => ({ ok: true }),
    checkChatRateLimit: () => ({ ok: true }),
    roleOf: () => "MEMBER",
    awardNotoriety: async () => null,
    resolveMentions: async () => [],
    createNotification: async () => {},
    getAI: async () => null,
    buildOperatorSystemPrompt: () => "",
    ...over,
  } as any;
}

beforeEach(() => {
  sent = [];
  broadcasts = [];
  rooms = new Map();
});

describe("@operator while the AI is resting", () => {
  it("says so to the one who asked, and takes nothing from their questions", async () => {
    const room = mkRoom("r1");
    room.users.set("alice", { id: "alice", name: "alice" });
    Object.assign(room, { banned: new Set(), muted: new Set() });
    rooms.set("r1", room);
    const opts = baseOpts();
    const say = () =>
      handleChat(
        mkWs("alice", "r1"),
        { type: "chat:send", roomId: "r1", body: "@operator hello?" },
        opts,
      );
    for (let i = 0; i < 31; i++) await say();
    const told = sent
      .filter((f) => f.payload.type === "chat:rejected")
      .map((f) => f.payload.reason);
    expect(told).toHaveLength(31);
    expect(new Set(told)).toEqual(new Set(["The Operator is resting right now. Try again later."]));
  });
});

describe("asking the AI when no answer comes", () => {
  afterEach(() => void vi.unstubAllEnvs());
  const refuses = async () => {
    throw new Error("credit balance is too low");
  };
  const says = (text: string) => async () => ({ content: text ? [{ type: "text", text }] : [] });
  const told = async (lobbyId: string | null, body: string, create: () => Promise<any>) => {
    const room = { ...mkRoom("r1"), lobbyId };
    room.users.set("alice", { id: "alice", name: "alice" });
    rooms.set("r1", room);
    sent = [];
    broadcasts = [];
    const opts = baseOpts({ getAI: async () => ({ messages: { create } }) });
    await handleChat(mkWs("alice", "r1"), { type: "chat:send", roomId: "r1", body }, opts);
    await new Promise((r) => setTimeout(r, 20));
    return sent.filter((f) => f.payload.type === "chat:rejected").map((f) => f.payload.reason);
  };

  it("the Operator says so to the one who asked", async () => {
    expect(await told(null, "@operator hello?", refuses)).toEqual([
      "The Operator couldn't answer just now. Try again in a moment.",
    ]);
    expect(await told(null, "@operator hello?", says(""))).toEqual([
      "The Operator couldn't answer just now. Try again in a moment.",
    ]);
    expect(await told(null, "@operator hello?", says("Hey."))).toEqual([]);
    expect(broadcasts.at(-1).msg.body).toBe("Hey.");
  });

  it("so does Fathom on a floor, for an empty answer too", async () => {
    vi.stubEnv("OFFICE_COMMONS_LOBBY", "commons");
    const line = "Fathom couldn't answer just now. Try again in a moment.";
    expect(await told("commons", "@fathom what is pooling?", refuses)).toEqual([line]);
    expect(await told("commons", "@fathom what is pooling?", says(""))).toEqual([line]);
    expect(await told("commons", "@fathom what is pooling?", says("It's shared."))).toEqual([]);
  });
});

describe("ws handleChat - typing + pin gates", () => {
  it("chat:typing broadcasts to the room when the user is a member", async () => {
    const room = mkRoom("r1");
    room.users.set("alice", {});
    rooms.set("r1", room);
    await handleChat(mkWs("alice", "r1"), { type: "chat:typing" }, baseOpts());
    expect(broadcasts.find((b) => b.type === "chat:typing")?.user.id).toBe("alice");
  });

  it("chat:typing is silent for a non-member", async () => {
    const room = mkRoom("r1");
    rooms.set("r1", room); // alice NOT in room.users
    await handleChat(mkWs("alice", "r1"), { type: "chat:typing" }, baseOpts());
    expect(broadcasts.length).toBe(0);
  });

  it("chat:pin is rejected for a non-mod (no broadcast)", async () => {
    const room = mkRoom("r1");
    rooms.set("r1", room);
    await handleChat(
      mkWs("alice", "r1"),
      { type: "chat:pin", msgId: "m1" },
      baseOpts({ isModOrOwner: () => false }),
    );
    expect(broadcasts.length).toBe(0);
    expect((room as any).pinnedMsgs?.has?.("m1")).toBeFalsy();
  });

  it("chat:pin by a mod pins the message + broadcasts chat:pins", async () => {
    const room = mkRoom("r1");
    room.msgs.push({ id: "m1" });
    rooms.set("r1", room);
    await handleChat(
      mkWs("mod", "r1", "ADMIN"),
      { type: "chat:pin", msgId: "m1" },
      baseOpts({ isModOrOwner: () => true }),
    );
    expect((room as any).pinnedMsgs.has("m1")).toBe(true);
    expect(broadcasts.find((b) => b.type === "chat:pins")?.pinned).toContain("m1");
    // The room itself stays unpinned: message pins have their own field.
    expect((room as any).pinned).toBeFalsy();
  });

  it("chat:pin in a pinned room pins the message (it used to throw)", async () => {
    const room = mkRoom("r1");
    (room as any).pinned = true;
    room.msgs.push({ id: "m1" });
    rooms.set("r1", room);
    await handleChat(
      mkWs("mod", "r1", "ADMIN"),
      { type: "chat:pin", msgId: "m1" },
      baseOpts({ isModOrOwner: () => true }),
    );
    expect((room as any).pinnedMsgs.has("m1")).toBe(true);
    expect((room as any).pinned).toBe(true);
  });

  it("chat:pin takes only a message that's there", async () => {
    const room = mkRoom("r1");
    room.msgs.push({ id: "gone", deletedAt: 1 });
    rooms.set("r1", room);
    await handleChat(
      mkWs("mod", "r1", "ADMIN"),
      { type: "chat:pin", msgId: "gone" },
      baseOpts({ isModOrOwner: () => true }),
    );
    expect(sent.find((f) => f.payload.type === "chat:pin:error")).toBeTruthy();
    expect((room as any).pinnedMsgs.size).toBe(0);
  });

  it("chat:pin enforces the 10-pin cap", async () => {
    const room = mkRoom("r1");
    (room as any).pinnedMsgs = new Set(["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"]);
    rooms.set("r1", room);
    await handleChat(
      mkWs("mod", "r1", "ADMIN"),
      { type: "chat:pin", msgId: "k" },
      baseOpts({ isModOrOwner: () => true }),
    );
    expect(sent.find((f) => f.payload.type === "chat:pin:error")).toBeTruthy();
    expect((room as any).pinnedMsgs.has("k")).toBe(false);
  });
});

describe("ws handleChat - chat:send guards (pre-DB)", () => {
  function roomWithMember(uid: string) {
    const room = mkRoom("r1");
    room.users.set(uid, {});
    rooms.set("r1", room);
    return room;
  }

  it("drops a message from a banned user (no broadcast)", async () => {
    const room = roomWithMember("alice");
    room.banned.add("alice");
    await handleChat(
      mkWs("alice", "r1"),
      { type: "chat:send", roomId: "r1", body: "hi" },
      baseOpts(),
    );
    expect(broadcasts.length).toBe(0);
    expect(sent.length).toBe(0);
  });

  it("drops a message from a muted user (no broadcast)", async () => {
    const room = roomWithMember("alice");
    room.muted.add("alice");
    await handleChat(
      mkWs("alice", "r1"),
      { type: "chat:send", roomId: "r1", body: "hi" },
      baseOpts(),
    );
    expect(broadcasts.length).toBe(0);
  });

  it("rejects URL spam with chat:rejected", async () => {
    roomWithMember("alice");
    await handleChat(
      mkWs("alice", "r1"),
      { type: "chat:send", roomId: "r1", body: "buy now http://x" },
      baseOpts({ checkUrlSpam: () => ({ ok: false, reason: "no_links" }) }),
    );
    const rej = sent.find((f) => f.payload.type === "chat:rejected");
    expect(rej?.payload.reason).toBe("no_links");
  });

  it("rejects when rate-limited with chat:rejected + retryInMs", async () => {
    roomWithMember("alice");
    await handleChat(
      mkWs("alice", "r1"),
      { type: "chat:send", roomId: "r1", body: "spam" },
      baseOpts({ checkChatRateLimit: () => ({ ok: false, reason: "slow_down", retryInMs: 5000 }) }),
    );
    const rej = sent.find((f) => f.payload.type === "chat:rejected");
    expect(rej?.payload.reason).toBe("slow_down");
    expect(rej?.payload.retryInMs).toBe(5000);
  });
});
