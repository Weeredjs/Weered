import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// An office's meeting (2026-12-22): who may see its chat, whose place is kept
// when their connection drops, and who comes out of the call.
const FILE = path.join(os.tmpdir(), `office-seats-${process.pid}.json`);
process.env.MY_OFFICES_FILE = FILE;
const removed: string[] = [];
vi.mock("../../src/lib/livekitAdmin", async (real) => ({
  ...((await real()) as object),
  removeFromVoice: async (_room: string, user: string) => void removed.push(user),
}));
vi.mock("../../src/lib/prisma", () => {
  const model = new Proxy({}, { get: () => async () => null });
  return { prisma: new Proxy({}, { get: () => model }) };
});

const { saveOffice } = await import("../../src/lib/myOffice");
const seats = await import("../../src/lib/officeSeats");
const { officeNames } = await import("../../src/lib/officeRows");
const { keptWhenIdle } = await import("../../src/lib/roomKinds");
const { leaveRoom, makeEmptyRoom, officeDoorWant, rooms, settleOfficeDoor, lobbyLevelIn } =
  await import("../../src/lib/roomState");

const MINE = "my-0123456789ab";
const REVIEW = "mtg-eceb-office";
const office = { roomId: MINE, lobbyId: "commons", pinned: true, mode: "auto", text: "", at: 0 };
const setDoor = (door: "open" | "knock") => saveOffice("owner", { ...office, door } as any);

/** Seat someone the way doJoin does. */
function sit(roomId: string, id: string, guest = false) {
  const room = rooms.get(roomId) ?? makeEmptyRoom(roomId);
  rooms.set(roomId, room);
  if (seats.isVisitor(roomId, { id, isGuest: guest })) seats.visitorArrives(roomId, room, id);
  const ws: any = { user: { id, name: id, guest }, roomId, readyState: 1, send() {} };
  room.sockets.add(ws);
  room.users.set(id, { id, name: id, isGuest: guest } as any);
  return { ws, room };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-22T15:00:00Z"));
  rooms.clear();
  removed.length = 0;
  seats._resetSeats();
  setDoor("knock");
});
afterAll(() => {
  vi.useRealTimers();
  fs.rmSync(FILE, { force: true });
});
const later = (ms: number) => vi.advanceTimersByTimeAsync(ms);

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
    expect(keptWhenIdle("xY12ab", "commons")).toBe(false);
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
