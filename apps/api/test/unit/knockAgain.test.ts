import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/lib/prisma", () => ({ prisma: {} }));
import { knockQuietMs, mayRing, withdrawKnock } from "../../src/lib/knocks";
import { makeEmptyRoom, rooms } from "../../src/lib/roomState";

// A client knocks early, gives up, and comes back at the hour: that second
// knock rings the owner too. It stayed quiet for a quarter-hour, and the
// client's page said the owner had been told (2027-01-01).
const MIN = 60_000;
const T = Date.parse("2027-01-08T18:00:00Z");

function knockAndGo(roomId: string, who: string) {
  const room: any = rooms.get(roomId) ?? makeEmptyRoom(roomId);
  rooms.set(roomId, room);
  const ws: any = { user: { id: who }, pendingRoomId: roomId };
  room.pending.set(who, new Set([ws]));
  room.knocks.push({ userId: who, name: who, at: T });
  return { room, go: () => withdrawKnock(ws) };
}

describe("a second knock", () => {
  it("is quiet for a quarter-hour while the first still stands", () => {
    knockAndGo("my-0000000000aa", "pat");
    const quiet = knockQuietMs("my-0000000000aa", "pat");
    expect(quiet).toBe(15 * MIN);
    expect(mayRing("owner1", "pat", T, quiet)).toBe(true);
    expect(mayRing("owner1", "pat", T + 10 * MIN, quiet)).toBe(false);
  });

  it("rings again a couple of minutes after the first was taken back, once", () => {
    const { room, go } = knockAndGo("my-0000000000bb", "sam");
    expect(mayRing("owner2", "sam", T)).toBe(true);
    go();
    expect(room.knocks).toEqual([]);
    const quiet = knockQuietMs("my-0000000000bb", "sam");
    expect(mayRing("owner2", "sam", T + MIN, quiet)).toBe(false); // the same knock, as good as
    expect(mayRing("owner2", "sam", T + 3 * MIN, quiet)).toBe(true);
    expect(knockQuietMs("my-0000000000bb", "sam")).toBe(15 * MIN);
  });
});
