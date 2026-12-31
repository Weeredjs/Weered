import type { FastifyInstance } from "fastify";
import type { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { everOfficeFloor } from "../lib/officeFloors";
import { roomKeptFromFriends } from "../lib/roomState";

const ANNOUNCED = 8;

/** Announcements of the last six weeks, newest first: news, not history (a Home
 *  full of 200-day-old posts read as a dead place). */
const recentAnnouncements = (where: Prisma.ForumPostWhereInput) =>
  prisma.forumPost.findMany({
    where: {
      ...where,
      category: "ANNOUNCEMENT",
      removedAt: null,
      createdAt: { gte: new Date(Date.now() - 42 * 86400_000) },
    },
    orderBy: { createdAt: "desc" },
    take: ANNOUNCED,
    select: { id: true, title: true, lobbyId: true, authorName: true, createdAt: true },
  });

/** One with its community; without one it is Weered's own. */
const announcementRow = (
  p: Awaited<ReturnType<typeof recentAnnouncements>>[number],
  lobby: { name: string; logoUrl: string | null } | null | undefined,
) => ({
  id: p.id,
  title: p.title,
  lobbyId: lobby ? p.lobbyId : "",
  lobbyName: lobby ? lobby.name || p.lobbyId : "Weered",
  logoUrl: lobby?.logoUrl || null,
  authorName: p.authorName || "",
  createdAt: p.createdAt,
});

export function registerMeHome(
  app: FastifyInstance,
  opts: { authFromHeader: (h?: string) => any; rooms: Map<string, any> },
) {
  const { authFromHeader, rooms } = opts;
  // A member's Home: the latest announcements, and the rooms with people in
  // them. Both from the communities they belong to; Reply All's floors are a
  // product of their own and stay out of Weered's Home. Weered's own
  // announcements are in it for everyone.
  app.get("/me/home", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const u = authFromHeader((req as any).headers?.authorization);
    const own = await recentAnnouncements({ OR: [{ lobbyId: null }, { lobbyId: "lobby" }] });
    const none = {
      ok: true,
      member: false,
      announcements: own.map((p) => announcementRow(p, null)),
      live: [],
    };
    if (!u) return reply.send(none);
    const ms = await prisma.lobbyMember.findMany({
      where: { userId: u.id },
      select: { lobbyId: true },
      take: 200,
    });
    const ids = ms
      .map((m: any) => String(m.lobbyId))
      .filter((id) => id && id !== "lobby" && !everOfficeFloor(id));
    if (!ids.length) return reply.send(none);
    const lobbies = await prisma.lobby.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: { id: true, name: true, logoUrl: true, accentColor: true },
    });
    if (!lobbies.length) return reply.send(none);
    const byId = new Map<string, any>(lobbies.map((l: any) => [l.id, l]));
    const posts = [...own, ...(await recentAnnouncements({ lobbyId: { in: [...byId.keys()] } }))]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, ANNOUNCED);
    const live: any[] = [];
    for (const r of rooms.values() as Iterable<any>) {
      const lobbyId = String(r?.lobbyId || "");
      if (!byId.has(lobbyId)) continue;
      // Named with who's in it, so only a room they could see into: not one
      // behind a rank, a password or a lock.
      if (roomKeptFromFriends(String(r.roomId), r)) continue;
      const people = [...(r.users?.values?.() || [])].filter(
        (p: any) => p?.id && p.id !== "operator",
      );
      if (!people.length) continue;
      const l = byId.get(lobbyId);
      live.push({
        roomId: r.roomId,
        name: r.roomId === lobbyId ? "Lobby" : String(r.name || r.roomId),
        lobbyId,
        lobbyName: l.name || lobbyId,
        accent: l.accentColor || null,
        count: people.length,
        names: people.slice(0, 3).map((p: any) => String(p.name || "Someone").slice(0, 40)),
        locked: !!r.locked,
      });
    }
    live.sort((a, b) => b.count - a.count);
    return reply.send({
      ok: true,
      member: true,
      announcements: posts.map((p) => announcementRow(p, byId.get(p.lobbyId || ""))),
      live: live.slice(0, 8),
    });
  });
}
