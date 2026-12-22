import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { prisma } from "../../src/lib/prisma";
import { newOfficeRoomId, saveOffice, type MyOffice } from "../../src/lib/myOffice";
import { createOfficeRow, restoreOfficeRow, restoreOffices } from "../../src/lib/officeRows";
import { ensureRoomLoaded, rooms } from "../../src/lib/roomState";

// A member's office always has its room (2026-12-22): one whose row had gone
// used to come back blank, unlocked, and owned by whoever walked in first.
const FILE = path.join(os.tmpdir(), `office-rows-${process.pid}.json`);
const prev = process.env.MY_OFFICES_FILE;
const stamp = Date.now().toString(36);
const FLOOR = `itest-offices-${stamp}`;
const id: Record<string, string> = {};
const office = (roomId = newOfficeRoomId()): MyOffice => ({
  roomId,
  lobbyId: FLOOR,
  pinned: true,
  door: "knock",
  mode: "auto",
  text: "",
  at: 0,
});

beforeAll(async () => {
  process.env.MY_OFFICES_FILE = FILE;
  await prisma.lobby.create({ data: { id: FLOOR, name: "offices" } });
  for (const [k, name] of [
    ["a", "Sarah Chen"],
    ["b", "Sarah Cole"],
    ["c", "Sarah Cole"],
    ["gone", "Pat"],
  ] as const) {
    const u = await prisma.user.create({
      data: {
        usernameKey: `itest_office_${k}_${stamp}`,
        name,
        deletedAt: k === "gone" ? new Date() : null,
      },
      select: { id: true },
    });
    id[k] = u.id;
  }
});
afterAll(async () => {
  await prisma.room.deleteMany({ where: { lobbyId: FLOOR } }).catch(() => {});
  await prisma.lobby.deleteMany({ where: { id: FLOOR } }).catch(() => {});
  await prisma.user.deleteMany({ where: { id: { in: Object.values(id) } } }).catch(() => {});
  if (prev === undefined) delete process.env.MY_OFFICES_FILE;
  else process.env.MY_OFFICES_FILE = prev;
  fs.rmSync(FILE, { force: true });
  await prisma.$disconnect();
});

describe("a member's office room", () => {
  it("can be opened by three people of one first name on one floor", async () => {
    const names: string[] = [];
    for (const [k, full] of [
      ["a", "Sarah Chen"],
      ["b", "Sarah Cole"],
      ["c", "Sarah Cole"],
    ] as const) {
      const o = office();
      expect(await createOfficeRow(id[k], o, full)).toBe(true);
      saveOffice(id[k], o);
      const row = await prisma.room.findUnique({ where: { id: o.roomId } });
      expect(row).toMatchObject({ ownerId: id[k], lobbyId: FLOOR, locked: true });
      names.push(String(row?.name));
    }
    expect(names).toEqual(["Sarah's office", "Sarah C.'s office", "Sarah's office 2"]);
  });

  it("comes back as its owner's, shut, when its row has gone", async () => {
    const o = office();
    saveOffice(id.a, o);
    const room = await ensureRoomLoaded(o.roomId);
    expect(room.ownerId).toBe(id.a);
    expect(room.locked).toBe(true);
    expect(room.lobbyId).toBe(FLOOR);
    expect(await restoreOfficeRow(o.roomId)).toBe(false); // there now
    rooms.delete(o.roomId);
  });

  it("start-up puts back every missing one, but not a deleted account's", async () => {
    const mine = office();
    const theirs = office();
    saveOffice(id.b, mine);
    saveOffice(id.gone, theirs);
    expect(await restoreOffices()).toBe(1);
    expect(await prisma.room.count({ where: { id: mine.roomId } })).toBe(1);
    expect(await prisma.room.count({ where: { id: theirs.roomId } })).toBe(0);
  });
});
