import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import forumRoutes from "../../src/routes/forum";
import forumModRoutes from "../../src/routes/forum-mod";
import { createNotification } from "../../src/lib/notifications";
import { resolveMentions } from "../../src/lib/chatHelpers";
import { tellOfComment } from "../../src/lib/threadNews";
import { buildTestApp, testToken, testAuthFromHeader } from "../helpers/buildTestApp";
import { prisma } from "../../src/lib/prisma";

// Until 2027-01-01 nobody was ever told of a reply, in the forum or under a news
// story: the alert went out as a kind the database doesn't have, and was refused.
// So these go all the way to the bell, with nothing made up on the way.
const stamp = Date.now();
const LOBBY = `itest-tnews-${stamp}`;
const handle = (tag: string) => `itest_tn_${tag}_${stamp}`;
let ann: string;
let bob: string;
let cat: string;
let dan: string;
let app: any;

beforeAll(async () => {
  const person = async (tag: string) =>
    (
      await prisma.user.create({
        data: { usernameKey: handle(tag), name: tag },
        select: { id: true },
      })
    ).id;
  [ann, bob, cat, dan] = [
    await person("ann"),
    await person("bob"),
    await person("cat"),
    await person("dan"),
  ];
  await prisma.lobby.create({ data: { id: LOBBY, name: LOBBY, ownerId: bob } });
  const opts: any = {
    authFromHeader: testAuthFromHeader,
    getGlobalRole: async () => "USER",
    canAccessStaff: () => false,
    getLobbyRole: async (id: string) => (id === bob ? "OWNER" : null),
    resolveMentions,
    createNotification,
  };
  app = await buildTestApp(async (x: any) => {
    await forumRoutes(x, opts);
    await forumModRoutes(x, opts);
  });
});

const everyone = () => ({ in: [ann, bob, cat, dan] });
afterEach(async () => {
  await prisma.notification.deleteMany({ where: { userId: everyone() } });
  await prisma.userBlock.deleteMany({ where: { blockerId: everyone() } });
});
afterAll(async () => {
  await app.close();
  await prisma.forumPost.deleteMany({ where: { OR: [{ lobbyId: LOBBY }, { authorId: ann }] } });
  await prisma.forumModAction.deleteMany({ where: { lobbyId: LOBBY } });
  await prisma.lobby.delete({ where: { id: LOBBY } });
  await prisma.user.deleteMany({ where: { id: everyone() } });
  await prisma.$disconnect();
});

const as = (who: string) => ({ authorization: `Bearer ${testToken(who)}` });
const call = async (method: string, url: string, who: string, payload?: object) => {
  const r = await app.inject({ method, url: `/forum/${url}`, headers: as(who), payload });
  expect(r.statusCode, r.body).toBe(200);
  return r.json();
};
/** Ann's post, which she follows as anyone who writes one does. */
const start = async (more: object = {}) =>
  (await call("POST", "posts", ann, { title: "The plan", body: "At 8", lobbyId: LOBBY, ...more }))
    .post.id as string;
const say = async (post: string, who: string, body: string, parentId?: string) =>
  (await call("POST", `posts/${post}/comments`, who, { body, parentId })).comment.id as string;
/** What is in someone's bell, newest first. */
const bell = (who: string) =>
  prisma.notification.findMany({ where: { userId: who }, orderBy: { createdAt: "desc" } });
/** Alerts go out after the answer does. */
const until = (who: string, titles: string[]) =>
  vi.waitFor(async () => expect((await bell(who)).map((n) => n.title)).toEqual(titles), 4000);

describe("a comment is heard of", () => {
  it("by whoever it answers, whoever it names, and whoever follows the thread, once each", async () => {
    const post = await start();
    const first = await say(post, cat, "Eight is late");
    await until(ann, ["cat replied to 'The plan'"]);
    expect((await bell(ann))[0]).toMatchObject({
      type: "MENTION",
      body: "Eight is late",
      actorId: cat,
      actionUrl: `/lobby/${LOBBY}?view=feed&post=${post}#c-${first}`,
      site: "weered",
    });
    expect(await bell(cat)).toEqual([]);

    await prisma.notification.deleteMany({ where: { userId: ann } });
    // Ann follows it and is named, cat is answered and named: one line each.
    const names = `@${handle("ann")} @${handle("cat")} @${handle("bob")} nine then`;
    await say(post, dan, names, first);
    await until(cat, ["dan replied to you"]);
    await until(ann, ["dan mentioned you in a thread"]);
    await until(bob, ["dan mentioned you in a thread"]);
    expect(await bell(dan)).toEqual([]);
  });

  it("outside a lobby, with a link to Weered's own forum", async () => {
    const post = await start({ lobbyId: undefined });
    const c = await say(post, cat, "||He dies|| at the end");
    await until(ann, ["cat replied to 'The plan'"]);
    const [item] = await bell(ann);
    expect(item.actionUrl).toBe(`/forum/${post}#c-${c}`);
    // A spoiler isn't one any more once it's on a phone's lock screen.
    expect(item.body).not.toContain("He dies");
  });

  it("a lively thread is one line in the bell until it's looked at", async () => {
    const post = await start({ title: "A rather long title, longer than forty letters" });
    const first = await say(post, cat, "one");
    await until(ann, ["cat replied to 'A rather long title, longer than forty l...'"]);
    await say(post, dan, "two");
    await until(ann, ["2 new replies to 'A rather long title, longer than forty l...'"]);
    await say(post, cat, "three");
    await until(ann, ["3 new replies to 'A rather long title, longer than forty l...'"]);
    const [item] = await bell(ann);
    // The newest words, and a link to the first they haven't read.
    expect([item.body, item.actionUrl?.endsWith(`#c-${first}`)]).toEqual(["three", true]);

    await prisma.notification.update({ where: { id: item.id }, data: { read: true } });
    await say(post, dan, "four");
    await vi.waitFor(async () => expect(await bell(ann)).toHaveLength(2), 4000);
    expect((await bell(ann))[0].body).toBe("four");
  });

  it("not by someone with a block between them", async () => {
    const post = await start();
    await say(post, cat, "one");
    await until(ann, ["cat replied to 'The plan'"]);
    await prisma.userBlock.create({ data: { blockerId: ann, blockedId: dan } });
    const said = {
      post: { id: post, title: "The plan", lobbyId: LOBBY },
      comment: { id: "c-from-dan", body: "two" },
      answers: cat,
      by: { id: dan, name: "dan" },
      site: "weered",
    };
    await tellOfComment(said, { createNotification, resolveMentions });
    // Cat is told, and ann's line still counts one.
    expect((await bell(cat)).map((n) => n.title)).toEqual(["dan replied to you"]);
    expect((await bell(ann)).map((n) => [n.title, n.body])).toEqual([
      ["cat replied to 'The plan'", "one"],
    ]);
  });
});

describe("the bell says what the thread says", () => {
  /** Cat answers ann, and dan (who follows it too) hears of that. */
  async function talk() {
    const post = await start();
    const top = await say(post, ann, "Who is in?");
    await call("POST", `posts/${post}/subscribe`, dan);
    const c = await say(post, cat, "Not me, you fool", top);
    await until(ann, ["cat replied to you"]);
    await until(dan, ["cat replied to 'The plan'"]);
    return { post, c };
  }

  it("words that are changed change there", async () => {
    const { c } = await talk();
    await call("PATCH", `comments/${c}`, cat, { body: "Not me, my friend" });
    for (const who of [ann, dan]) expect((await bell(who))[0].body).toBe("Not me, my friend");
  });

  it("a comment that's deleted, or taken down, takes its words with it", async () => {
    for (const [method, path, who] of [
      ["DELETE", "", cat],
      ["POST", "/remove", bob],
    ] as const) {
      const { c } = await talk();
      await call(method, `comments/${c}${path}`, who, method === "POST" ? {} : undefined);
      expect(await bell(ann)).toEqual([]);
      // Dan follows the thread, and it's still there.
      expect((await bell(dan)).map((n) => n.body)).toEqual([""]);
      await prisma.notification.deleteMany({ where: { userId: everyone() } });
    }
  });

  it("a thread that's deleted, or taken down, leaves nothing to open", async () => {
    for (const [method, path, who] of [
      ["DELETE", "", ann],
      ["POST", "/remove", bob],
    ] as const) {
      const { post } = await talk();
      await call(method, `posts/${post}${path}`, who, method === "POST" ? {} : undefined);
      expect([await bell(ann), await bell(dan)]).toEqual([[], []]);
    }
  });
});
