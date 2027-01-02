import type { FastifyInstance } from "fastify";
import { publicModuleConfig } from "../lib/publicModuleConfig";
import { prisma } from "../lib/prisma";
import { officeListed } from "../lib/officeRoomAccess";
import { isStaffUser } from "../lib/isStaffUser";
import { openTo } from "../lib/whoGetsIn";

// The header search: pinned lobbies by name or keyword, rooms by name, and
// — for whoever is allowed to find them — unlisted lobbies. Split out of
// lobbies.ts when it crossed the 1500-line tripwire; nothing else changed.

type Opts = {
  authFromHeader: (h?: string) => { id: string; name: string } | null;
};

export default async function lobbySearchRoutes(app: FastifyInstance, opts: Opts) {
  const { authFromHeader } = opts;

  app.get("/lobbies/search", async (req, reply) => {
    const q = String((req.query as any).q ?? "")
      .trim()
      .toLowerCase();
    if (!q || q.length < 2) return reply.send({ ok: true, pinned: [], rooms: [] });
    const viewer = authFromHeader((req as any).headers?.authorization);
    return reply.send({ ok: true, ...(await findLobbiesAndRooms(q, viewer)) });
  });
}

/**
 * Lobbies by name or keyword and rooms by name, for a lower-cased query of two
 * or more characters. Shared with the bar's search (routes/search.ts), so both
 * keep the same rules about unlisted lobbies.
 */
export async function findLobbiesAndRooms(
  q: string,
  viewer: { id: string } | null,
): Promise<{ pinned: any[]; rooms: any[] }> {
  // Unlisted lobbies are absent from Browse and never pinned, which made
  // them unreachable from inside the desktop app (no address bar). They
  // are still URL-reachable by anyone, so an EXACT id or name finds one
  // for everyone; staff and the lobby's own members get a partial match.
  const staff = viewer ? await isStaffUser(viewer.id).catch(() => false) : false;
  const memberOf = viewer
    ? (
        await prisma.lobbyMember
          .findMany({ where: { userId: viewer.id }, select: { lobbyId: true } })
          .catch(() => [])
      ).map((m) => m.lobbyId)
    : [];
  const unlistedWhere = {
    unlisted: true,
    deletedAt: null,
    OR: [
      { id: q },
      { name: { equals: q, mode: "insensitive" as const } },
      ...(staff
        ? [{ name: { contains: q, mode: "insensitive" as const } }, { id: { contains: q } }]
        : []),
      ...(memberOf.length
        ? [{ id: { in: memberOf }, name: { contains: q, mode: "insensitive" as const } }]
        : []),
    ],
  };
  const visibleUnlisted = staff
    ? { unlisted: true, deletedAt: null }
    : memberOf.length
      ? { unlisted: true, deletedAt: null, id: { in: memberOf } }
      : { unlisted: true, deletedAt: null, id: q };

  const [allPinned, listedHits, matchingRooms, unlistedHits] = await Promise.all([
    prisma.lobby.findMany({
      where: { pinned: true, deletedAt: null },
      select: {
        id: true,
        name: true,
        description: true,
        verified: true,
        moduleType: true,
        moduleConfig: true,
        keywords: true,
        accentColor: true,
        logoUrl: true,
        bannerUrl: true,
        websiteUrl: true,
        ownerId: true,
        _count: { select: { rooms: true, members: true } },
      },
      take: 100,
    }),
    // Listed lobbies that aren't pinned: they're in Downtown, so search finds
    // them too. Name or id.
    prisma.lobby.findMany({
      where: {
        pinned: false,
        unlisted: false,
        deletedAt: null,
        OR: [{ name: { contains: q, mode: "insensitive" } }, { id: { contains: q.toLowerCase() } }],
      },
      select: {
        id: true,
        name: true,
        description: true,
        verified: true,
        moduleType: true,
        moduleConfig: true,
        keywords: true,
        accentColor: true,
        logoUrl: true,
        bannerUrl: true,
        websiteUrl: true,
        ownerId: true,
        _count: { select: { rooms: true, members: true } },
      },
      take: 20,
    }),
    prisma.room.findMany({
      // The lobby filter matters as much as the pinned one above: a room
      // search returns its lobby's name, logo and accent, so without this an
      // unlisted lobby leaks through its own room names. A lobby waiting out
      // its deletion hold keeps its rooms out too, and one with its own way in
      // keeps them for those who are in it.
      where: {
        name: { contains: q, mode: "insensitive" },
        lobby: { unlisted: false, deletedAt: null, ...openTo(viewer?.id) },
      },
      select: {
        id: true,
        name: true,
        locked: true,
        lobbyId: true,
        lobby: { select: { id: true, name: true, accentColor: true, logoUrl: true } },
        _count: { select: { members: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: 20,
    }),
    prisma.lobby.findMany({
      where: unlistedWhere,
      select: {
        id: true,
        name: true,
        description: true,
        verified: true,
        unlisted: true,
        moduleType: true,
        moduleConfig: true,
        keywords: true,
        accentColor: true,
        logoUrl: true,
        bannerUrl: true,
        websiteUrl: true,
        ownerId: true,
        _count: { select: { rooms: true, members: true } },
      },
      take: 10,
    }),
  ]);

  // Rooms inside an unlisted lobby the viewer is allowed to see. The main
  // room query above excludes unlisted lobbies so a name never leaks; this
  // adds back exactly the ones that are the viewer's to find.
  const unlistedRooms =
    staff || memberOf.length
      ? await prisma.room.findMany({
          where: { name: { contains: q, mode: "insensitive" }, lobby: visibleUnlisted },
          select: {
            id: true,
            name: true,
            locked: true,
            lobbyId: true,
            lobby: { select: { id: true, name: true, accentColor: true, logoUrl: true } },
            _count: { select: { members: true } },
          },
          orderBy: { updatedAt: "desc" },
          take: 10,
        })
      : [];

  const pinned = (allPinned as any[]).filter((l: any) => {
    const kws: string[] = Array.isArray(l.keywords) ? l.keywords : [];
    return (
      l.name.toLowerCase().includes(q) ||
      kws.some((kw: string) => kw.toLowerCase().includes(q) || q.includes(kw.toLowerCase()))
    );
  });

  // moduleConfig goes out without its private va block (see publicModuleConfig).
  const scrub = (x: any) =>
    x && typeof x === "object" && "moduleConfig" in x
      ? { ...x, moduleConfig: publicModuleConfig(x.moduleConfig) }
      : x;
  return {
    pinned: [...unlistedHits, ...pinned, ...listedHits].map(scrub),
    // Never a private room, or a member's office that floats, to someone who
    // wouldn't see it on the floor's own list.
    rooms: officeListed([...unlistedRooms, ...matchingRooms], viewer).map(scrub),
  };
}
