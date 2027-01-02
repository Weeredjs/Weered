import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { buildTestApp, testAuthFromHeader, testToken } from "../helpers/buildTestApp";

// The papers are stand-ins; the threads are real.
const story = (n: number, links = [`https://paper.example/${n}`]) => ({
  links,
  title: `Story ${n}`,
  deck: "What happened.",
  section: "World",
  date: "2026-12-26T00:00:00.000Z",
  sources: links.map((url) => ({ name: "The Paper", url })),
});
const paper = vi.hoisted(() => ({ stories: [] as any[], games: [] as any[] }));
vi.mock("../../src/lib/worldNews", () => ({
  worldNews: async () => ({ at: Date.now(), stories: paper.stories }),
}));
vi.mock("../../src/lib/officeWire", () => ({ officeWire: async () => ({ at: 0, items: [] }) }));
vi.mock("../../src/lib/gamingNews", () => ({
  gamingNews: async () => ({ at: Date.now(), stories: paper.games }),
}));

import newsFeedRoutes from "../../src/routes/newsFeed";
import forumRoutes from "../../src/routes/forum";
import { onFloor } from "../../src/lib/floorStaff";
import { prisma } from "../../src/lib/prisma";

const ROOM = "commons";
const users: string[] = [];
let app: any;
let madeRoom = false;

async function person(tag: string) {
  const u = await prisma.user.create({
    data: { usernameKey: `itest_feed_${tag}_${Date.now()}_${users.length}`, name: tag },
    select: { id: true },
  });
  users.push(u.id);
  return { id: u.id, headers: { authorization: `Bearer ${testToken(u.id)}` } };
}
const feed = async (headers = {}) =>
  (await app.inject({ method: "GET", url: "/office/feed?of=top", headers })).json();
const open = (link: string, headers = {}) =>
  app.inject({ method: "POST", url: "/office/feed/thread", headers, payload: { link } });

beforeAll(async () => {
  if (!(await prisma.lobby.findUnique({ where: { id: ROOM } }))) {
    await prisma.lobby.create({ data: { id: ROOM, name: "The Commons" } });
    madeRoom = true;
  }
  app = await buildTestApp(async (a: any) => {
    await newsFeedRoutes(a, { authFromHeader: testAuthFromHeader });
    await forumRoutes(a, {
      authFromHeader: testAuthFromHeader,
      getGlobalRole: async () => "USER",
      canAccessStaff: () => false,
      getLobbyRole: async () => null,
      resolveMentions: async () => [],
      createNotification: async () => {},
    } as any);
  });
});
afterEach(async () => {
  await prisma.forumPost.deleteMany({
    where: { authorId: "wire", OR: [{ lobbyId: ROOM }, { lobbyId: null }] },
  });
  await prisma.lobbyBan.deleteMany({ where: { lobbyId: ROOM, userId: { in: users } } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
  users.length = 0;
});
afterAll(async () => {
  if (madeRoom) await prisma.lobby.delete({ where: { id: ROOM } }).catch(() => {});
  await app.close();
  await prisma.$disconnect();
});

describe("a news story's thread", () => {
  it("is one post however many open it, and however the story is named", async () => {
    const a = await person("ana");
    const b = await person("ben");
    paper.stories = [story(1, ["https://paper.example/1", "https://other.example/1"])];
    const got = await Promise.all([
      open("https://paper.example/1", a.headers),
      open("https://other.example/1", b.headers),
      open("https://paper.example/1", b.headers),
    ]);
    expect(got.map((r) => r.statusCode)).toEqual([200, 200, 200]);
    expect(new Set(got.map((r) => r.json().postId)).size).toBe(1);
    expect(await prisma.forumPost.count({ where: { authorId: "wire", lobbyId: ROOM } })).toBe(1);
    // The paper cites the other link first tomorrow: the same thread.
    paper.stories = [story(1, ["https://other.example/1"])];
    expect((await feed()).stories[0].thread.postId).toBe(got[0].json().postId);
  });

  it("carries what people say, and stays up while they're talking", async () => {
    const a = await person("ana");
    paper.stories = [story(1), story(2)];
    const { postId } = (await open("https://paper.example/2", a.headers)).json();
    const said = await app.inject({
      method: "POST",
      url: `/forum/posts/${postId}/comments`,
      headers: a.headers,
      payload: { body: "**Worth** a read" },
    });
    expect(said.statusCode).toBe(200);
    await app.inject({
      method: "POST",
      url: `/forum/posts/${postId}/vote`,
      headers: a.headers,
      payload: { value: 1 },
    });
    const mine = (await feed(a.headers)).stories;
    expect(mine[0].thread).toBeNull();
    expect(mine[1].thread).toMatchObject({ comments: 1, likes: 1, mine: true });
    expect(mine[1].thread.last).toMatchObject({ name: "ana", text: "Worth a read" });
    expect((await feed()).stories[1].thread.mine).toBe(false);
    // The paper has moved on; the talk hasn't.
    paper.stories = [story(1)];
    const later = (await feed()).stories;
    expect(later.map((s: any) => s.title)).toEqual(["Story 1", "Story 2"]);
    expect(later[1].thread.comments).toBe(1);
  });

  it("is in the forum once someone has said something, not for a like alone", async () => {
    const a = await person("ana");
    paper.stories = [story(1)];
    const { postId } = (await open("https://paper.example/1", a.headers)).json();
    const list = async () =>
      (await app.inject({ method: "GET", url: `/forum/posts?lobbyId=${ROOM}` }))
        .json()
        .posts.map((p: any) => p.id);
    expect(await list()).not.toContain(postId);
    await app.inject({
      method: "POST",
      url: `/forum/posts/${postId}/comments`,
      headers: a.headers,
      payload: { body: "Hello" },
    });
    expect(await list()).toContain(postId);
  });

  it("is only for a story on the feed, a member, and someone not banned", async () => {
    const a = await person("ana");
    const b = await person("ben");
    paper.stories = [story(1)];
    expect((await open("https://paper.example/1")).statusCode).toBe(401);
    expect((await open("https://made.up/story", a.headers)).statusCode).toBe(404);
    await prisma.lobbyBan.create({ data: { lobbyId: ROOM, userId: b.id } });
    expect((await open("https://paper.example/1", b.headers)).statusCode).toBe(403);
    expect(await prisma.forumPost.count({ where: { authorId: "wire", lobbyId: ROOM } })).toBe(0);
  });

  it("takes a story a moderator removed off the page", async () => {
    const a = await person("ana");
    paper.stories = [story(1), story(2)];
    const { postId } = (await open("https://paper.example/1", a.headers)).json();
    await prisma.forumPost.update({ where: { id: postId }, data: { removedAt: new Date() } });
    expect((await feed()).stories.map((s: any) => s.title)).toEqual(["Story 2"]);
    expect((await open("https://paper.example/1", a.headers)).statusCode).toBe(404);
  });

  it("says who may: whoever moderates the forum its threads are in", async () => {
    const [a, mod, staff] = [await person("ana"), await person("mod"), await person("sam")];
    paper.stories = [story(1)];
    await prisma.lobbyMember.create({ data: { lobbyId: ROOM, userId: mod.id, role: "MOD" } });
    await prisma.user.update({ where: { id: staff.id }, data: { globalRole: "STAFF" } });
    const may = async (url: string, headers = {}) =>
      (await app.inject({ method: "GET", url, headers })).json().mod;
    for (const [who, commons, weered] of [
      [{}, false, false],
      [a.headers, false, false],
      // The Commons' own moderator has no say on Weered's Home.
      [mod.headers, true, false],
      // Weered's staff have: and none on Reply All's floors.
      [staff.headers, onFloor(ROOM) ? false : true, true],
    ] as [object, boolean, boolean][]) {
      expect(await may("/office/feed?of=top", who)).toBe(commons);
      expect(await may("/home/news", who)).toBe(weered);
    }
  });
});

describe("Weered's gaming news", () => {
  const news = async (headers = {}) =>
    (await app.inject({ method: "GET", url: "/home/news", headers })).json();

  it("is anyone's to read, and its threads are in Weered's own forum", async () => {
    const a = await person("ana");
    paper.stories = [story(1)];
    paper.games = [{ ...story(7), video: "abc", section: "Trailer" }];
    expect((await news()).stories).toMatchObject([{ title: "Story 7", video: "abc" }]);
    const say = (url: string, headers = {}) =>
      app.inject({
        method: "POST",
        url,
        headers,
        payload: { link: "https://paper.example/7" },
      });
    expect((await say("/home/news/thread")).statusCode).toBe(401);
    // Not a Reply All story, so not the Commons' to open.
    expect((await say("/office/feed/thread", a.headers)).statusCode).toBe(404);
    const { postId } = (await say("/home/news/thread", a.headers)).json();
    const post = await prisma.forumPost.findUnique({ where: { id: postId } });
    expect(post).toMatchObject({ lobbyId: null, authorId: "wire", title: "Story 7" });
    expect(post?.body).toContain("Watch it: [The Paper]");
    expect((await news(a.headers)).stories[0].thread).toMatchObject({ postId, mine: false });
    expect((await feed()).stories.map((s: any) => s.title)).toEqual(["Story 1"]);
  });

  it("points to a community only when anyone can find it", async () => {
    const id = `itestgame${Date.now()}`;
    await prisma.lobby.create({ data: { id, name: "The Game", accentColor: "#12AB34" } });
    try {
      paper.games = [
        { ...story(1), lobby: { id } },
        { ...story(2), lobby: { id: "nowhere-at-all" } },
      ];
      const got = (await news()).stories;
      expect(got[0].lobby).toEqual({ id, name: "The Game", accent: "#12AB34" });
      expect(got[1].lobby).toBeUndefined();
      await prisma.lobby.update({ where: { id }, data: { unlisted: true } });
      expect((await news()).stories[0].lobby).toBeUndefined();
    } finally {
      await prisma.lobby.delete({ where: { id } });
    }
  });
});
