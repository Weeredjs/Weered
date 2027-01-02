// A member's professional profile on the network's hosts (lib/proProfile.ts).
//
//   GET   /office/card/:id   their card: title, firm, LinkedIn, the profile, and
//                            their latest posts on the building's open floors
//   PATCH /office/card       { about?, bio?, location?, website?, specialties?,
//                              designations?, languages?, company? }  mine
//
// The read is public, like a business card. Only posts on floors anyone can
// find are listed: a floor reached by its own link (a preview) or a lobby
// elsewhere on Weered never shows up on someone's card here.
import type { FastifyInstance } from "fastify";
import { affiliationOf, readAff } from "../lib/floorAffiliation";
import { prisma } from "../lib/prisma";
import { log } from "../lib/logger";
import { listedFloors } from "../lib/officeFloors";
import { ProProfileError, proOf, savePro } from "../lib/proProfile";
import { openTo } from "../lib/whoGetsIn";

type Opts = {
  authFromHeader: (
    h?: string,
  ) => { id: string; name?: string; guest?: boolean; isGuest?: boolean } | null;
};

const ID = /^[A-Za-z0-9_-]{1,64}$/;

/** The floor someone's firm confirmed them on: its id, name and logo. */
async function confirmedFirm(userId: string) {
  const hit = affiliationOf(readAff(), userId);
  if (!hit || hit.who.status !== "approved") return null;
  const l = await prisma.lobby
    .findUnique({ where: { id: hit.floor }, select: { id: true, name: true, logoUrl: true } })
    .catch(() => null);
  return l ? { floor: l.id, name: l.name, logoUrl: l.logoUrl || null } : null;
}

export default async function proProfileRoutes(app: FastifyInstance, opts: Opts) {
  const { authFromHeader } = opts;

  app.get(
    "/office/card/:id",
    { config: { rateLimit: { max: 90, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const id = String((req.params as any)?.id || "");
      if (!ID.test(id)) return reply.code(400).send({ ok: false, error: "bad_id" });
      const u: any = await prisma.user.findUnique({
        where: { id },
        select: {
          id: true,
          name: true,
          avatar: true,
          isGuest: true,
          banned: true,
          deletedAt: true,
          createdAt: true,
          proTitle: true,
          proFirm: true,
          proLink: true,
        } as any,
      });
      // A deleted account has no card (hardening 2026-12-11).
      if (!u || u.isGuest || u.banned || u.deletedAt)
        return reply.code(404).send({ ok: false, error: "not_found" });

      const floors = listedFloors("").map((f) => f.id);
      let posts: any[] = [];
      let postCount = 0;
      let replyCount = 0;
      if (floors.length) {
        // What they said on a floor shows to whoever may be on that floor.
        const on = {
          removedAt: null,
          lobbyId: { in: floors },
          lobby: openTo(authFromHeader(req.headers.authorization)?.id),
        };
        const where = { ...on, authorId: id };
        try {
          const [rows, nPosts, nReplies] = await Promise.all([
            prisma.forumPost.findMany({
              where,
              orderBy: { createdAt: "desc" },
              take: 6,
              select: {
                id: true,
                title: true,
                category: true,
                createdAt: true,
                commentCount: true,
                score: true,
                lobbyId: true,
                lobby: { select: { name: true } },
              },
            }),
            prisma.forumPost.count({ where }),
            prisma.forumComment.count({
              where: { authorId: id, removedAt: null, post: on },
            }),
          ]);
          posts = rows.map((p: any) => ({
            id: p.id,
            title: p.title,
            category: p.category,
            createdAt: p.createdAt,
            comments: p.commentCount,
            score: p.score,
            where: p.lobby?.name || "",
            floor: p.lobbyId,
          }));
          postCount = nPosts;
          replyCount = nReplies;
        } catch (e) {
          log.error("[office card posts]", e);
        }
      }

      reply.header("Cache-Control", "no-store");
      return reply.send({
        ok: true,
        card: {
          id: u.id,
          name: u.name,
          avatar: u.avatar || null,
          since: u.createdAt,
          title: u.proTitle || "",
          firm: u.proFirm || "",
          link: u.proLink || "",
        },
        pro: proOf(id),
        // Their firm, only once its floor's owner (or its domain) has confirmed
        // it (lib/floorAffiliation.ts).
        affiliation: await confirmedFirm(id),
        posts,
        counts: { posts: postCount, replies: replyCount },
      });
    },
  );

  app.patch(
    "/office/card",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u || u.guest || u.isGuest)
        return reply.code(401).send({ ok: false, error: "unauthorized" });
      const body = (req as any).body;
      if (!body || typeof body !== "object")
        return reply.code(400).send({ ok: false, error: "nothing_to_update" });
      try {
        return reply.send({ ok: true, pro: savePro(u.id, body) });
      } catch (e) {
        if (e instanceof ProProfileError)
          return reply.code(400).send({ ok: false, error: "bad_field", message: e.message });
        log.error("[office card save]", e);
        return reply.code(500).send({ ok: false, error: "save_failed" });
      }
    },
  );
}
