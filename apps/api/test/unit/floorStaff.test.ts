import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Reply All's floors are firms' paid spaces: Weered's own staff roles reach
// them only for GOD and the accounts named in the environment (James
// 2026-12-21, after the 12-20 hardening pass).
vi.mock("../../src/lib/prisma", () => ({
  prisma: { room: { findUnique: vi.fn(async () => ({ lobbyId: "acme" })) } },
}));

const KEYS = [
  "OFFICE_COMMONS_LOBBY",
  "OFFICE_SUITES",
  "OFFICE_HOST_USER_IDS",
  "FLOOR_STAFF_USER_IDS",
] as const;
const kept: Record<string, string | undefined> = {};
beforeEach(() => {
  for (const k of KEYS) kept[k] = process.env[k];
  process.env.OFFICE_COMMONS_LOBBY = "commons";
  process.env.OFFICE_SUITES = "acme";
  process.env.OFFICE_HOST_USER_IDS = "host-1";
  process.env.FLOOR_STAFF_USER_IDS = "james";
});
afterEach(() => {
  for (const k of KEYS) {
    if (kept[k] === undefined) delete process.env[k];
    else process.env[k] = kept[k];
  }
});

const src = (p: string) => readFileSync(join(__dirname, "../..", p), "utf8");

describe("floorStaff and roleHere", () => {
  it("names GOD, the office hosts and the floor staff list", async () => {
    const { floorStaff } = await import("../../src/lib/floorStaff");
    expect(floorStaff("anyone", "GOD")).toBe(true);
    expect(floorStaff("host-1", "SUPPORT")).toBe(true);
    expect(floorStaff("james", "STAFF")).toBe(true);
    expect(floorStaff("hired-9", "STAFF")).toBe(false);
    expect(floorStaff(null, "STAFF")).toBe(false);
  });

  it("leaves a staff role alone off Reply All and takes it away on a floor", async () => {
    const { roleHere } = await import("../../src/lib/floorStaff");
    expect(roleHere("STAFF", "hired-9", "minecraft", "minecraft-r1")).toBe("STAFF");
    expect(roleHere("STAFF", "hired-9", "acme", "acme-r1")).toBe("USER");
    expect(roleHere("SUPPORT", "hired-9", null, "acme")).toBe("USER"); // the floor's own chat
    expect(roleHere("ADMIN", "hired-9", null, "mtg-eceb-office")).toBe("USER");
    expect(roleHere("STAFF", "james", "acme", "acme-r1")).toBe("STAFF");
    expect(roleHere("GOD", "anyone", "acme", "acme-r1")).toBe("GOD");
    expect(roleHere("USER", "hired-9", "acme", "acme-r1")).toBe("USER");
  });
});

describe("room powers on a floor", () => {
  const room = (lobbyId: string, roomId: string) =>
    ({ roomId, lobbyId, users: new Map(), mods: new Set(), ownerId: "firm-owner" }) as any;

  it("a hired staff account has no room powers on a floor; elsewhere it still does", async () => {
    const { isModOrOwner, rankIn } = await import("../../src/lib/roomState");
    expect(isModOrOwner(room("acme", "acme-r1"), "hired-9", "STAFF")).toBe(false);
    expect(rankIn(room("acme", "acme-r1"), "hired-9", "STAFF")).toBe(1);
    expect(isModOrOwner(room("minecraft", "mc-r1"), "hired-9", "STAFF")).toBe(true);
    expect(rankIn(room("minecraft", "mc-r1"), "hired-9", "STAFF")).toBe(5);
  });

  it("James's accounts and the floor's owner keep theirs", async () => {
    const { isModOrOwner, rankIn } = await import("../../src/lib/roomState");
    expect(isModOrOwner(room("acme", "acme-r1"), "james", "STAFF")).toBe(true);
    expect(rankIn(room("acme", "acme-r1"), "anyone", "GOD")).toBe(6);
    expect(isModOrOwner(room("acme", "acme-r1"), "firm-owner", "USER")).toBe(true);
  });

  it("the staff pages keep away from a floor's rooms", async () => {
    const { floorKeeps } = await import("../../src/lib/officeKeeps");
    expect(await floorKeeps("acme-r1", "hired-9", "STAFF")).toBe(true); // looked up: lobby acme
    expect(await floorKeeps("acme", "hired-9", "STAFF")).toBe(true);
    expect(await floorKeeps("acme-r1", "james", "STAFF")).toBe(false);
    expect(await floorKeeps("acme-r1", "god-1", "GOD")).toBe(false);
  });

  it("is wired into the admin gate, the staff routes and the sockets", () => {
    expect(src("src/index.ts")).toMatch(
      /const gr = roleHere\(await getGlobalRole\(u\.id\), u\.id, lobbyId\)/,
    );
    expect(src("src/routes/handover.ts")).toMatch(
      /roleHere\(await getGlobalRole\(u\.id\), u\.id, id\)/,
    );
    expect(src("src/routes/lobbyDelete.ts")).toMatch(
      /roleHere\(await getGlobalRole\(u\.id\), u\.id, lid\)/,
    );
    expect(src("src/routes/staff.ts")).toMatch(/clear-branding[\s\S]{0,400}roleHere\(/);
    expect(src("src/routes/guestJoin.ts")).toMatch(/roleHere\(maker\?\.globalRole/);
    expect(src("src/lib/invitePower.ts")).toMatch(/roleHere\(/);
    expect(src("src/sockets/roomRecording.ts")).toMatch(/STAFF\.includes\(roleHere\(/);
  });
});
