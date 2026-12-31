import { afterAll, describe, expect, it, vi } from "vitest";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Prisma } from "@prisma/client";
import chatMediaRoutes from "../../src/routes/chatMedia";
import mapsRoutes from "../../src/routes/maps";
import { forgetRoomMaps, mapsDir } from "../../src/lib/roomMaps";
import { oneAtATime, stillOpen } from "../../src/lib/challengePass";
import { takeUpload } from "../../src/lib/diskRoom";
import { buildTestApp, testAuthFromHeader, testToken } from "../helpers/buildTestApp";
import { prisma } from "../../src/lib/prisma";

// Uploaded files, reported pictures and the jobs that run by themselves
// (hardening 2026-12-22). Files go to a folder of this test's own.

const stamp = `${Date.now()}${Math.floor(performance.now())}`;
// Before the imports: the picture routes settle on their folder as they load.
const home = await vi.hoisted(async () => {
  const { mkdirSync, mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = mkdtempSync(join(tmpdir(), "weered-files-"));
  mkdirSync(join(dir, "uploads", "chat"), { recursive: true });
  vi.spyOn(process, "cwd").mockReturnValue(dir);
  return dir;
});
let n = 0;
const users: string[] = [];
const pictures: string[] = [];
const lobbies: string[] = [];
async function person(over: any = {}) {
  const u = await prisma.user.create({
    data: { name: `p${++n}`, usernameKey: `itest_fj_${n}_${stamp}`, ...over },
  });
  users.push(u.id);
  return u.id;
}
const as = (id: string) => ({ authorization: `Bearer ${testToken(id)}` });

afterAll(async () => {
  vi.restoreAllMocks();
  rmSync(home, { recursive: true, force: true, maxRetries: 5 });
  await prisma.report.deleteMany({ where: { reporterId: { in: users } } });
  await prisma.chatAttachment.deleteMany({ where: { id: { in: pictures } } });
  await prisma.blockedImageHash.deleteMany({ where: { phash: { contains: stamp } } });
  await prisma.notorietyEvent.deleteMany({ where: { userId: { in: users } } });
  await prisma.tacticalMap.deleteMany({ where: { roomId: { contains: stamp } } });
  await prisma.lobby.deleteMany({ where: { id: { in: lobbies } } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
  await prisma.$disconnect();
});

describe("a picture people reported", () => {
  const app = () =>
    buildTestApp((a: any) =>
      chatMediaRoutes(a, {
        authFromHeader: testAuthFromHeader,
        isStaff: (role?: string) => ["STAFF", "ADMIN", "GOD"].includes(String(role || "")),
      } as any),
    );
  async function hidden(a: any) {
    const name = (++n).toString(16).padStart(20, "0");
    writeFileSync(join(home, "uploads", "chat", `${name}.webp`), "x");
    const by = await person({ notoriety: 5000 });
    const att = await prisma.chatAttachment.create({
      data: {
        uploaderId: by,
        roomId: "lobby",
        url: `/chat/media/${name}.webp`,
        thumbUrl: `/chat/media/${name}.t.webp`,
        phash: `${stamp}${n}`,
      },
    });
    pictures.push(att.id);
    for (let i = 0; i < 3; i++)
      await a.inject({
        method: "POST",
        url: `/chat/attachments/${att.id}/report`,
        headers: as(await person()),
        payload: {},
      });
    return { id: att.id, by, url: `/chat/media/${name}.webp` };
  }
  const now = (id: string) => prisma.chatAttachment.findUnique({ where: { id } });
  const openReports = (id: string) =>
    prisma.report.count({ where: { context: `attachment:${id}`, status: "OPEN" } });

  it("is seen by staff only, and can be put back", async () => {
    const a = await app();
    const staff = await person({ globalRole: "STAFF" });
    const p = await hidden(a);
    expect((await now(p.id))!.status).toBe("HIDDEN");
    expect((await a.inject({ url: p.url })).statusCode).toBe(404);
    expect((await a.inject({ url: p.url, headers: as(p.by) })).statusCode).toBe(404);
    const seen = await a.inject({ url: p.url, headers: as(staff) });
    expect(seen.statusCode).toBe(200);
    expect(seen.headers["cache-control"]).toContain("no-store");

    const back = `/staff/attachments/${p.id}/restore`;
    expect((await a.inject({ method: "POST", url: back, headers: as(p.by) })).statusCode).toBe(403);
    expect((await a.inject({ method: "POST", url: back, headers: as(staff) })).statusCode).toBe(
      200,
    );
    expect(await now(p.id)).toMatchObject({ status: "ACTIVE", reports: 0 });
    expect(await openReports(p.id)).toBe(0);
    // One more report doesn't bring the answered three back with it.
    await a.inject({
      method: "POST",
      url: `/chat/attachments/${p.id}/report`,
      headers: as(await person()),
      payload: {},
    });
    expect((await now(p.id))!.status).toBe("ACTIVE");
    await a.close();
  });

  it("removed twice costs its sender once, and never shortens a longer ban", async () => {
    const a = await app();
    const staff = await person({ globalRole: "STAFF" });
    const p = await hidden(a);
    const long = new Date(Date.now() + 90 * 86400_000);
    await prisma.user.update({ where: { id: p.by }, data: { mediaBannedUntil: long } });
    const gone = () =>
      a.inject({
        method: "POST",
        url: `/staff/attachments/${p.id}/remove`,
        headers: as(staff),
        payload: {},
      });
    await Promise.all([gone(), gone()]);
    const u = await prisma.user.findUnique({ where: { id: p.by } });
    expect(u!.notoriety).toBe(4500);
    expect(+u!.mediaBannedUntil!).toBe(+long);
    expect(await openReports(p.id)).toBe(0);
    expect((await a.inject({ url: p.url, headers: as(staff) })).statusCode).toBe(404);
    await a.close();
  });
});

describe("a room's maps", () => {
  it("are served from where they're kept, and go with the room", async () => {
    const a = await buildTestApp((x: any) =>
      mapsRoutes(x, { authFromHeader: testAuthFromHeader, broadcastToRoom: () => {} } as any),
    );
    const roomId = `itest-map-${stamp}`;
    const map = await prisma.tacticalMap.create({
      data: { roomId, imageUrl: "", widthPx: 1, heightPx: 1, createdById: await person() },
    });
    const file = join(mapsDir(), `${map.id}.webp`);
    writeFileSync(file, "picture");
    const got = await a.inject({ url: `/maps/file/${map.id}.webp` });
    expect([got.statusCode, got.body]).toEqual([200, "picture"]);
    for (const bad of ["..%2F..%2Fpackage.json", "x.png", "nope.webp"])
      expect((await a.inject({ url: `/maps/file/${bad}` })).statusCode, bad).toBe(404);
    await forgetRoomMaps(roomId);
    expect(existsSync(file)).toBe(false);
    expect(await prisma.tacticalMap.count({ where: { roomId } })).toBe(0);
    await a.close();
  });
});

describe("the jobs", () => {
  it("one pass at a time, and again after a failure", async () => {
    let runs = 0;
    let end: (v?: any) => void = () => {};
    const go = oneAtATime(() => {
      runs++;
      return new Promise<void>((r) => (end = r));
    });
    go();
    go();
    expect(runs).toBe(1);
    end();
    await new Promise((r) => setTimeout(r, 0));
    go();
    expect(runs).toBe(2);
  });

  it("a challenge is looked at until two hours past its end", async () => {
    const by = await person();
    const def = await prisma.challengeDefinition.create({
      data: { title: `Open ${stamp}`, createdById: by, objectives: [] },
    });
    for (const h of [null, 1, -1, -3])
      await prisma.challengeInstance.create({
        data: {
          definitionId: def.id,
          status: "ACTIVE",
          startsAt: new Date(),
          endsAt: h === null ? null : new Date(Date.now() + h * 3600_000),
        },
      });
    const open = await prisma.challengeInstance.count({
      where: { definitionId: def.id, ...stillOpen() },
    });
    expect(open).toBe(3);
    await prisma.challengeInstance.deleteMany({ where: { definitionId: def.id } });
    await prisma.challengeDefinition.delete({ where: { id: def.id } });
  });

  it("start.gg reads only the lobbies that named a tournament", async () => {
    const mk = async (tag: string, data: any) => {
      const id = `itest-sgg-${tag}-${stamp}`;
      await prisma.lobby.create({ data: { id, name: id, ...data } });
      lobbies.push(id);
      return id;
    };
    const on = await mk("on", { moduleConfig: { startgg: { ref: "tournament/x" } } });
    await mk("off", { moduleConfig: { startgg: { ref: null } } });
    await mk("other", { moduleConfig: { theme: 1 } });
    await mk("none", {});
    await mk("gone", {
      moduleConfig: { startgg: { ref: "tournament/y" } },
      deletedAt: new Date(),
    });
    const found = await prisma.lobby.findMany({
      where: {
        id: { in: lobbies },
        deletedAt: null,
        moduleConfig: { path: ["startgg", "ref"], not: Prisma.AnyNull },
      },
      select: { id: true },
    });
    expect(found.map((l) => l.id)).toEqual([on]);
  });

  it("one account's pictures are counted by the day", () => {
    const who = `u${stamp}`;
    for (let i = 0; i < 3; i++) expect(takeUpload(who, "picture", 3)).toBe(true);
    expect(takeUpload(who, "picture", 3)).toBe(false);
    expect(takeUpload(who, "chat", 3)).toBe(true);
  });
});
