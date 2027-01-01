import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Who a floor's lists name, and to whom: a Reply All floor is where people meet
// their clients. Nobody without a session is told a name there, and who is in
// whose office is for the people in that meeting and the office's owner.
const stamp = `${Date.now().toString(36)}${process.pid}`;
const COMMONS = `itest-wl-commons-${stamp}`;
const FIRM = `itest-wl-firm-${stamp}`;
const GAMES = `itest-wl-games-${stamp}`;
vi.hoisted(() => {
  process.env.MY_OFFICES_FILE = `${process.env.TEMP || "/tmp"}/itest-wl-${process.pid}.json`;
});
process.env.OFFICE_COMMONS_LOBBY = COMMONS;
process.env.OFFICE_SUITES = `${FIRM}:brokerage`;
process.env.OFFICE_FLOORS_FILE = path.join(os.tmpdir(), `itest-wl-f-${process.pid}.json`);

import lobbiesRoutes from "../../src/routes/lobbies";
import { saveOffice } from "../../src/lib/myOffice";
import { makeEmptyRoom, rooms } from "../../src/lib/roomState";
import { prisma } from "../../src/lib/prisma";
import { buildTestApp } from "../helpers/buildTestApp";

const OFFICE = "my-00aa11bb22cc"; // on the firm's floor, door open
const FLOATS = "my-00aa11bb22dd"; // on no floor's list
const ids: Record<string, string> = {};
let app: any;

const office = (roomId: string, over: object) => ({
  roomId,
  lobbyId: FIRM,
  pinned: true,
  mode: "auto",
  text: "",
  at: 0,
  door: "open",
  ...over,
});
/** In a room, as someone who belongs to its floor (level) or doesn't. */
function seat(roomId: string, lobbyId: string, id: string, level?: number, isGuest = false) {
  const room = rooms.get(roomId) ?? makeEmptyRoom(roomId);
  room.lobbyId = lobbyId;
  rooms.set(roomId, room);
  room.users.set(id, { id, name: `name-of-${id}`, lobbyRoleLevel: level, isGuest } as any);
}
const as = (who: string) => (who ? { authorization: `Bearer ${who}` } : {});
const get = (url: string, who = "") => app.inject({ method: "GET", url, headers: as(who) });
const presence = async (lobby: string, who = "") =>
  (await get(`/lobbies/${lobby}/presence`, who)).json();
const people = (j: any) => j.users.filter((u: any) => u.id !== "operator");

beforeAll(async () => {
  const u = await prisma.user.create({
    data: { usernameKey: `itest_wl_${stamp}`, name: "owner" },
    select: { id: true },
  });
  ids.owner = u.id;
  for (const id of [COMMONS, FIRM, GAMES])
    await prisma.lobby.create({ data: { id, name: id, ownerId: u.id } });
  for (const [id, lobbyId] of [
    [OFFICE, FIRM],
    [FLOATS, COMMONS],
    [`board-${stamp}`, FIRM],
    [`den-${stamp}`, GAMES],
  ])
    await prisma.room.create({ data: { id, name: id, lobbyId } });
  saveOffice("advisor", office(OFFICE, {}) as any);
  saveOffice("quiet-one", office(FLOATS, { lobbyId: COMMONS, pinned: false }) as any);
  const authFromHeader = (h?: string) => {
    const id = String(h || "").replace(/^Bearer /, "");
    return id ? { id, name: id } : null;
  };
  app = await buildTestApp((a: any) =>
    lobbiesRoutes(a, {
      authFromHeader,
      verifyToken: () => null,
      getGlobalRole: async () => null,
      canAccessStaff: () => false,
      getLobbyRole: async () => null,
      applyWindroseReel: (x: any) => x,
      lobbyAdminAccess: async () => null,
      globalAudit: async () => {},
      rooms,
      isNameReserved: async () => false,
      awardNotoriety: async () => 0,
      send: () => {},
    } as any),
  );
});

beforeEach(() => {
  rooms.clear();
  seat(OFFICE, FIRM, "advisor", 5);
  seat(OFFICE, FIRM, "colleague", 1);
  seat(OFFICE, FIRM, "client");
  seat(OFFICE, FIRM, "guest_pat", undefined, true);
  seat(`board-${stamp}`, FIRM, "teammate", 2);
  seat(FLOATS, COMMONS, "quiet-one", 1);
  seat(FLOATS, COMMONS, "caller", 1);
  seat(`den-${stamp}`, GAMES, "player", 1);
});

afterAll(async () => {
  await app?.close();
  rooms.clear();
  await prisma.room.deleteMany({ where: { lobbyId: { in: [COMMONS, FIRM, GAMES] } } });
  await prisma.lobby.deleteMany({ where: { id: { in: [COMMONS, FIRM, GAMES] } } });
  await prisma.user.deleteMany({ where: { id: ids.owner } });
  fs.rmSync(process.env.MY_OFFICES_FILE!, { force: true });
  await prisma.$disconnect();
});

describe("a floor's list of who is in", () => {
  it("gives the number and no names to anyone without a session", async () => {
    const j = await presence(FIRM);
    expect(j.count).toBe(5);
    expect(people(j)).toEqual([]);
    expect(JSON.stringify(j)).not.toContain("name-of-");
    const rs = (await get(`/lobbies/${FIRM}/rooms`)).json();
    const whole = (await get(`/lobbies/${FIRM}`)).json();
    for (const list of [rs.rooms, whole.lobby.rooms]) {
      const office = list.find((r: any) => r.id === OFFICE);
      expect(office.onlineCount).toBe(4);
      expect(list.flatMap((r: any) => r.onlineUsers)).toEqual([]);
    }
  });

  it("names colleagues where they are, and a client only as online, not where", async () => {
    const byId = Object.fromEntries(
      people(await presence(FIRM, "teammate")).map((u: any) => [u.id, u.roomId]),
    );
    expect(byId).toEqual({
      advisor: OFFICE,
      colleague: OFFICE,
      client: null,
      teammate: `board-${stamp}`,
    });
    const rs = (await get(`/lobbies/${FIRM}/rooms`, "teammate")).json().rooms;
    expect(rs.find((r: any) => r.id === OFFICE).onlineUsers.map((u: any) => u.id)).toEqual([
      "advisor",
      "colleague",
    ]);
  });

  it("tells the people in the meeting, and the office's owner, all of it", async () => {
    for (const who of ["advisor", "client"]) {
      const seen = people(await presence(FIRM, who)).filter((u: any) => u.roomId === OFFICE);
      expect(seen.map((u: any) => u.id).sort()).toEqual([
        "advisor",
        "client",
        "colleague",
        "guest_pat",
      ]);
    }
  });

  it("places nobody in an office its owner keeps off every list", async () => {
    const seen = people(await presence(COMMONS, "passer-by"));
    expect(seen.map((u: any) => [u.id, u.roomId]).sort()).toEqual([
      ["caller", null],
      ["quiet-one", null],
    ]);
    const own = people(await presence(COMMONS, "quiet-one"));
    expect(own.every((u: any) => u.roomId === FLOATS)).toBe(true);
  });

  it("is as it was in a gaming lobby: names for everyone", async () => {
    const seen = people(await presence(GAMES));
    expect(seen.map((u: any) => [u.id, u.roomId])).toEqual([["player", `den-${stamp}`]]);
    const rs = (await get(`/lobbies/${GAMES}/rooms`)).json().rooms;
    expect(rs[0].onlineUsers.map((u: any) => u.id)).toEqual(["player"]);
  });
});
