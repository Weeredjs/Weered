import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma";
import { everOfficeFloor } from "../lib/officeFloors";
import { roomKeptFromFriends } from "../lib/roomState";

export function registerMeHome(
  app: FastifyInstance,
  opts: { authFromHeader: (h?: string) => any; rooms: Map<string, any> },
) {
  const { authFromHeader, rooms } = opts;
  // A member's Home (r/weered review, 2026-12-10: "a panel showing the most
  // recent announcements made in the lobbies that you're currently in ...
  // Another panel could list currently active rooms in any lobbies you're
  // in"). Both from the communities they belong to; Reply All's floors are a
  // product of their own and stay out of Weered's Home.
  app.get("/me/home", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const u = authFromHeader((req as any).headers?.authorization);
    const none = { ok: true, member: false, announcements: [], live: [] };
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
    const posts = await prisma.forumPost.findMany({
      // News, not history: the last six weeks (a Home full of 200-day-old
      // posts read as a dead place, James's screen 2026-12-10).
      where: {
        lobbyId: { in: [...byId.keys()] },
        category: "ANNOUNCEMENT",
        removedAt: null,
        createdAt: { gte: new Date(Date.now() - 42 * 86400_000) },
      },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { id: true, title: true, lobbyId: true, authorName: true, createdAt: true },
    });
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
      announcements: posts.map((p: any) => ({
        id: p.id,
        title: p.title,
        lobbyId: p.lobbyId,
        lobbyName: byId.get(p.lobbyId)?.name || p.lobbyId,
        logoUrl: byId.get(p.lobbyId)?.logoUrl || null,
        authorName: p.authorName || "",
        createdAt: p.createdAt,
      })),
      live: live.slice(0, 8),
    });
  });
}
