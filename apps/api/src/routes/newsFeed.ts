import type { FastifyInstance } from "fastify";
import type { GlobalRole } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { swallow } from "../lib/logger";
import { roleHere } from "../lib/floorStaff";
import { canAccessStaff, canModLobby, getGlobalRole } from "../lib/lobbyAuth";
import { refusedHere } from "../lib/lobbyBanGate";
import { FEED_ROOM, newsFeed, threadFor, type FeedName } from "../lib/newsFeed";

// Reply All's front page: all the top news, or benefits news alone, each story
// opening out into its comments. The stories come from lib/newsFeed.ts; what
// people say about one is a thread in the Commons' forum, so its replies,
// votes, reports, moderation and alerts are the forum's own (routes/forum.ts).
//
// Weered's Home has the gaming news the same way, its threads in Weered's own
// forum.

type Opts = {
  authFromHeader: (h?: string) => { id: string; name: string; guest?: boolean } | null;
};

/** May they take a story off this page? Whoever moderates the forum its
 *  threads are in (routes/forum-mod.ts asks the same when they do). */
async function keeps(of: FeedName, userId: string): Promise<boolean> {
  const room = FEED_ROOM[of];
  const role = roleHere(await getGlobalRole(userId), userId, room) as GlobalRole;
  return room ? canModLobby(userId, room, role) : canAccessStaff(role);
}

const PER_MINUTE = (max: number) => ({ config: { rateLimit: { max, timeWindow: "1 minute" } } });

export default async function newsFeedRoutes(app: FastifyInstance, opts: Opts) {
  const member = (req: any) => {
    const u: any = opts.authFromHeader(req.headers?.authorization);
    return u && !u.guest && !u.isGuest ? u : null;
  };

  const send = async (of: FeedName, req: any, reply: any) => {
    const id = member(req)?.id || "";
    const [feed, mod] = await Promise.all([newsFeed(of, id), id ? keeps(of, id) : false]);
    // The viewer's own likes are in it.
    reply.header("Cache-Control", "private, no-store");
    return reply.send({ ok: true, ...feed, mod });
  };

  app.get("/office/feed", PER_MINUTE(120), async (req, reply) =>
    send((req.query as any)?.of === "benefits" ? "benefits" : "top", req, reply),
  );
  app.get("/home/news", PER_MINUTE(120), async (req, reply) => send("gaming", req, reply));

  // The thread under a story, opened by the first person with something to say.
  // Only a story that is on the feed can have one: the page sends its link, and
  // the headline and the rest are the server's own.
  const thread = async (feeds: FeedName[], req: any, reply: any) => {
    const u = member(req);
    if (!u) return reply.code(401).send({ ok: false, error: "sign_in" });
    if (await refusedHere(reply, FEED_ROOM[feeds[0]], u.id)) return reply;
    const postId = await threadFor(String(req.body.link), feeds);
    if (!postId) return reply.code(404).send({ ok: false, error: "story_gone" });
    const post = await prisma.forumPost
      .findUnique({ where: { id: postId }, select: { removedAt: true } })
      .catch((e) => {
        swallow(e);
        return null;
      });
    // A moderator took this story off the page.
    if (!post || post.removedAt) return reply.code(404).send({ ok: false, error: "story_gone" });
    return reply.send({ ok: true, postId });
  };
  const LINK = {
    ...PER_MINUTE(20),
    schema: { body: z.object({ link: z.string().min(8).max(2000) }) },
  };
  app.post("/office/feed/thread", LINK, async (req, reply) =>
    thread(["top", "benefits"], req, reply),
  );
  app.post("/home/news/thread", LINK, async (req, reply) => thread(["gaming"], req, reply));
}
