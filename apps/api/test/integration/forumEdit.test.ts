import { afterAll, beforeAll, describe, expect, it } from "vitest";
import forumRoutes from "../../src/routes/forum";
import forumModRoutes from "../../src/routes/forum-mod";
import { buildTestApp, testToken, testAuthFromHeader } from "../helpers/buildTestApp";
import { prisma } from "../../src/lib/prisma";

// Until 2026-12-29 nothing said in the forum could be changed once it was up:
// not a post, nor a comment, nor a word under a news story.
const stamp = Date.now();
const LOBBY = `itest-fedit-${stamp}`;
let ann: string;
let bob: string;
let staff: string;
let app: any;
let role: string | null = null;
let alerts = 0;

beforeAll(async () => {
  const person = async (tag: string, more: object = {}) =>
    (
      await prisma.user.create({
        data: { usernameKey: `itest_fedit_${tag}_${stamp}`, name: tag, ...more },
        select: { id: true },
      })
    ).id;
  [ann, bob, staff] = [
    await person("ann"),
    await person("bob"),
    await person("staff", { globalRole: "STAFF" }),
  ];
  process.env.AUTOMOD_USER_ID = staff;
  await prisma.lobby.create({ data: { id: LOBBY, name: LOBBY, ownerId: bob } });
  const opts: any = {
    authFromHeader: testAuthFromHeader,
    getGlobalRole: async () => "USER",
    canAccessStaff: () => false,
    getLobbyRole: async (id: string) => (id === bob ? role : null),
    resolveMentions: async () => [{ id: bob }],
    createNotification: async () => void alerts++,
  };
  app = await buildTestApp(async (x: any) => {
    await forumRoutes(x, opts);
    await forumModRoutes(x, opts);
  });
});

afterAll(async () => {
  delete process.env.AUTOMOD_USER_ID;
  await app.close();
  await prisma.forumPost.deleteMany({ where: { lobbyId: LOBBY } });
  await prisma.forumAutoModRule.deleteMany({ where: { lobbyId: LOBBY } });
  await prisma.lobby.delete({ where: { id: LOBBY } });
  await prisma.user.deleteMany({ where: { id: { in: [ann, bob, staff] } } });
  await prisma.$disconnect();
});

const by = (id: string) => ({ authorization: `Bearer ${testToken(id)}` });
const post = (more: object = {}) =>
  prisma.forumPost.create({
    data: { title: "Teh plan", body: "Meet at 8", lobbyId: LOBBY, authorId: ann, ...more } as any,
  });
const comment = (postId: string, more: object = {}) =>
  prisma.forumComment.create({ data: { postId, authorId: ann, body: "see you tehre", ...more } });
const change = (what: "posts" | "comments", id: string, who: string | null, payload: object) =>
  app.inject({
    method: "PATCH",
    url: `/forum/${what}/${id}`,
    headers: who ? by(who) : {},
    payload,
  });
const read = async (id: string, who?: string) =>
  (
    await app.inject({ method: "GET", url: `/forum/posts/${id}`, headers: who ? by(who) : {} })
  ).json();

describe("changing what you said in the forum", () => {
  it("a comment, by whoever wrote it; the thread says it was changed", async () => {
    const p = await post();
    const c = await comment(p.id);
    expect((await read(p.id)).comments[0].editedAt).toBeNull();

    const r = await change("comments", c.id, ann, { body: "  see you there @bob  " });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().comment).toMatchObject({ body: "see you there @bob", removed: false });
    const [now] = (await read(p.id)).comments;
    expect(now.body).toBe("see you there @bob");
    expect(now.editedAt).toBeTruthy();
    // New words don't call anyone over again.
    expect(alerts).toBe(0);
  });

  it("a post, by whoever wrote it: its title, its words, or both", async () => {
    const p = await post();
    expect((await change("posts", p.id, ann, { title: "The plan" })).statusCode).toBe(200);
    expect((await read(p.id)).post).toMatchObject({ title: "The plan", body: "Meet at 8" });
    await change("posts", p.id, ann, { body: "Meet at 9" });
    const { post: now } = await read(p.id);
    expect(now).toMatchObject({ title: "The plan", body: "Meet at 9" });
    expect(now.editedAt).toBeTruthy();
  });

  it("saving the same words marks nothing", async () => {
    const p = await post();
    const c = await comment(p.id);
    expect((await change("comments", c.id, ann, { body: "see you tehre " })).statusCode).toBe(200);
    expect((await change("posts", p.id, ann, { title: p.title, body: p.body })).statusCode).toBe(
      200,
    );
    const { post: now, comments } = await read(p.id);
    expect([now.editedAt, comments[0].editedAt]).toEqual([null, null]);
  });

  it("nobody else can, not even who runs the place", async () => {
    const p = await post();
    const c = await comment(p.id);
    role = "OWNER";
    try {
      for (const [what, id, to] of [
        ["posts", p.id, { body: "I love it here" }],
        ["comments", c.id, { body: "I love it here" }],
      ] as const) {
        const theirs = await change(what, id, bob, to);
        expect([theirs.statusCode, theirs.json().error]).toEqual([403, "not_yours"]);
        expect((await change(what, id, null, to)).statusCode).toBe(401);
      }
      // What a moderator could always do through the same address still works,
      // and still isn't the author's to do.
      expect((await change("posts", p.id, ann, { pinned: true })).statusCode).toBe(403);
      expect((await change("posts", p.id, bob, { pinned: true })).statusCode).toBe(200);
    } finally {
      role = null;
    }
    const { post: now, comments } = await read(p.id);
    expect([now.body, now.pinned, comments[0].body]).toEqual(["Meet at 8", true, "see you tehre"]);
  });

  it("not once it's taken down, the thread is closed, or they're banned", async () => {
    const down = await post({ removedAt: new Date(), removedById: bob });
    expect((await change("posts", down.id, ann, { body: "x" })).json().error).toBe("taken_down");
    const p = await post();
    const gone = await comment(p.id, { removedAt: new Date(), removedById: bob });
    expect((await change("comments", gone.id, ann, { body: "x" })).json().error).toBe("taken_down");

    const closed = await post({ locked: true });
    const said = await comment(closed.id);
    expect((await change("posts", closed.id, ann, { body: "x" })).statusCode).toBe(403);
    expect((await change("comments", said.id, ann, { body: "x" })).statusCode).toBe(403);

    const theirs = await post({ authorId: staff });
    await prisma.lobbyBan.create({ data: { lobbyId: LOBBY, userId: staff } as any });
    expect((await change("posts", theirs.id, staff, { body: "x" })).json().error).toBe(
      "lobby_banned",
    );
    expect((await change("comments", "nope", ann, { body: "x" })).statusCode).toBe(404);
    expect((await change("posts", "nope", ann, { body: "x" })).statusCode).toBe(404);
  });

  it("holds new words to what a new post is held to", async () => {
    const p = await post();
    const c = await comment(p.id);
    for (const to of [{ title: " " }, { body: "" }, { title: "x".repeat(201) }])
      expect((await change("posts", p.id, ann, to)).statusCode).toBe(400);
    expect((await change("posts", p.id, ann, { body: "x".repeat(10_001) })).statusCode).toBe(400);
    for (const body of [" ", "x".repeat(5_001)])
      expect((await change("comments", c.id, ann, { body })).statusCode).toBe(400);
    expect((await change("comments", c.id, ann, {})).statusCode).toBe(400);

    const rule = (action: string, word: string) =>
      prisma.forumAutoModRule.create({
        data: {
          lobbyId: LOBBY,
          name: word,
          kind: "WORD_BLOCK",
          action,
          config: { words: [word] },
          createdById: bob,
        } as any,
      });
    await rule("REMOVE", "casino");
    await rule("REPORT", "flagme");
    const refused = await change("comments", c.id, ann, { body: "try my casino" });
    expect([refused.statusCode, refused.json().error, refused.json().reason]).toEqual([
      400,
      "automod_blocked",
      "blocked word: casino",
    ]);
    // One line in the queue, however often it's changed.
    await change("comments", c.id, ann, { body: "flagme" });
    await change("comments", c.id, ann, { body: "flagme again" });
    expect(await prisma.forumReport.count({ where: { commentId: c.id } })).toBe(1);
  });

  it("a report keeps the words it was about", async () => {
    const p = await post();
    const c = await comment(p.id, { body: "something vile" });
    const report = (on: object, more: object = {}) =>
      prisma.forumReport.create({
        data: { ...on, reporterId: bob, reason: "HARASSMENT", ...more } as any,
      });
    const [open, settled, onPost] = [
      await report({ commentId: c.id }),
      await report({ commentId: c.id }, { status: "DISMISSED" }),
      await report({ postId: p.id }),
    ];
    await change("comments", c.id, ann, { body: "something nice" });
    await change("comments", c.id, ann, { body: "something nicer" });
    await change("posts", p.id, ann, { title: "The plan" });
    const said = async (id: string) =>
      (await prisma.forumReport.findUniqueOrThrow({ where: { id } })).said;
    expect([await said(open.id), await said(settled.id), await said(onPost.id)]).toEqual([
      "something vile",
      null,
      "Teh plan\n\nMeet at 8",
    ]);
  });
});

describe("a comment that's deleted", () => {
  const press = async (method: "POST" | "DELETE", path: string, who: string) => {
    const payload = method === "POST" ? { reason: "" } : undefined;
    const r = await app.inject({
      method,
      url: `/forum/comments/${path}`,
      headers: by(who),
      payload,
    });
    expect(r.statusCode, r.body).toBe(200);
  };

  it("is gone for everyone, whoever wrote it too, but for a gap over its answers", async () => {
    const p = await post({ commentCount: 3 });
    const top = await comment(p.id, { body: "first" });
    const under = { parentId: top.id, depth: 1, path: `${top.id}/`, authorId: bob };
    const answer = await comment(p.id, { ...under, body: "an answer" });
    const alone = await comment(p.id, { body: "never mind" });
    await press("DELETE", top.id, ann);
    await press("DELETE", alone.id, ann);
    for (const who of [ann, bob, undefined]) {
      const { comments, post: now } = await read(p.id, who);
      expect(comments).toHaveLength(1);
      expect(comments[0]).toMatchObject({ id: top.id, gone: true, body: "", authorName: "" });
      expect(comments[0].children).toMatchObject([{ id: answer.id, body: "an answer" }]);
      expect(now.commentCount).toBe(1);
    }
    await press("DELETE", answer.id, bob);
    expect((await read(p.id)).comments).toEqual([]);
  });

  it("taken down by a moderator, whoever wrote it sees that; put back, it counts again", async () => {
    const p = await post({ commentCount: 1 });
    const c = await comment(p.id, { body: "out of line" });
    role = "OWNER";
    try {
      await press("POST", `${c.id}/remove`, bob);
      await press("POST", `${c.id}/remove`, bob);
      for (const who of [ann, bob])
        expect((await read(p.id, who)).comments).toMatchObject([
          { body: "out of line", removed: true, gone: false },
        ]);
      const theirs = await read(p.id);
      expect([theirs.comments, theirs.post.commentCount]).toEqual([[], 0]);
      await press("POST", `${c.id}/restore`, bob);
      expect((await read(p.id)).post.commentCount).toBe(1);
    } finally {
      role = null;
    }
  });
});
