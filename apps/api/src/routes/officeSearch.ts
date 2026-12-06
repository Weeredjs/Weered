// Reply All's own search (James 2026-12-06: "Should we have a search bar? Up
// top like weered?" ... "Giver.").
//
//   GET /office/search?q=   signed-in members only
//
// People, floors, rooms and forum posts, and only what the asker may see:
// - people are Reply All's (signed up here, a card filled in, or on one of its
//   floors), never Weered's gamers; their confirmed firm stands in for the typed one;
// - floors are the directory's (never a preview), plus any the asker is on;
// - rooms are on those floors, never someone's private room;
// - posts are the Commons' and those of the floors the asker is on.
import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma";
import { officeFloors } from "../lib/officeFloors";
import { listedFor } from "../lib/officeRoomAccess";
import { affiliationOf, readAff } from "../lib/floorAffiliation";
import { proIdsMatching, proOf } from "../lib/proProfile";
import { OFFICE_SOURCE } from "../lib/officeMember";

type Opts = { authFromHeader: (h?: string) => any };
const ci = (q: string) => ({ contains: q, mode: "insensitive" as const });

export default async function officeSearchRoutes(app: FastifyInstance, opts: Opts) {
  app.get(
    "/office/search",
    { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } },
    async (req, reply) => {
      reply.header("Cache-Control", "no-store");
      const u = opts.authFromHeader((req.headers as any)?.authorization);
      if (!u || u.guest || u.isGuest) return reply.code(401).send({ ok: false, error: "sign_in" });
      const q = String(((req.query || {}) as any).q || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 60);
      if (q.length < 2)
        return reply.send({ ok: true, people: [], floors: [], rooms: [], posts: [] });

      // The building: the Commons and the firms' floors (not Weered's own
      // lobbies lent to it as shared spaces).
      const all = officeFloors().filter((f) => f.tier !== "space");
      const mine = new Set(
        (
          await prisma.lobbyMember.findMany({
            where: { userId: u.id, lobbyId: { in: all.map((f) => f.id) } },
            select: { lobbyId: true },
          })
        ).map((m) => m.lobbyId),
      );
      const seen = all.filter((f) => !f.preview || mine.has(f.id)).map((f) => f.id);

      // Reply All's people.
      const onFloors = (
        await prisma.lobbyMember.findMany({
          where: { lobbyId: { in: all.map((f) => f.id) } },
          select: { userId: true },
          distinct: ["userId"],
          take: 5000,
        })
      ).map((m) => m.userId);
      const byCreds = proIdsMatching(q);
      const people = await prisma.user.findMany({
        where: {
          isGuest: false,
          banned: false,
          deletedAt: null,
          OR: [{ name: ci(q) }, { proTitle: ci(q) }, { proFirm: ci(q) }, { id: { in: byCreds } }],
          AND: [
            {
              OR: [
                { signupSource: OFFICE_SOURCE },
                { proTitle: { not: null } },
                { proFirm: { not: null } },
                { id: { in: onFloors } },
              ],
            },
          ],
        },
        select: { id: true, name: true, avatar: true, proTitle: true, proFirm: true },
        take: 8,
      });
      const aff = readAff();
      const affFloors = new Map<string, string>();
      for (const p of people) {
        const h = affiliationOf(aff, p.id);
        if (h && h.who.status === "approved") affFloors.set(p.id, h.floor);
      }

      const [floors, rooms, posts, firmNames] = await Promise.all([
        prisma.lobby.findMany({
          where: { id: { in: seen }, deletedAt: null, name: ci(q) },
          select: { id: true, name: true, logoUrl: true },
          take: 6,
        }),
        prisma.room.findMany({
          where: { lobbyId: { in: seen }, name: ci(q) },
          select: { id: true, name: true, lobbyId: true },
          take: 20,
        }),
        prisma.forumPost.findMany({
          where: {
            removedAt: null,
            lobbyId: { in: ["commons", ...seen.filter((id) => mine.has(id))] },
            OR: [{ title: ci(q) }, { body: ci(q) }],
          },
          select: { id: true, title: true, lobbyId: true, createdAt: true },
          orderBy: { createdAt: "desc" },
          take: 6,
        }),
        prisma.lobby.findMany({
          where: { id: { in: [...new Set([...affFloors.values(), ...seen])] } },
          select: { id: true, name: true },
        }),
      ]);
      const nameOf = new Map(firmNames.map((l) => [l.id, l.name]));

      return reply.send({
        ok: true,
        people: people.map((p) => {
          const fl = affFloors.get(p.id);
          return {
            id: p.id,
            name: p.name,
            avatar: p.avatar || null,
            title: p.proTitle || "",
            firm: (fl && nameOf.get(fl)) || p.proFirm || "",
            confirmed: !!fl,
            credentials: proOf(p.id).designations.join(", "),
          };
        }),
        floors: floors.map((l) => ({ id: l.id, name: l.name, logoUrl: l.logoUrl || null })),
        rooms: rooms
          .filter((r) => listedFor(r.id, u.id))
          .slice(0, 6)
          .map((r) => ({
            id: r.id,
            name: r.name,
            floor: r.lobbyId,
            floorName: nameOf.get(String(r.lobbyId)) || "",
          })),
        posts: posts.map((p) => ({
          id: p.id,
          title: p.title,
          floor: p.lobbyId,
          floorName:
            nameOf.get(String(p.lobbyId)) || (p.lobbyId === "commons" ? "The Commons" : ""),
          at: p.createdAt,
        })),
      });
    },
  );
}
