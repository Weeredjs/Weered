import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import jwt from "jsonwebtoken";

// Whose a lobby's rooms are. The clean-up of empty rooms erases a member's with
// its chat, and keeps the lobby's: the ones its moderators made, even once they
// aren't moderators, and every room on a Reply All floor.
const stamp = `${Date.now().toString(36)}${process.pid}`;
const CLUB = `itest-lr-club-${stamp}`;
const OPEN = `itest-lr-open-${stamp}`; // owned by nobody
const FIRM = `itest-lr-firm-${stamp}`;
process.env.OFFICE_SUITES = `${FIRM}:brokerage`;
process.env.OFFICE_FLOORS_FILE = `${process.env.TEMP || "/tmp"}/itest-lr-${process.pid}.json`;

import lobbiesRoutes from "../../src/routes/lobbies";
import roomsRoutes from "../../src/routes/rooms";
import staffRoutes from "../../src/routes/staff";
import { giveRooms, staysWhenIdle, stoppedRunning } from "../../src/lib/lobbyRooms";
import { newRoomRefusal } from "../../src/lib/newRooms";
import { canInvite } from "../../src/lib/invitePower";
import { forgetLobbyBan } from "../../src/lib/lobbyBanCache";
import { isModOrOwner, makeEmptyRoom, rooms } from "../../src/lib/roomState";
import { prisma } from "../../src/lib/prisma";
import { buildTestApp, testAuthFromHeader, testToken } from "../helpers/buildTestApp";

const ids: Record<string, string> = {};
const roleOf: Record<string, string> = {};
let app: any;
const as = (who: string) => ({ authorization: `Bearer ${testToken(ids[who])}` });
const call = (method: string, url: string, who: string, payload?: object) =>
  app.inject({ method, url, headers: as(who), ...(payload ? { payload } : {}) });
const ownerOf = async (id: string) => (await prisma.room.findUnique({ where: { id } }))?.ownerId;

/** A room someone made, on file and open right now. */
async function made(id: string, lobbyId: string, by: string) {
  await prisma.room.create({ data: { id, name: id, lobbyId, ownerId: ids[by] } });
  rooms.set(id, Object.assign(makeEmptyRoom(id), { lobbyId, ownerId: ids[by], name: id }) as any);
  return id;
}
const rank = (who: string, roleLevel: number, lobbyId = CLUB) =>
  prisma.lobbyMember.upsert({
    where: { lobbyId_userId: { lobbyId, userId: ids[who] } },
    update: { roleLevel },
    create: { lobbyId, userId: ids[who], name: who, roleLevel },
  });

beforeAll(async () => {
  for (const k of ["owner", "mod", "member", "staff"]) {
    ids[k] = (
      await prisma.user.create({
        data: {
          usernameKey: `itest_lr_${k}_${stamp}`,
          name: k,
          globalRole: k === "staff" ? "STAFF" : "USER",
        },
        select: { id: true },
      })
    ).id;
    roleOf[ids[k]] = k === "staff" ? "STAFF" : "USER";
  }
  const old = new Date(Date.now() - 7 * 86400_000);
  for (const [id, ownerId] of [
    [CLUB, ids.owner],
    [OPEN, null],
    [FIRM, ids.owner],
  ] as const)
    await prisma.lobby.create({ data: { id, name: id, ownerId, createdAt: old } });
  const some = {
    authFromHeader: testAuthFromHeader,
    getGlobalRole: async (id: string) => roleOf[id] ?? "USER",
    canAccessStaff: (r: string | null) => r === "STAFF",
    canAssignRoles: (r: string | null) => r === "STAFF",
    globalAudit: async () => {},
    audit: () => {},
    broadcast: () => {},
    isModOrOwner,
    rooms,
    lobbyAdminAccess: async (req: any) => ({
      user: { id: ids.owner, name: "owner" },
      lobby: await prisma.lobby.findUnique({ where: { id: req.params.id } }),
      member: { roleLevel: 5, userId: ids.owner, name: "owner" },
      overrideRole: null,
    }),
    verifyToken: (t: string) => {
      const d: any = jwt.decode(t);
      return d?.sub ? { id: String(d.sub), name: "x" } : null;
    },
    ensureRoomLoaded: async (id: string) => rooms.get(id) ?? makeEmptyRoom(id),
    normalizeRoomId: (x: string) => x,
    buildStatePayload: () => ({}),
    send: () => {},
    shortRoomId: () => Math.random().toString(36).slice(2, 8).padEnd(6, "x"),
  };
  const opts: any = new Proxy(some as any, {
    get: (t, p: string) => (p in t ? t[p] : () => Promise.resolve()),
  });
  app = await buildTestApp(async (a: any) => {
    await lobbiesRoutes(a, opts);
    await roomsRoutes(a, opts);
    await staffRoutes(a, opts);
  });
});
beforeEach(async () => {
  rooms.clear();
  await prisma.room.deleteMany({ where: { lobbyId: { in: [CLUB, OPEN, FIRM] } } });
  await prisma.lobbyBan.deleteMany({ where: { lobbyId: { in: [CLUB, FIRM] } } });
  for (const k of ["mod", "member"]) forgetLobbyBan(CLUB, ids[k]);
  await rank("owner", 5);
  await rank("mod", 3);
  await rank("member", 1);
});
afterAll(async () => {
  await app?.close();
  rooms.clear();
  const all = [CLUB, OPEN, FIRM];
  await prisma.room.deleteMany({ where: { lobbyId: { in: all } } }).catch(() => {});
  await prisma.lobby.deleteMany({ where: { id: { in: all } } }).catch(() => {});
  await prisma.user.deleteMany({ where: { id: { in: Object.values(ids) } } }).catch(() => {});
  await prisma.$disconnect();
});

describe("a room a moderator made, once they aren't one", () => {
  for (const [how, act] of [
    [
      "demoted",
      () =>
        call("POST", `/lobbies/${CLUB}/admin/members/${ids.mod}/role`, "owner", { roleLevel: 1 }),
    ],
    ["removed", () => call("POST", `/lobbies/${CLUB}/admin/members/${ids.mod}/kick`, "owner", {})],
    ["banned", () => call("POST", `/lobbies/${CLUB}/admin/members/${ids.mod}/ban`, "owner", {})],
    ["gone by themselves", () => call("POST", `/lobbies/${CLUB}/leave`, "mod", {})],
  ] as const)
    it(`${how}: it's the owner's, and stays`, async () => {
      const id = await made(`lr-a-${stamp}`, CLUB, "mod");
      const office = await made("my-0a1b2c3d4e5f", CLUB, "mod");
      expect(await staysWhenIdle(id, { lobbyId: CLUB, ownerId: ids.mod })).toBe(true);
      const r = await act();
      expect(r.statusCode, r.body).toBe(200);
      expect(await ownerOf(id)).toBe(ids.owner);
      expect(rooms.get(id)!.ownerId).toBe(ids.owner);
      expect(await staysWhenIdle(id, rooms.get(id)! as any)).toBe(true);
      expect(await ownerOf(office)).toBe(ids.mod); // theirs, wherever it stands
    });

  it("still a moderator at a lower rank: nothing moves", async () => {
    await rank("mod", 4);
    const id = await made(`lr-b-${stamp}`, CLUB, "mod");
    await stoppedRunning(CLUB, ids.mod, 4, 3);
    expect(await ownerOf(id)).toBe(ids.mod);
  });

  it("a member's own room stays theirs, and still goes when it's empty", async () => {
    const id = await made(`lr-c-${stamp}`, CLUB, "member");
    await stoppedRunning(CLUB, ids.member, 1);
    expect(await ownerOf(id)).toBe(ids.member);
    expect(await staysWhenIdle(id, { lobbyId: CLUB, ownerId: ids.member })).toBe(false);
  });

  it("in a lobby nobody owns, it's pinned", async () => {
    const id = await made(`lr-d-${stamp}`, OPEN, "mod");
    await giveRooms(OPEN, ids.mod, null);
    expect(await prisma.room.findUnique({ where: { id } })).toMatchObject({
      ownerId: null,
      pinned: true,
    });
  });
});

describe("a room on a firm's floor", () => {
  it("stays until it's closed, whoever opened it", async () => {
    expect(await staysWhenIdle("aB3dE6", { lobbyId: FIRM, ownerId: ids.member })).toBe(true);
    expect(await staysWhenIdle("aB3dE6", { lobbyId: null, ownerId: ids.member })).toBe(false);
  });

  it("closed, its old link says so instead of opening a blank one", async () => {
    const ra = { user: { id: ids.member }, site: "ra" };
    expect(await newRoomRefusal(ra, "zZ9yY8")).toBe("room_closed");
    expect(await newRoomRefusal({ ...ra, site: "weered" }, "zZ9yY8")).toBe("");
    expect(await newRoomRefusal(ra, CLUB)).toBe(""); // a floor's own chat, not made yet
    const id = await made("qW3rT5", FIRM, "member");
    rooms.clear();
    expect(await newRoomRefusal(ra, id)).toBe("");
  });

  it("can have its chat cleared by whoever runs it, and never by Weered's staff", async () => {
    const id = await made(`lr-e-${stamp}`, FIRM, "member");
    await prisma.roomMessage.create({
      data: { id: `lr-m-${stamp}`, roomId: id, userId: ids.member, body: "hello" },
    });
    const clear = (who: string) => call("POST", "/staff/room/clear-chat", who, { roomId: id });
    expect((await clear("staff")).statusCode).toBe(403);
    expect((await clear("mod")).json().message).toMatch(/runs this room/);
    expect(await prisma.roomMessage.count({ where: { roomId: id } })).toBe(1);
    expect((await clear("member")).statusCode).toBe(200);
    expect(await prisma.roomMessage.count({ where: { roomId: id } })).toBe(0);
    for (const url of ["pin", "event"])
      expect((await call("POST", `/staff/rooms/${id}/${url}`, "staff", {})).statusCode).toBe(403);
  });
});

describe("rooms and who may change them", () => {
  const words = (who: string, id: string) =>
    call("PATCH", `/rooms/${id}`, who, { description: `by ${who}` });

  it("its maker and whoever runs the lobby; a member who doesn't is told why", async () => {
    const id = await made(`lr-f-${stamp}`, CLUB, "member");
    for (const who of ["member", "mod", "owner"])
      expect((await words(who, id)).statusCode).toBe(200);
    const other = await made(`lr-g-${stamp}`, CLUB, "owner");
    const no = await words("member", other);
    expect(no.statusCode).toBe(403);
    expect(no.json().message).toMatch(/runs the community/);
    const office = await made("my-0a1b2c3d4e5f", CLUB, "member");
    expect((await words("owner", office)).statusCode).toBe(403);
  });

  it("someone banned from the lobby runs nothing there, not even a room they made", async () => {
    const id = await made(`lr-h-${stamp}`, CLUB, "member");
    expect(await canInvite("ROOM", id, ids.member)).toBe(true);
    await prisma.lobbyBan.create({ data: { lobbyId: CLUB, userId: ids.member } });
    forgetLobbyBan(CLUB, ids.member);
    expect(await canInvite("ROOM", id, ids.member)).toBe(false);
    const clear = await call("POST", "/staff/room/clear-chat", "member", { roomId: id });
    expect(clear.statusCode).toBe(403);
    expect((await words("member", id)).statusCode).toBe(403);
  });

  it("a new community gets every room its owner picked, past the hourly eight", async () => {
    const make = (lobbyId: string, n: number) =>
      call("POST", "/rooms", "owner", { name: `room ${n}`, lobbyId });
    await prisma.lobby.update({ where: { id: CLUB }, data: { createdAt: new Date() } });
    for (let n = 1; n <= 12; n++) expect((await make(CLUB, n)).statusCode, `${n}`).toBe(200);
    // Elsewhere the limit holds, and none of those counted against it.
    for (let n = 1; n <= 8; n++) expect((await make(FIRM, n)).statusCode, `${n}`).toBe(200);
    expect((await make(FIRM, 9)).statusCode).toBe(429);
  });
});
