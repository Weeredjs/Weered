import { beforeEach, describe, expect, it, vi } from "vitest";

// The sweep of who is in which call (lib/sessionSweep.ts). Leaving, and being
// kicked, put someone out of the call as they happen; this is for the page that
// dials back in on the pass it already had.
const h = vi.hoisted(() => {
  process.env.MY_OFFICES_FILE = `${process.env.TEMP || "/tmp"}/unit-cs-${process.pid}.json`;
  return {
    calls: [] as { roomId: string; userIds: string[] }[],
    out: [] as string[],
    roles: {} as Record<string, string>,
  };
});
vi.mock("../../src/lib/livekitAdmin", () => ({
  peopleInCalls: async () => h.calls,
  peopleInCall: async () => [],
  removeFromVoice: async (room: string, id: string) => void h.out.push(`${room}|${id}`),
  removeFromAllVoice: async () => {},
}));
vi.mock("../../src/lib/prisma", () => ({
  prisma: {
    user: {
      findMany: async ({ where }: any) =>
        where.OR ? [] : where.id.in.map((id: string) => ({ id, isGuest: id.startsWith("guest") })),
      findUnique: async ({ where }: any) => ({ globalRole: h.roles[where.id] || "USER" }),
    },
    roomBan: { findMany: async () => [] },
    lobbyBan: { findMany: async () => [] },
  },
}));

import { saveOffice } from "../../src/lib/myOffice";
import { makeEmptyRoom, rooms } from "../../src/lib/roomState";
import { sweepCalls } from "../../src/lib/sessionSweep";

const OFFICE = "my-00dd11ee22ff";
const DEN = "gaming-den";

beforeEach(async () => {
  h.calls = [];
  await sweepCalls(); // nobody seen before
  h.out = [];
  rooms.clear();
  for (const id of [OFFICE, DEN]) rooms.set(id, makeEmptyRoom(id));
  saveOffice("advisor", {
    roomId: OFFICE,
    lobbyId: "firm",
    pinned: true,
    mode: "auto",
    text: "",
    at: 0,
    door: "knock",
  } as any);
});

describe("who is put out of a call", () => {
  it("a client who left an office and dialled back in, on the second look", async () => {
    (rooms.get(OFFICE) as any).users.set("advisor", { id: "advisor" });
    h.calls = [{ roomId: OFFICE, userIds: ["advisor", "guest-1"] }];
    await sweepCalls();
    expect(h.out).toEqual([]);
    await sweepCalls();
    expect(h.out).toEqual([`${OFFICE}|guest-1`]);
  });

  it("not one whose page came back in between, nor the office's owner", async () => {
    h.calls = [{ roomId: OFFICE, userIds: ["advisor", "guest-1"] }];
    await sweepCalls();
    (rooms.get(OFFICE) as any).users.set("guest-1", { id: "guest-1", isGuest: true });
    await sweepCalls();
    await sweepCalls();
    expect(h.out).toEqual([]);
  });

  it("someone kicked from a room, at once, while the kick runs", async () => {
    const room: any = rooms.get(DEN);
    room.kickedUntil = new Map([
      ["loud", Date.now() + 60_000],
      ["served", Date.now() - 1],
    ]);
    h.calls = [{ roomId: DEN, userIds: ["loud", "served", "someone"] }];
    await sweepCalls();
    expect(h.out).toEqual([`${DEN}|loud`]);
  });
});
