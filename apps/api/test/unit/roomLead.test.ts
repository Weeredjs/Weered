import { beforeEach, describe, expect, it, vi } from "vitest";

// The office host takes everyone to a floor (sockets/roomMod.ts room:lead,
// James 2026-12-05). Floors, office rooms and the database are stood in for.
vi.mock("../../src/lib/officeRooms", () => ({
  isOfficeRoom: (id: string) => id.startsWith("eceb-office"),
}));
vi.mock("../../src/lib/officeFloors", () => ({
  isOfficeFloor: (id: string) => id === "atlasyork" || id === "commons",
}));
vi.mock("../../src/lib/prisma", () => ({
  prisma: {
    lobby: {
      findFirst: async ({ where }: any) =>
        where.id === "atlasyork" ? { name: "Atlas York Insurance" } : { name: "The Commons" },
    },
    room: {
      findMany: async ({ where }: any) =>
        where.lobbyId === "atlasyork"
          ? [
              { id: "frnt01", name: "Front Room" },
              { id: "brd001", name: "Boardroom" },
            ]
          : [],
    },
  },
}));

const { handleRoomMod } = await import("../../src/sockets/roomMod");

let broadcasts: any[];
const room = { roomId: "eceb-office", users: new Map(), mods: new Set(), banned: new Set() };
const ctx = (over: any = {}) => ({
  room,
  roomId: "eceb-office",
  actorId: "host",
  actorName: "James",
  actorIsMod: true,
  actorIsOwner: true,
  ...over,
});
const opts = {
  publishState: () => {},
  broadcast: (_r: any, m: any) => broadcasts.push(m),
  persistRoomBasics: async () => {},
  audit: () => {},
  removeKnock: () => {},
  removePending: () => {},
  doJoin: async () => {},
  send: () => {},
  getGlobalRole: async () => "USER",
  canAccessStaff: () => false,
  findSocketsByUser: () => [],
  isOwner: () => true,
  rooms: new Map(),
  wss: { clients: new Set() },
} as any;

beforeEach(() => {
  broadcasts = [];
});

describe("taking everyone in the office to a floor", () => {
  it("tells the room to go to the floor's Boardroom", async () => {
    await handleRoomMod({}, { type: "room:lead", lobby: "atlasyork" }, ctx(), opts);
    expect(broadcasts).toEqual([
      {
        type: "room:lead",
        roomId: "eceb-office",
        lobby: "atlasyork",
        room: "brd001",
        roomName: "Boardroom",
        lobbyName: "Atlas York Insurance",
        by: "James",
      },
    ]);
  });

  it("goes to the lobby itself when the floor has no Boardroom", async () => {
    await handleRoomMod({}, { type: "room:lead", lobby: "commons" }, ctx(), opts);
    expect(broadcasts[0]).toMatchObject({ lobby: "commons", room: "" });
  });

  it("is the host's alone, from the office, to a floor", async () => {
    await handleRoomMod(
      {},
      { type: "room:lead", lobby: "atlasyork" },
      ctx({ actorIsMod: false }),
      opts,
    );
    await handleRoomMod(
      {},
      { type: "room:lead", lobby: "atlasyork" },
      ctx({ roomId: "eceb-office-foyer" }),
      opts,
    );
    await handleRoomMod(
      {},
      { type: "room:lead", lobby: "atlasyork" },
      ctx({ roomId: "lobby" }),
      opts,
    );
    await handleRoomMod({}, { type: "room:lead", lobby: "destiny2" }, ctx(), opts);
    expect(broadcasts).toEqual([]);
  });
});
