import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { lastMessageMap } from "../../src/lib/roomRecency";
import { prisma } from "../../src/lib/prisma";

// "Active 2h ago" beside each room: the newest line in each, and nothing for a
// room nobody has spoken in.
const stamp = Date.now().toString(36);
const [A, B, QUIET] = ["a", "b", "q"].map((k) => `itest-rec-${k}-${stamp}`);
const at = (h: number) => new Date(Date.UTC(2027, 0, 1, h));

beforeAll(async () => {
  await prisma.room.createMany({ data: [A, B, QUIET].map((id) => ({ id, name: id })) });
  await prisma.roomMessage.createMany({
    data: [
      [A, 3],
      [A, 9],
      [A, 5],
      [B, 1],
    ].map(([roomId, h]) => ({
      id: `${roomId}-${h}`,
      roomId: String(roomId),
      userId: "u",
      body: "hi",
      ts: at(Number(h)),
    })),
  });
});
afterAll(async () => {
  await prisma.roomMessage.deleteMany({ where: { roomId: { in: [A, B] } } });
  await prisma.room.deleteMany({ where: { id: { in: [A, B, QUIET] } } });
  await prisma.$disconnect();
});

it("finds the newest line in each room", async () => {
  expect(await lastMessageMap([A, B, QUIET])).toEqual(
    new Map([
      [A, at(9)],
      [B, at(1)],
    ]),
  );
  expect(await lastMessageMap([])).toEqual(new Map());
});

it("is left off when it can't be read", async () => {
  const down = vi.spyOn(prisma, "$queryRaw").mockRejectedValue(new Error("down") as never);
  expect(await lastMessageMap([A])).toEqual(new Map());
  down.mockRestore();
});
