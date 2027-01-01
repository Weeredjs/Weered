import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerLobbyJoin } from "../../src/routes/lobbyJoin";
import lfgRoutes from "../../src/routes/lfg";
import { canEnterGatedRoom, canManageLobby } from "../../src/lib/lobbyAccess";
import { roomIfEnterable } from "../../src/lib/roomAccess";
import { mayEnterStaffRoom } from "../../src/lib/staffRooms";
import { forgetLobbyBan } from "../../src/lib/lobbyBanCache";
import { applyLobbyRank } from "../../src/lib/lobbyRankLive";
import { closeLiveRoom, putOutEverywhere, putOutOfRoom } from "../../src/lib/putOut";
import { leaveStaffRooms } from "../../src/lib/lobbyEviction";
import { makeEmptyRoom, rooms } from "../../src/lib/roomState";
import { prisma } from "../../src/lib/prisma";
import { buildTestApp, testAuthFromHeader, testToken } from "../helpers/buildTestApp";

// Who gets into a lobby and what is left behind when they're put out
// (hardening 2026-12-22).
const stamp = Date.now().toString(36);
const LOBBY = `itest-doors-${stamp}`;
const FLOOR = `itest-floor-${stamp}`;
const id: Record<string, string> = {};
const keep = { s: process.env.OFFICE_SUITES, c: process.env.OFFICE_COMMONS_LOBBY };
let app: any;

const socket = (userId: string, roomId: string, globalRole = "USER") => {
  const got: any[] = [];
  const s: any = {
    user: { id: userId, name: userId, globalRole },
    roomId,
    readyState: 1,
    got,
    closed: null as null | number,
    send: (raw: string) => void got.push(JSON.parse(raw)),
    close: (code: number) => void (s.closed = code),
  };
  return s;
};
const seat = (roomId: string, s: any, extra: object = {}) => {
  if (!rooms.has(roomId)) rooms.set(roomId, makeEmptyRoom(roomId) as any);
  const room: any = rooms.get(roomId);
  room.sockets.add(s);
  room.users.set(s.user.id, { ...s.user, ...extra });
  return room;
};

beforeAll(async () => {
  process.env.OFFICE_SUITES = FLOOR;
  const roles: Record<string, any> = { owner: "USER", ann: "USER", bob: "USER", staff: "STAFF" };
  for (const [k, globalRole] of Object.entries(roles)) {
    const u = await prisma.user.create({
      data: { usernameKey: `itest_doors_${k}_${stamp}`, name: k, globalRole },
      select: { id: true },
    });
    id[k] = u.id;
  }
  for (const l of [LOBBY, FLOOR])
    await prisma.lobby.create({ data: { id: l, name: l, ownerId: id.owner } });
  await prisma.lobby.update({ where: { id: LOBBY }, data: { joinMode: "APPROVAL" } });
  for (const l of [LOBBY, FLOOR])
    await prisma.room.create({
      data: { id: `${l}-r`, name: "Crew", lobbyId: l, ownerId: id.owner, minLevel: 3 } as any,
    });
  app = await buildTestApp(async (a: any) => {
    registerLobbyJoin(a, {
      authFromHeader: testAuthFromHeader,
      lobbyAdminAccess: async (req: any) => ({
        user: { id: id.owner, name: "owner" },
        lobby: await prisma.lobby.findUnique({ where: { id: req.params.id } }),
        member: { roleLevel: 5, userId: id.owner, name: "owner" },
        overrideRole: null,
      }),
    } as any);
    await a.register(lfgRoutes, {
      authFromHeader: testAuthFromHeader,
      getGlobalRole: async () => "USER",
      canAccessStaff: () => false,
    } as any);
  });
});

afterAll(async () => {
  await app?.close();
  await prisma.lfgPost.deleteMany({ where: { lobbyId: LOBBY } }).catch(() => {});
  await prisma.room.deleteMany({ where: { lobbyId: { in: [LOBBY, FLOOR] } } }).catch(() => {});
  await prisma.lobby.deleteMany({ where: { id: { in: [LOBBY, FLOOR] } } }).catch(() => {});
  await prisma.user.deleteMany({ where: { id: { in: Object.values(id) } } }).catch(() => {});
  for (const [k, v] of [
    ["OFFICE_SUITES", keep.s],
    ["OFFICE_COMMONS_LOBBY", keep.c],
  ] as const)
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  await prisma.$disconnect();
});

const post = (who: string, url: string, payload: any = {}) =>
  app.inject({
    method: "POST",
    url,
    headers: { authorization: `Bearer ${testToken(id[who])}` },
    payload,
  });
const request = () =>
  prisma.lobbyJoinRequest.findUnique({
    where: { lobbyId_userId: { lobbyId: LOBBY, userId: id.ann } },
  });

describe("a lobby that approves who joins", () => {
  it("lets someone it approved once, who left, ask again", async () => {
    expect((await post("ann", `/lobbies/${LOBBY}/join`)).json()).toMatchObject({ pending: true });
    const first = await request();
    const yes = await post("owner", `/lobbies/${LOBBY}/admin/join-requests/${first!.id}/approve`);
    expect(yes.json()).toEqual({ ok: true });
    expect((await post("ann", `/lobbies/${LOBBY}/leave`)).statusCode).toBe(200);
    const again = await post("ann", `/lobbies/${LOBBY}/join`);
    expect(again.statusCode).toBe(200);
    expect(again.json()).toMatchObject({ pending: true });
    expect((await request())!.status).toBe("PENDING");
  });

  it("never lets a request in past a ban", async () => {
    const r = await request();
    await prisma.lobbyBan.create({ data: { lobbyId: LOBBY, userId: id.ann } });
    const res = await post("owner", `/lobbies/${LOBBY}/admin/join-requests/${r!.id}/approve`);
    expect(res.statusCode).toBe(409);
    expect((await request())!.status).toBe("PENDING");
    await prisma.lobbyBan.deleteMany({ where: { lobbyId: LOBBY } });
    forgetLobbyBan(LOBBY, id.ann);
  });

  it("two reviewers at once: one answer, and an existing rank is kept", async () => {
    const r = await request();
    await prisma.lobbyMember.create({
      data: { lobbyId: LOBBY, userId: id.ann, name: "ann", roleLevel: 2 },
    });
    const url = `/lobbies/${LOBBY}/admin/join-requests/${r!.id}/approve`;
    const codes = (await Promise.all([post("owner", url), post("owner", url)]))
      .map((x) => x.statusCode)
      .sort();
    expect(codes).toEqual([200, 400]);
    const m = await prisma.lobbyMember.findUnique({
      where: { lobbyId_userId: { lobbyId: LOBBY, userId: id.ann } },
    });
    expect(m!.roleLevel).toBe(2);
  });
});

describe("someone banned", () => {
  it("can't join a group by its post, which doesn't name the lobby", async () => {
    const p = await prisma.lfgPost.create({
      data: { lobbyId: LOBBY, userId: id.owner, userName: "owner", activity: "raid" } as any,
    });
    await prisma.lobbyBan.create({ data: { lobbyId: LOBBY, userId: id.bob } });
    forgetLobbyBan(LOBBY, id.bob);
    const res = await post("bob", `/lfg/${p.id}/join`);
    expect(res.statusCode).toBe(403);
    expect(res.json().error).toBe("lobby_banned");
  });
});

describe("Weered's staff", () => {
  it("run every lobby but a Reply All floor", async () => {
    expect(await canManageLobby(id.staff, LOBBY)).toBe(true);
    expect(await canManageLobby(id.staff, FLOOR)).toBe(false);
    const me = { id: id.staff };
    expect(await canEnterGatedRoom(me, LOBBY, 3)).toBe(true);
    expect(await canEnterGatedRoom(me, FLOOR, 3)).toBe(false);
    expect(await roomIfEnterable(`${LOBBY}-r`, me)).toBeTruthy();
    expect(await roomIfEnterable(`${FLOOR}-r`, me)).toBeNull();
    expect(await mayEnterStaffRoom(id.staff, `@admin-${LOBBY}`)).toBe(true);
    expect(await mayEnterStaffRoom(id.staff, `@admin-${FLOOR}`)).toBe(false);
  });
});

describe("put out of a room", () => {
  it("leaves the staff chat with the rank that opened it", () => {
    const chat = `@admin-${LOBBY}`;
    const s = socket(id.ann, chat);
    const room = seat(chat, s, { lobbyRoleLevel: 3 });
    applyLobbyRank(LOBBY, id.ann, 3);
    expect(room.users.has(id.ann)).toBe(true);
    applyLobbyRank(LOBBY, id.ann, 1);
    expect(room.users.has(id.ann)).toBe(false);
    expect(s.got.some((m: any) => m.type === "room:denied")).toBe(true);
    rooms.delete(chat);
  });

  it("and the ops room with the site role", async () => {
    const a = socket(id.staff, "@ops");
    const b = socket(id.bob, "@ops");
    const room = seat("@ops", a);
    seat("@ops", b);
    await leaveStaffRooms(id.staff);
    await leaveStaffRooms(id.bob);
    expect([...room.users.keys()]).toEqual([id.staff]);
    rooms.delete("@ops");
  });

  it("takes them off the stage, out of the line, and off every connection", () => {
    const rid = `itest-out-${stamp}`;
    const s = socket(id.bob, rid);
    const other = socket(id.ann, rid);
    const room = seat(rid, s);
    seat(rid, other);
    room.voiceSpeakers.add(id.bob);
    expect(putOutOfRoom(room, id.bob, { type: "mod:kicked" })).toBe(true);
    expect(room.voiceSpeakers.size).toBe(0);
    expect(room.sockets.has(s)).toBe(false);
    expect(s.roomId).toBeUndefined();
    expect(s.got[0].type).toBe("mod:kicked");
    expect(other.got.filter((m: any) => m.type === "presence:leave")).toHaveLength(1);
    rooms.delete(rid);
  });

  it("a site ban reaches every room and connection, and the account stops there", () => {
    const rid = `itest-ban-${stamp}`;
    const inRoom = socket(id.bob, rid);
    const home = socket(id.bob, "");
    const room = seat(rid, inRoom);
    putOutEverywhere(id.bob, {
      clients: new Set([inRoom, home]),
      notice: { type: "staff:banned" },
      close: { code: 4002, reason: "staff:ban" },
      forget: true,
    });
    expect(room.users.size).toBe(0);
    expect([inRoom.closed, home.closed]).toEqual([4002, 4002]);
    expect([inRoom.user, home.user]).toEqual([undefined, undefined]);
    rooms.delete(rid);
  });

  it("a room that closes is out of memory, with everyone told", () => {
    const rid = `itest-shut-${stamp}`;
    const s = socket(id.bob, rid);
    const waiting = socket(id.ann, "");
    const room = seat(rid, s);
    room.pending.set(id.ann, new Set([waiting]));
    room.lobbyId = "harbour";
    waiting.pendingRoomId = rid;
    closeLiveRoom(rid, { type: "room:closed", roomId: rid }, { code: 4004, reason: "room:closed" });
    expect(rooms.has(rid)).toBe(false);
    for (const one of [s, waiting]) {
      expect(one.got.map((m: any) => m.type)).toEqual(["room:closed"]);
      expect(one.closed).toBe(4004);
    }
    expect(s.got[0].lobbyId).toBe("harbour"); // where they go next
    expect(waiting.pendingRoomId).toBeUndefined();
  });
});
