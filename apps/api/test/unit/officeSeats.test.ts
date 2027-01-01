import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// An office's meeting (2026-12-22): who may see its chat, whose place is kept
// when their connection drops, and who comes out of the call.
const FILE = path.join(os.tmpdir(), `office-seats-${process.pid}.json`);
process.env.MY_OFFICES_FILE = FILE;
const removed: string[] = [];
let inCall: string[] = [];
vi.mock("../../src/lib/livekitAdmin", async (real) => ({
  ...((await real()) as object),
  removeFromVoice: async (_room: string, user: string) => void removed.push(user),
  peopleInCall: async () => inCall,
}));
vi.mock("../../src/lib/prisma", () => {
  const model = new Proxy({}, { get: () => async () => null });
  const user = new Proxy(
    {
      findMany: async (q: any) =>
        (q?.where?.id?.in || []).map((id: string) => ({ id, isGuest: id.startsWith("guest_") })),
    } as any,
    { get: (t, k) => t[k] ?? (async () => null) },
  );
  return { prisma: new Proxy({}, { get: (_t, k) => (k === "user" ? user : model) }) };
});

const { saveOffice } = await import("../../src/lib/myOffice");
const seats = await import("../../src/lib/officeSeats");
const { strayVisitors, visitorSitsDown } = await import("../../src/lib/officeVisit");
const { screenOf, setScreen } = await import("../../src/lib/arsenal");
const { roomCase, setRoomCase } = await import("../../src/lib/fathomRooms");
const { officeNames } = await import("../../src/lib/officeRows");
const { keptWhenIdle } = await import("../../src/lib/roomKinds");
const {
  leaveRoom,
  makeEmptyRoom,
  officeDoorWant,
  roomInUse,
  rooms,
  settleOfficeDoor,
  lobbyLevelIn,
} = await import("../../src/lib/roomState");

const MINE = "my-0123456789ab";
const REVIEW = "mtg-eceb-office";
const office = { roomId: MINE, lobbyId: "commons", pinned: true, mode: "auto", text: "", at: 0 };
const setDoor = (door: "open" | "knock") => saveOffice("owner", { ...office, door } as any);

/** Seat someone the way doJoin does. */
function sit(roomId: string, id: string, guest = false) {
  const room = rooms.get(roomId) ?? makeEmptyRoom(roomId);
  rooms.set(roomId, room);
  const got: any[] = [];
  const ws: any = { user: { id, name: id, guest }, roomId, readyState: 1, got };
  ws.send = (raw: string) => got.push(JSON.parse(raw));
  room.sockets.add(ws);
  visitorSitsDown(roomId, room, { id, isGuest: guest });
  room.users.set(id, { id, name: id, isGuest: guest } as any);
  return { ws, room };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-22T15:00:00Z"));
  rooms.clear();
  removed.length = 0;
  inCall = [];
  setScreen(MINE, null);
  setRoomCase(MINE, null);
  seats._resetSeats();
  setDoor("knock");
});
afterAll(() => {
  vi.useRealTimers();
  fs.rmSync(FILE, { force: true });
});
const later = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe("any other room with a door", () => {
  const SEATS = `${FILE}.seats`;
  const LOCKED = "r-locked";
  const back = (id: string) => seats.hasSeat(LOCKED, id);

  it("keeps a place for a dropped connection, not for someone who left", async () => {
    const a = sit(LOCKED, "ann");
    const b = sit(LOCKED, "bob");
    a.room.locked = true;
    leaveRoom(a.ws, "dropped");
    leaveRoom(b.ws);
    expect([back("ann"), back("bob")]).toEqual([true, false]);
    // They come back and then leave: their place goes at once.
    leaveRoom(sit(LOCKED, "ann").ws);
    expect(back("ann")).toBe(false);
    leaveRoom(sit(LOCKED, "ann").ws, "dropped");
    await later(61_000);
    expect(back("ann")).toBe(false);
    // Nobody is taken off its call for it: only an office's visitors are.
    expect(removed).toEqual([]);
  });

  it("an open room keeps none, and one with a password does", () => {
    const a = sit("r-open", "ann");
    leaveRoom(a.ws, "dropped");
    expect(seats.hasSeat("r-open", "ann")).toBe(false);
    const b = sit("r-pass", "ann");
    b.room.passwordHash = "$2a$10$x";
    leaveRoom(b.ws, "dropped");
    expect(seats.hasSeat("r-pass", "ann")).toBe(true);
  });

  it("a restart keeps them too, and not those of an open room", () => {
    sit(LOCKED, "ann").room.locked = true;
    sit(LOCKED, "operator");
    sit("r-open", "bob");
    seats.keepSeats(rooms as any, SEATS);
    seats._resetSeats();
    expect(seats.restoreSeats(SEATS)).toBe(1);
    expect([back("ann"), back("operator")]).toEqual([true, false]);
    expect(seats.hasSeat("r-open", "bob")).toBe(false);
  });

  it("is in use while someone waits at its door, so it isn't put away", () => {
    const room = makeEmptyRoom(LOCKED);
    expect(roomInUse(room)).toBe(false);
    room.pending.set("ann", new Set([{} as any]));
    expect(roomInUse(room)).toBe(true);
  });
});

describe("the chat a visitor is sent", () => {
  const say = (room: any, text: string) => room.msgs.push({ id: text, text, ts: Date.now() });
  const sees = (room: any, id: string) =>
    seats.chatFor(MINE, id, room.msgs as any[]).map((m: any) => m.id);

  it("starts with their own meeting; the owner keeps all of it", async () => {
    const { room } = sit(MINE, "owner");
    const first = sit(MINE, "client-1");
    say(room, "from-1");
    await later(1000);
    leaveRoom(first.ws);
    await later(60_000);
    sit(MINE, "client-2");
    say(room, "from-2");
    expect(sees(room, "client-2")).toEqual(["from-2"]);
    expect(sees(room, "owner")).toEqual(["from-1", "from-2"]);
  });

  it("is the whole meeting for someone who joins it partway or comes right back", async () => {
    const { room } = sit(MINE, "owner");
    const a = sit(MINE, "client-1");
    say(room, "one");
    await later(1000);
    sit(MINE, "colleague");
    expect(sees(room, "colleague")).toEqual(["one"]);
    leaveRoom(rooms.get(MINE)!.sockets.values().next().value as any);
    leaveRoom(a.ws, "dropped");
    await later(10_000);
    sit(MINE, "client-1");
    expect(sees(room, "client-1")).toEqual(["one"]);
  });

  it("is a new meeting when they come back hours later", async () => {
    const { room } = sit(MINE, "owner");
    const a = sit(MINE, "client-1");
    say(room, "morning");
    leaveRoom(a.ws);
    await later(3 * 3600_000);
    sit(MINE, "client-1");
    expect(sees(room, "client-1")).toEqual([]);
  });

  it("is left alone everywhere else", () => {
    const msgs = [{ id: "x", ts: 1 }];
    expect(seats.chatFor("some-room", "anyone", msgs)).toBe(msgs);
  });
});

describe("what the last meeting left in the room", () => {
  const file = (by: string) => ({
    fileId: "f".repeat(24),
    name: "Their plan.pdf",
    kind: "pdf" as const,
    byId: by,
    by,
    at: Date.now(),
  });
  const deck = () => ({
    caseId: "c1",
    client: "A client",
    audience: "client" as const,
    hostId: "owner",
    hostName: "owner",
    tenantId: "t1",
    at: Date.now(),
    paused: false,
  });
  const video = { mode: "youtube", url: "https://example.com/v" };

  it("is gone before the next client sees the room, with the owner still in", async () => {
    const host = sit(MINE, "owner");
    const a = sit(MINE, "client-1");
    await later(60_000);
    setScreen(MINE, file("client-1"));
    setRoomCase(MINE, deck());
    host.room.activeModule = { ...video, setAt: Date.now() };
    host.room.ytState = { videoId: "v", playing: true, position: 0, updatedAt: Date.now() };
    (host.room as any).qa = { open: true };
    await later(60_000);
    leaveRoom(a.ws);
    await later(5 * 60_000);
    // Still there for the owner, who may want another look.
    expect(screenOf(MINE)?.name).toBe("Their plan.pdf");
    host.ws.got.length = 0;
    const b = sit(MINE, "guest_pat", true);
    expect(screenOf(MINE)).toBeNull();
    expect(roomCase(MINE)).toBeNull();
    expect(host.room.activeModule).toBeNull();
    expect(host.room.ytState).toBeNull();
    expect((host.room as any).qa).toBeUndefined();
    // The owner's page is told too, and the new client's is never shown them.
    for (const ws of [host.ws, b.ws]) {
      const told = (type: string) => ws.got.find((m: any) => m.type === type);
      expect(told("arsenal:screen")).toMatchObject({ roomId: MINE, open: false });
      expect(told("module:state")).toMatchObject({ roomId: MINE, activeModule: null });
      expect(JSON.stringify(ws.got)).not.toContain("Their plan");
    }
  });

  it("but what the owner puts up between two meetings is for the next one", async () => {
    const host = sit(MINE, "owner");
    const a = sit(MINE, "client-1");
    await later(1000);
    leaveRoom(a.ws);
    await later(60_000);
    setScreen(MINE, file("owner"));
    setRoomCase(MINE, deck());
    host.room.activeModule = { ...video, setAt: Date.now() };
    await later(60_000);
    sit(MINE, "client-2");
    expect(screenOf(MINE)?.byId).toBe("owner");
    expect(roomCase(MINE)?.caseId).toBe("c1");
    expect(host.room.activeModule).toMatchObject(video);
  });

  it("and the first client of the day finds what was put up for them", async () => {
    sit(MINE, "owner");
    setScreen(MINE, file("owner"));
    await later(1000);
    sit(MINE, "client-1");
    expect(screenOf(MINE)?.byId).toBe("owner");
    // A second person in the same meeting changes nothing either.
    sit(MINE, "client-1b");
    expect(screenOf(MINE)?.byId).toBe("owner");
  });
});

describe("the next client, a moment after the last one's tab closed", () => {
  const say = (room: any, text: string) => room.msgs.push({ id: text, text, ts: Date.now() });
  const sees = (room: any, id: string) =>
    seats.chatFor(MINE, id, room.msgs as any[]).map((m: any) => m.id);

  it("starts a meeting of their own, and the last one's place is given up", async () => {
    const { room } = sit(MINE, "owner");
    const a = sit(MINE, "client-1");
    say(room, "from-1");
    setScreen(MINE, { fileId: "f", name: "n", kind: "pdf", byId: "x", by: "x", at: Date.now() });
    await later(1000);
    leaveRoom(a.ws, "dropped");
    await later(5_000);
    sit(MINE, "client-2");
    say(room, "from-2");
    expect(sees(room, "client-2")).toEqual(["from-2"]);
    expect(screenOf(MINE)).toBeNull();
    expect(seats.hasSeat(MINE, "client-1")).toBe(false);
    expect(removed).toEqual(["client-1"]);
  });

  it("is the same meeting when one of its own people comes back first", async () => {
    const { room } = sit(MINE, "owner");
    const a = sit(MINE, "client-1");
    const b = sit(MINE, "client-1b");
    say(room, "one");
    await later(1000);
    leaveRoom(a.ws, "dropped");
    leaveRoom(b.ws, "dropped");
    await later(5_000);
    sit(MINE, "client-1b");
    expect(sees(room, "client-1b")).toEqual(["one"]);
    expect(seats.hasSeat(MINE, "client-1")).toBe(true);
    expect(removed).toEqual([]);
  });
});

describe("who is in the office's call", () => {
  it("nobody who left is still in it when the next client sits down", async () => {
    sit(MINE, "owner");
    const a = sit(MINE, "client-1");
    await later(1000);
    leaveRoom(a.ws);
    removed.length = 0;
    inCall = ["owner", "client-1"]; // joined again on a pass that still worked
    sit(MINE, "client-2");
    await later(10);
    expect(removed).toEqual(["client-1"]);
  });

  it("the owner, whoever helps run it, the people in it and a kept place are left alone", async () => {
    const { room } = sit(MINE, "client-1");
    room.ownerId = "owner";
    room.mods.add("assistant");
    const g = sit(MINE, "guest_pat", true);
    leaveRoom(g.ws, "dropped");
    const all = ["owner", "assistant", "client-1", "guest_pat", "client-0"];
    expect(await strayVisitors(MINE, all)).toEqual(["client-0"]);
    // A consult room's visitors are its guests; any other room has none.
    sit(REVIEW, "eceb-host");
    expect(await strayVisitors(REVIEW, ["someone", "guest_x"])).toEqual(["guest_x"]);
    rooms.set("plain", makeEmptyRoom("plain"));
    expect(await strayVisitors("plain", ["guest_x"])).toEqual([]);
    expect(await strayVisitors("my-not-open-now", ["guest_x"])).toEqual([]);
  });
});

describe("a place in the meeting", () => {
  it("is kept a minute when the connection drops, and the door stays shut", async () => {
    setDoor("open");
    const { room } = sit(MINE, "owner");
    const g = sit(MINE, "guest_pat", true);
    await settleOfficeDoor(room);
    expect(room.locked).toBe(true);
    leaveRoom(g.ws, "dropped");
    await later(5_000);
    expect(room.locked).toBe(true);
    expect(seats.hasSeat(MINE, "guest_pat")).toBe(true);
    expect(removed).toEqual([]);
    // Back within the minute: still in the call when it runs out.
    sit(MINE, "guest_pat", true);
    await later(70_000);
    expect(removed).toEqual([]);
    expect(room.locked).toBe(true);
  });

  it("is given up if they don't come back: out of the call, and the door opens", async () => {
    setDoor("open");
    const { room } = sit(MINE, "owner");
    const g = sit(MINE, "guest_pat", true);
    await settleOfficeDoor(room);
    leaveRoom(g.ws, "dropped");
    await later(61_000);
    expect(seats.hasSeat(MINE, "guest_pat")).toBe(false);
    expect(removed).toEqual(["guest_pat"]);
    expect(room.locked).toBe(false);
  });

  it("goes at once with someone who leaves, and so does their call", async () => {
    sit(MINE, "owner");
    const c = sit(MINE, "client-1");
    leaveRoom(c.ws);
    expect(removed).toEqual(["client-1"]);
    expect(seats.hasSeat(MINE, "client-1")).toBe(false);
  });

  it("the owner is never taken out of their own call; the consult room works the same way", async () => {
    const o = sit(MINE, "owner");
    leaveRoom(o.ws);
    const h = sit(REVIEW, "eceb-host");
    leaveRoom(h.ws, "dropped");
    expect(removed).toEqual([]);
    const g = sit(REVIEW, "guest_pat", true);
    leaveRoom(g.ws, "dropped");
    expect(seats.hasSeat(REVIEW, "guest_pat")).toBe(true);
    await later(61_000);
    expect(removed).toEqual(["guest_pat"]);
  });
});

describe("the office door", () => {
  it("stays locked by hand until it empties", async () => {
    setDoor("open");
    const { room, ws } = sit(MINE, "owner");
    expect(officeDoorWant(MINE, room)).toBe(false);
    room.lockHeld = true;
    sit(MINE, "client-1");
    await settleOfficeDoor(room);
    expect(room.locked).toBe(true);
    for (const s of [...room.sockets]) leaveRoom(s as any);
    void ws;
    await later(10);
    expect(room.lockHeld).toBe(false);
    expect(room.locked).toBe(false);
  });

  it("gives its floor's moderators no rank inside", () => {
    const { room } = sit(MINE, "mod");
    room.lobbyId = "commons";
    (room.users.get("mod") as any).lobbyRoleLevel = 4;
    expect(lobbyLevelIn(room, "mod")).toBe(0);
    const other = makeEmptyRoom("other");
    other.lobbyId = "commons";
    other.users.set("mod", { id: "mod", lobbyRoleLevel: 4 } as any);
    expect(lobbyLevelIn(other, "mod")).toBe(4);
  });
});

describe("the office's room", () => {
  it("outlives an idle hour, as a lobby's chat does and a member's room doesn't", () => {
    expect(keptWhenIdle(MINE, "commons")).toBe(true);
    expect(keptWhenIdle("commons", "commons")).toBe(true);
    expect(keptWhenIdle("@admin-commons", null)).toBe(true);
    expect(keptWhenIdle("xY12ab", "gta")).toBe(false);
    expect(keptWhenIdle("xY12ab", null)).toBe(false);
  });

  it("is named for its owner, with a next choice when the floor has that name", () => {
    expect(officeNames("Sarah Chen", MINE).slice(0, 3)).toEqual([
      "Sarah's office",
      "Sarah C.'s office",
      "Sarah's office 2",
    ]);
    expect(officeNames("Sarah", MINE)[1]).toBe("Sarah's office 2");
    expect(officeNames("", MINE)[0]).toBe("My's office");
    expect(new Set(officeNames("Sarah Chen", MINE)).size).toBe(
      officeNames("Sarah Chen", MINE).length,
    );
  });
});
