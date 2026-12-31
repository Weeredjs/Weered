import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prisma } from "../../src/lib/prisma";
import { buildTestApp, testAuthFromHeader, testToken } from "../helpers/buildTestApp";

// Who hears a room's name, what an app may renew, who may appeal, and the
// staff rooms' voice (hardening 2026-12-22).
const dir = vi.hoisted(() => {
  process.env.LIVEKIT_API_KEY = "itest-key";
  process.env.LIVEKIT_API_SECRET = "itest-secret-itest-secret-itest-secret";
  process.env.JWT_SECRET = "weered-integration-test-secret";
  return { path: "" };
});
import jwt from "jsonwebtoken";
import lobbyExtrasRoutes from "../../src/routes/lobbyExtras";
import supportRoutes from "../../src/routes/support";
import voiceRoutes from "../../src/routes/voice";
import wsTicketRoute, { ROLL_AFTER_S } from "../../src/routes/wsTicket";
import { appealPass } from "../../src/lib/banAppeal";
import { AUTH_COOKIE } from "../../src/lib/authCookie";
import { findLobbiesAndRooms } from "../../src/routes/lobbySearch";
import { mentionReaches } from "../../src/lib/mentionReach";
import { awardNotoriety } from "../../src/lib/notoriety";
import { roomsToName } from "../../src/lib/build/rooms";
import { runLobbyAutomations } from "../../src/lib/lobbyAutomations";
import { setRoomAccess } from "../../src/lib/officeRoomAccess";
import { makeEmptyRoom, rooms } from "../../src/lib/roomState";

const SECRET = "weered-integration-test-secret";
const stamp = `${Date.now()}${Math.floor(performance.now())}`;
let n = 0;
const users: string[] = [];
const lobbies: string[] = [];
async function person(over: any = {}) {
  const u = await prisma.user.create({
    data: { name: `p${++n}`, usernameKey: `itest_h22d_${n}_${stamp}`, ...over },
  });
  users.push(u.id);
  return u.id;
}
async function lobby(over: any = {}) {
  const id = `itest-h22d-${++n}-${stamp}`;
  await prisma.lobby.create({ data: { id, name: id, ...over } });
  lobbies.push(id);
  return id;
}
async function roomIn(lobbyId: string, name: string, over: any = {}) {
  const id = `itest-room-${++n}-${stamp}`;
  await prisma.room.create({ data: { id, name, lobbyId, ...over } });
  return id;
}
const join1 = (lobbyId: string, userId: string, roleLevel = 1) =>
  prisma.lobbyMember.create({ data: { lobbyId, userId, roleLevel, name: "" } });
const as = (id: string) => ({ authorization: `Bearer ${testToken(id)}` });

beforeAll(() => {
  dir.path = mkdtempSync(join(tmpdir(), "weered-h22d-"));
  process.env.ROOM_ACCESS_FILE = join(dir.path, "rooms.json");
});
afterAll(async () => {
  delete process.env.ROOM_ACCESS_FILE;
  rmSync(dir.path, { recursive: true, force: true, maxRetries: 5 });
  await prisma.banAppeal.deleteMany({ where: { userId: { in: users } } });
  await prisma.notorietyEvent.deleteMany({ where: { userId: { in: users } } });
  await prisma.notification.deleteMany({ where: { userId: { in: users } } });
  await prisma.room.deleteMany({ where: { lobbyId: { in: lobbies } } });
  await prisma.lobby.deleteMany({ where: { id: { in: lobbies } } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
  await prisma.$disconnect();
});

describe("a private room's name", () => {
  it("is told by the builders, search and alerts only to those invited", async () => {
    const owner = await person();
    const member = await person();
    const l = await lobby({ ownerId: owner });
    await join1(l, member);
    const open = await roomIn(l, `Open ${stamp}`);
    const secret = await roomIn(l, `Secret ${stamp}`);
    await roomIn(l, `Staff ${stamp}`, { minLevel: 3 });
    setRoomAccess(secret, { privacy: "private", ownerId: owner, allowed: [] } as any);

    const names = async (id: string, level: number) =>
      (await roomsToName({ user: { id, name: "" }, lobby: { id: l }, level })).map((r) => r.id);
    expect(await names(member, 1)).toEqual([open]);
    expect(await names(owner, 5)).toHaveLength(3);

    const found = async (viewer: string | null) =>
      (await findLobbiesAndRooms(`secret ${stamp}`, viewer ? { id: viewer } : null)).rooms.length;
    expect(await found(null)).toBe(0);
    expect(await found(member)).toBe(0);
    expect(await found(owner)).toBe(1);

    const app = await buildTestApp((a: any) =>
      lobbyExtrasRoutes(a, {
        authFromHeader: testAuthFromHeader,
        getGlobalRole: async () => "USER",
        canAccessStaff: () => false,
        lobbyAdminAccess: async (req: any) => {
          const user = testAuthFromHeader(req.headers.authorization)!;
          const row = await prisma.lobby.findUnique({ where: { id: l } });
          return { user, lobby: row, member: { roleLevel: 1 } };
        },
      } as any),
    );
    const watch = (roomId: string) =>
      app.inject({
        method: "POST",
        url: `/lobbies/${l}/alerts`,
        headers: as(member),
        payload: { roomId, threshold: 2 },
      });
    expect((await watch(secret)).statusCode).toBe(404);
    const made = await watch(open);
    expect(made.statusCode).toBe(200);

    // Gone from the lobby, they can still see and stop their own; no one else can.
    await prisma.lobbyMember.deleteMany({ where: { lobbyId: l, userId: member } });
    const mine = await app.inject({ url: `/lobbies/${l}/alerts`, headers: as(member) });
    expect(mine.json().alerts).toHaveLength(1);
    const stop = (id: string) =>
      app.inject({
        method: "DELETE",
        url: `/lobbies/${l}/alerts/${mine.json().alerts[0].id}`,
        headers: as(id),
      });
    expect((await stop(owner)).json().removed).toBe(0);
    expect((await stop(member)).json().removed).toBe(1);
    await app.close();
  });

  it("isn't sent out by an alert set while the room was open", async () => {
    const watcher = await person();
    const l = await lobby();
    await join1(l, watcher);
    const id = await roomIn(l, `Was open ${stamp}`);
    await prisma.lobbyAutomation.create({
      data: {
        lobbyId: l,
        kind: "alert",
        spec: { roomId: id, roomName: "Was open", threshold: 2 },
        createdById: watcher,
      },
    });
    const live: any = makeEmptyRoom(id);
    live.lobbyId = l;
    for (const u of ["a", "b", "c"]) live.users.set(u, { id: u });
    rooms.set(id, live);
    setRoomAccess(id, { privacy: "private", ownerId: "someone", allowed: [] } as any);
    try {
      await runLobbyAutomations();
      await new Promise((r) => setTimeout(r, 50));
      expect(await prisma.notification.count({ where: { userId: watcher } })).toBe(0);
    } finally {
      rooms.delete(id);
    }
  });
});

describe("a scheduled post", () => {
  it("is moved on before it goes out, so it can't go out twice", async () => {
    const l = await lobby();
    const row = await prisma.lobbyAutomation.create({
      data: {
        lobbyId: l,
        kind: "post",
        spec: {
          cadence: "daily",
          time: "09:00",
          tz: "UTC",
          days: [],
          message: "Reset",
          pingLevel: 0,
        },
        createdById: "x",
        nextRunAt: new Date(Date.now() - 1000),
      },
    });
    await runLobbyAutomations();
    const after = await prisma.lobbyAutomation.findUnique({ where: { id: row.id } });
    expect(+after!.nextRunAt!).toBeGreaterThan(Date.now());
    expect(after!.lastResult).toBe("posted");
    await runLobbyAutomations();
    expect(await prisma.roomMessage.count({ where: { roomId: l } })).toBe(1);
    await prisma.roomMessage.deleteMany({ where: { roomId: l } });
    rooms.delete(l);
  });
});

describe("an @mention", () => {
  it("leaves a kept room only for someone who could be there", async () => {
    const member = await person();
    const stranger = await person();
    const l = await lobby();
    await join1(l, member, 3);
    const room: any = makeEmptyRoom(`itest-m-${stamp}`);
    room.lobbyId = l;
    const to = (id: string) => mentionReaches(room.roomId, room, id);
    expect(await to(stranger)).toBe(true); // an open room: anyone
    room.minLevel = 3;
    expect(await to(stranger)).toBe(false);
    expect(await to(member)).toBe(true);
    room.minLevel = 0;
    room.locked = true;
    expect(await to(member)).toBe(false);
    room.users.set(member, { id: member });
    expect(await to(member)).toBe(true);
  });
});

describe("reputation for friends and crews", () => {
  it("stops after a few in a day", async () => {
    const u = await person();
    for (let i = 0; i < 6; i++) await awardNotoriety(u, "CREW_JOINED", `crew-${i}`);
    expect(await prisma.notorietyEvent.count({ where: { userId: u } })).toBe(3);
  });
});

describe("the staff rooms' voice", () => {
  it("is for whoever may read them", async () => {
    const member = await person();
    const staff = await person({ globalRole: "STAFF" });
    const app = await buildTestApp((a: any) =>
      voiceRoutes(a, {
        authFromHeader: testAuthFromHeader,
        rooms: new Map(),
        loadExistingRoom: async (id: string) => makeEmptyRoom(id),
        normalizeRoomId: (x: string) => x,
        isModOrOwner: () => false,
        awardNotoriety: async () => null,
        isOfficeStaff: async () => false,
      } as any),
    );
    const call = (id: string, roomId: string) =>
      app.inject({ method: "POST", url: "/voice/token", headers: as(id), payload: { roomId } });
    expect((await call(member, "@ops")).json().error).toBe("staff_only");
    expect((await call(member, `@admin-${await lobby()}`)).statusCode).toBe(403);
    expect((await call(staff, "@ops")).statusCode).toBe(200);
    await app.close();
  });
});

describe("POST /auth/renew", () => {
  const aged = (ageS: number, extra: any = {}) =>
    jwt.sign(
      { sub: "u1", name: "member", iat: Math.floor(Date.now() / 1000) - ageS, ...extra },
      SECRET,
      { expiresIn: "7d" },
    );
  it("gives an app a fresh token, and a browser page none", async () => {
    const app = await buildTestApp((a: any) =>
      wsTicketRoute(a, { authFromHeader: testAuthFromHeader, JWT_SECRET: SECRET }),
    );
    const ask = (headers: any) => app.inject({ method: "POST", url: "/auth/renew", headers });
    const old = aged(ROLL_AFTER_S + 60);
    const fresh: any = jwt.verify(
      (await ask({ authorization: `Bearer ${old}` })).json().token,
      SECRET,
    );
    expect(fresh).toMatchObject({ sub: "u1", name: "member" });
    expect(fresh.exp - fresh.iat).toBe(7 * 86400);

    const none = [
      aged(60),
      aged(ROLL_AFTER_S + 60, { guest: true }),
      aged(ROLL_AFTER_S + 60, { host: true }),
    ];
    for (const t of none)
      expect((await ask({ authorization: `Bearer ${t}` })).json()).toEqual({ ok: true });

    const page = await ask({ cookie: `${AUTH_COOKIE}=${old}` });
    expect(page.json()).toEqual({ ok: true });
    expect(String(page.headers["set-cookie"])).toContain("HttpOnly");
    expect((await ask({})).statusCode).toBe(401);
    await app.close();
  });
});

describe("appealing a ban", () => {
  it("works for someone with no password, from the refused sign-in", async () => {
    const app = await buildTestApp((a: any) =>
      supportRoutes(a, {
        authFromHeader: testAuthFromHeader,
        getGlobalRole: async () => "USER",
        canAccessStaff: () => false,
        globalAudit: async () => {},
      }),
    );
    const banned = await person({ banned: true, googleId: `g${stamp}` });
    const fine = await person();
    const reason = "I would like someone to look at this again, please.";
    const file = (pass: string) =>
      app.inject({ method: "POST", url: "/bans/appeal", payload: { pass, reason } });
    expect((await file(appealPass(banned))).statusCode).toBe(200);
    expect((await file(appealPass(banned))).statusCode).toBe(409);
    expect((await file(appealPass(fine))).statusCode).toBe(401);
    // A session is not a pass, and a pass is not a session.
    expect((await file(testToken(banned))).statusCode).toBe(400);
    expect(testAuthFromHeader(`Bearer ${appealPass(banned)}`)).toBeNull();
    await app.close();
  });
});
