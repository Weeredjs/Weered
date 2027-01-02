import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
vi.hoisted(() => {
  process.env.LIVEKIT_API_KEY = "itest-key";
  process.env.LIVEKIT_API_SECRET = "itest-secret-itest-secret-itest-secret";
});
import forumRoutes from "../../src/routes/forum";
import lfgRoutes from "../../src/routes/lfg";
import lobbiesRoutes from "../../src/routes/lobbies";
import lobbyExtrasRoutes from "../../src/routes/lobbyExtras";
import lobbySearchRoutes from "../../src/routes/lobbySearch";
import publicRoutes from "../../src/routes/public";
import roomsRoutes from "../../src/routes/rooms";
import searchRoutes from "../../src/routes/search";
import twitchRoutes from "../../src/routes/twitch";
import voiceRoutes from "../../src/routes/voice";
import { resolveMentions } from "../../src/lib/chatHelpers";
import { applyLobbyRank } from "../../src/lib/lobbyRankLive";
import { mentionReaches } from "../../src/lib/mentionReach";
import { mayReadRoom, roomIfEnterable } from "../../src/lib/roomAccess";
import { pushActivity } from "../../src/lib/publicActivity";
import { makeEmptyRoom, rooms } from "../../src/lib/roomState";
import { keptOut, keptOutOfRoom, thoseInside } from "../../src/lib/whoGetsIn";
import { prisma } from "../../src/lib/prisma";
import { buildTestApp, testAuthFromHeader, testToken } from "../helpers/buildTestApp";

// A community its owner opens to members only, by approval, a password or a
// price: what its members find at every door, and what anyone else does.
const stamp = Date.now().toString(36);
const CLUB = `itest-club-${stamp}`;
const PARK = `itest-park-${stamp}`; // the same, open to anyone
const PLACE = `u-itest${stamp}`;
const WORD = `zq${stamp}`; // in every name and line, so a search finds only these
const id: Record<string, string> = {};
const made: Record<string, string> = {};
const told: any[] = [];
let app: any;

const call = (method: string, url: string, who?: string, payload?: object) =>
  app.inject({
    method,
    url,
    ...(who ? { headers: { authorization: `Bearer ${testToken(id[who])}` } } : {}),
    ...(payload ? { payload } : {}),
  });
const open = (joinMode: string) => prisma.lobby.update({ where: { id: CLUB }, data: { joinMode } });

/** Someone in a room right now. */
function seat(roomId: string, who: string, lobbyId: string | null = CLUB) {
  const room: any = rooms.get(roomId) ?? Object.assign(makeEmptyRoom(roomId), { lobbyId });
  const s: any = { user: { id: id[who], name: who }, roomId, readyState: 1, got: [] };
  s.send = (raw: string) => s.got.push(JSON.parse(raw));
  s.close = () => {};
  rooms.set(roomId, room);
  room.sockets.add(s);
  room.users.set(id[who], { id: id[who], name: who });
  return s;
}

beforeAll(async () => {
  for (const [k, globalRole] of [
    ["owner", "USER"],
    ["ann", "USER"],
    ["out", "USER"],
    ["sup", "SUPPORT"],
  ] as const)
    id[k] = (
      await prisma.user.create({
        data: { usernameKey: `itest_wgi_${k}_${stamp}`, name: k, globalRole },
        select: { id: true },
      })
    ).id;
  for (const l of [CLUB, PARK]) {
    await prisma.lobby.create({ data: { id: l, name: `${WORD} ${l}`, ownerId: id.owner } });
    await prisma.room.create({ data: { id: `${l}-r`, name: `${WORD} table`, lobbyId: l } });
    made[l] = (
      await prisma.forumPost.create({
        data: { title: `${WORD} plan`, body: "Noon", lobbyId: l, authorId: id.owner },
      })
    ).id;
  }
  await prisma.lobbyMember.create({ data: { lobbyId: CLUB, userId: id.ann, roleLevel: 1 } });
  made.comment = (
    await prisma.forumComment.create({
      data: { postId: made[CLUB], body: `${WORD} yes`, authorId: id.owner },
    })
  ).id;
  made.block = (
    await prisma.customBlock.create({
      data: { lobbyId: CLUB, title: "Poll", code: "<p>", createdById: id.owner },
    })
  ).id;
  await prisma.lobbyPage.create({
    data: { lobbyId: CLUB, slug: "rules", title: "Rules", body: "Be kind" },
  });
  for (const [k, roleSlots] of [
    ["lfg", []],
    ["roles", ["Tank", "Healer"]],
  ] as const)
    made[k] = (
      await prisma.lfgPost.create({
        data: {
          lobbyId: CLUB,
          userId: id.owner,
          activity: "Raid",
          roleSlots: [...roleSlots],
          roleClaims: roleSlots.map(() => ""),
          roleClaimNames: roleSlots.map(() => ""),
        },
      })
    ).id;
  await prisma.lobby.create({ data: { id: PLACE, name: "Olive's", ownerId: id.owner } });

  const some: any = {
    authFromHeader: testAuthFromHeader,
    getGlobalRole: async (who: string) => (who === id.sup ? "SUPPORT" : "USER"),
    canAccessStaff: (r: string | null) => r === "SUPPORT",
    getLobbyRole: async (who: string) => (who === id.owner ? "OWNER" : null),
    resolveMentions,
    createNotification: async (n: any) => void told.push(n),
    applyWindroseReel: (x: any) => x,
    rooms,
    loadExistingRoom: async (rid: string) => rooms.get(rid) ?? null,
    normalizeRoomId: (x: string) => x,
    isModOrOwner: () => false,
    isOfficeStaff: async () => false,
  };
  const opts: any = new Proxy(some, {
    get: (t, p: string) => (p in t ? t[p] : () => Promise.resolve(null)),
  });
  app = await buildTestApp(async (a: any) => {
    for (const routes of [
      forumRoutes,
      lfgRoutes,
      lobbiesRoutes,
      lobbyExtrasRoutes,
      lobbySearchRoutes,
      publicRoutes,
      roomsRoutes,
      searchRoutes,
      twitchRoutes,
      voiceRoutes,
    ])
      await routes(a, opts);
  });
});
beforeEach(async () => {
  rooms.clear();
  told.length = 0;
  await open("APPROVAL");
});
afterAll(async () => {
  await app?.close();
  rooms.clear();
  const mine = { in: [CLUB, PARK, PLACE] };
  await prisma.lfgPost.deleteMany({ where: { lobbyId: mine } });
  await prisma.room.deleteMany({ where: { lobbyId: mine } });
  await prisma.lobby.deleteMany({ where: { id: mine } });
  await prisma.user.deleteMany({ where: { id: { in: Object.values(id) } } });
  await prisma.$disconnect();
});

describe("who may be in a community", () => {
  it.each(["APPROVAL", "PASSWORD", "PAID"])("%s: its own people, and staff", async (mode) => {
    await open(mode);
    for (const who of ["owner", "ann", "sup"])
      expect(await keptOut({ id: id[who] }, CLUB)).toBeNull();
    expect(await keptOut({ id: id.out }, CLUB)).toBe("join_first");
    expect(await keptOut(null, CLUB)).toBe("join_first");
  });

  it("its guest, for the visit, and not another's", async () => {
    const guest = (lobby: string) => ({ id: "g1", guest: true, scope: { lobby } });
    expect(await keptOut(guest(CLUB), CLUB)).toBeNull();
    expect(await keptOut(guest(PARK), CLUB)).toBe("join_first");
  });

  it("anyone at all, in an open one or a room of no community's", async () => {
    for (const who of [null, { id: id.out }]) {
      expect(await keptOut(who, PARK)).toBeNull();
      expect(await keptOutOfRoom(who, `${PARK}-r`, PARK)).toBeNull();
      expect(await keptOutOfRoom(who, "table-for-two")).toBeNull();
    }
  });

  it("whoever its owner lets in, at someone's own place", async () => {
    const gate = (to: string) =>
      prisma.lobby.update({ where: { id: PLACE }, data: { moduleConfig: { gate: to } } });
    await gate("me");
    expect(await keptOut({ id: id.owner }, PLACE)).toBeNull();
    expect(await keptOut({ id: id.out }, PLACE)).toBe("place_gated");
    expect(await keptOut({ id: id.sup }, PLACE)).toBe("place_gated");
    await gate("anyone");
    expect(await keptOut(null, PLACE)).toBeNull();
  });

  it("nobody, when it can't be looked up", async () => {
    const down = vi.spyOn(prisma.lobby, "findUnique").mockRejectedValue(new Error("down"));
    expect(await keptOut({ id: id.ann }, CLUB)).toBe("join_first");
    down.mockRestore();
  });

  it("and of a list of people, those", async () => {
    const all = Object.values(id);
    expect(await thoseInside(CLUB, all)).toEqual(new Set([id.owner, id.ann, id.sup]));
    expect(await thoseInside(PARK, all)).toEqual(new Set(all));
    expect(await thoseInside(null, all)).toEqual(new Set(all));
  });
});

// Each is asked by someone outside first, so nothing of theirs is left to find.
describe("what only its members do or read", () => {
  const doors = (): [string, string, object?][] => [
    ["GET", `/forum/posts?lobbyId=${CLUB}`],
    ["GET", `/forum/sections?lobbyId=${CLUB}`],
    ["GET", `/forum/search?lobbyId=${CLUB}&q=${WORD}`],
    ["GET", `/forum/posts/${made[CLUB]}`],
    ["POST", "/forum/posts", { title: "Hello there", body: "All", lobbyId: CLUB }],
    ["POST", `/forum/posts/${made[CLUB]}/vote`, { value: 1 }],
    ["POST", `/forum/posts/${made[CLUB]}/comments`, { body: "Me too" }],
    ["POST", `/forum/comments/${made.comment}/vote`, { value: 1 }],
    ["POST", `/forum/posts/${made[CLUB]}/bookmark`, {}],
    ["POST", `/forum/posts/${made[CLUB]}/subscribe`, {}],
    ["GET", `/lobbies/${CLUB}/blocks/${made.block}`],
    ["GET", `/blocks/${made.block}/data`],
    ["GET", `/lobbies/${CLUB}/pages`],
    ["GET", `/lobbies/${CLUB}/pages/rules`],
    ["POST", `/lfg/${CLUB}`, { activity: "Raid night" }],
    ["POST", `/lfg/${made.lfg}/join`, {}],
    ["POST", `/lfg/${made.roles}/roles/1/claim`, {}],
  ];

  it("is refused to anyone else, and says it's for members", async () => {
    for (const [method, url, body] of doors()) {
      const r = await call(method, url, "out", body);
      expect([r.statusCode, r.json().error], `${method} ${url}`).toEqual([403, "join_first"]);
      if (method === "GET") expect((await call(method, url)).statusCode, url).toBe(403);
    }
    expect((await call("GET", `/forum/posts/${made[CLUB]}`, "out")).json().lobby).toEqual({
      id: CLUB,
      name: `${WORD} ${CLUB}`,
    });
  });

  it("is open to a member, and to everyone once the community is", async () => {
    for (const [method, url, body] of doors()) {
      const r = await call(method, url, "ann", body);
      expect(r.statusCode, `${method} ${url} ${r.body}`).toBe(200);
    }
    await open("OPEN");
    const free = { roleClaims: ["", ""], roleClaimNames: ["", ""] };
    await prisma.lfgPost.update({ where: { id: made.roles }, data: free });
    for (const [method, url, body] of doors()) {
      const r = await call(method, url, "out", body);
      expect(r.statusCode, `${method} ${url} ${r.body}`).toBe(200);
    }
  });

  it("only its moderators are offered the board's sections to change", async () => {
    const url = `/forum/sections?lobbyId=${CLUB}`;
    expect((await call("GET", url, "owner")).json().canManage).toBe(true);
    expect((await call("GET", url, "ann")).json().canManage).toBe(false);
    expect((await call("GET", `/forum/sections?lobbyId=${PARK}`)).json().canManage).toBe(false);
  });
});

describe("its rooms", () => {
  const ROOM = `${CLUB}-r`;

  it("and the calls in them open for its members", async () => {
    for (const roomId of [ROOM, CLUB]) {
      seat(roomId, "ann");
      const r = await call("POST", "/voice/token", "out", { roomId });
      expect([r.statusCode, r.json().error]).toEqual([403, "join_first"]);
      expect((await call("POST", "/voice/token", "ann", { roomId })).statusCode).toBe(200);
    }
  });

  it("are read, used and mentioned in by people who may be there", async () => {
    const [ann, out] = [{ id: id.ann }, { id: id.out }];
    expect(await roomIfEnterable(ROOM, ann)).toMatchObject({ id: ROOM });
    expect(await roomIfEnterable(ROOM, out)).toBeNull();
    expect([await mayReadRoom(ROOM, ann), await mayReadRoom(ROOM, out)]).toEqual([true, false]);
    expect([await mayReadRoom(`${PARK}-r`, null), await mayReadRoom(ROOM, null)]).toEqual([
      true,
      false,
    ]);
    const live: any = Object.assign(makeEmptyRoom(ROOM), { lobbyId: CLUB });
    expect(await mentionReaches(ROOM, live, id.ann)).toBe(true);
    expect(await mentionReaches(ROOM, live, id.out)).toBe(false);
  });

  it("let go of someone who leaves it, and an open one's don't", async () => {
    const inClub = seat(ROOM, "out");
    const inChat = seat(CLUB, "out", null);
    const inPark = seat(`${PARK}-r`, "out", PARK);
    applyLobbyRank(CLUB, id.out, 0);
    applyLobbyRank(PARK, id.out, 0);
    const refused = (roomId: string) => ({
      type: "room:denied",
      roomId,
      reason: "join_first",
      lobbyId: CLUB,
    });
    await vi.waitFor(() => {
      expect(inClub.got).toContainEqual(expect.objectContaining(refused(ROOM)));
      expect(inChat.got).toContainEqual(expect.objectContaining(refused(CLUB)));
    });
    expect(rooms.get(ROOM)!.users.has(id.out)).toBe(false);
    expect(inPark.got.filter((m: any) => m.type === "room:denied")).toEqual([]);
    expect(rooms.get(`${PARK}-r`)!.users.has(id.out)).toBe(true);
  });
});

describe("lists", () => {
  const ids = async (url: string, who: string | undefined, key: string) => {
    const said = (await call("GET", url, who)).json();
    return (said.results ?? said)[key].map((x: any) => x.lobbyId ?? x.lobby?.id);
  };

  it("its own page keeps its rooms, its groups and its people's names for members", async () => {
    seat(`${CLUB}-r`, "ann");
    const look = async (who?: string) => {
      const get = async (url: string) => (await call("GET", url, who)).json();
      const at = await get(`/lobbies/${CLUB}/presence`);
      return {
        rooms: (await get(`/lobbies/${CLUB}/rooms`)).rooms.length,
        onPage: (await get(`/lobbies/${CLUB}`)).lobby.rooms.length,
        groups: (await get(`/lfg/${CLUB}`)).posts.length > 0,
        names: at.users.map((u: any) => u.name),
      };
    };
    expect(await look("ann")).toEqual({ rooms: 1, onPage: 1, groups: true, names: ["ann"] });
    for (const who of ["out", undefined])
      expect(await look(who)).toEqual({ rooms: 0, onPage: 0, groups: false, names: [] });
    for (const url of [`/lobbies/${CLUB}/rooms`, `/lfg/${CLUB}`])
      expect((await call("GET", url, "out")).json().membersOnly).toBe(true);
    // How many there are still shows, as the numbers on its door.
    expect((await call("GET", `/lobbies/${CLUB}`, "out")).json().lobby._count.rooms).toBe(1);
  });

  it("across the site leave it out for anyone else", async () => {
    for (const [url, key] of [
      ["/forum/posts?sort=new&limit=50", "posts"],
      [`/forum/search?q=${WORD}`, "posts"],
      [`/lobbies/search?q=${WORD}`, "rooms"],
      ["/rooms", "rooms"],
    ]) {
      expect(await ids(url, "ann", key), url).toEqual(expect.arrayContaining([CLUB, PARK]));
      for (const who of ["out", undefined]) {
        const got = await ids(url, who, key);
        expect(got, url).toContain(PARK);
        expect(got, url).not.toContain(CLUB);
      }
    }
    const found = async (who: string) =>
      (await call("GET", `/search?q=${WORD}`, who)).json().posts.map((p: any) => p.id);
    expect((await found("ann")).sort()).toEqual([made[CLUB], made[PARK]].sort());
    expect(await found("out")).toEqual([made[PARK]]);
  });

  it("anyone at all may read never name it", async () => {
    seat(`${CLUB}-r`, "ann");
    seat(CLUB, "ann", null);
    seat(`${PARK}-r`, "ann", PARK);
    const live = (await call("GET", "/live/rooms")).json().rooms.map((r: any) => r.id);
    expect(live).toEqual([`${PARK}-r`]);
    for (const lobbyId of [CLUB, PARK])
      pushActivity({ kind: "dice", lobbyId, text: `${WORD} rolled` });
    const lines = (await call("GET", "/public/activity")).json().events;
    expect(lines.filter((e: any) => e.text.startsWith(WORD)).map((e: any) => e.lobbyId)).toEqual([
      PARK,
    ]);
  });

  it("of saved and followed threads drop one on a board they've left", async () => {
    const postId = made[CLUB];
    for (const userId of [id.ann, id.out]) {
      await prisma.forumBookmark.deleteMany({ where: { userId } });
      await prisma.forumSubscription.deleteMany({ where: { userId } });
      await prisma.forumBookmark.create({ data: { userId, postId } });
      await prisma.forumSubscription.create({ data: { userId, postId } });
    }
    for (const url of ["/forum/me/bookmarks", "/forum/me/subscriptions"]) {
      const held = async (who: string) =>
        (await call("GET", url, who)).json().posts.map((p: any) => p.id);
      expect(await held("ann"), url).toEqual([postId]);
      expect(await held("out"), url).toEqual([]);
    }
  });
});

describe("alerts about it", () => {
  it("go only to people who may read what they're about", async () => {
    const both = `@itest_wgi_ann_${stamp} @itest_wgi_out_${stamp}`;
    const r = await call("POST", "/forum/posts", "owner", {
      title: "Who is in",
      body: both,
      lobbyId: CLUB,
    });
    expect(r.statusCode, r.body).toBe(200);
    await vi.waitFor(() => expect(told.length).toBeGreaterThan(0));
    await new Promise((ok) => setTimeout(ok, 50));
    expect(told.map((n) => n.userId)).toEqual([id.ann]);
  });
});
