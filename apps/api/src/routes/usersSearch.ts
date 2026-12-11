import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma";
import { hostOfRequest } from "../lib/siteHost";
import { OFFICE_SOURCE, isOfficeHost } from "../lib/officeMember";

// Public user search (extracted from index.ts). Stateless, unauthenticated.
export default async function usersSearchRoutes(app: FastifyInstance) {
  app.get("/users/search", async (req, reply) => {
    const q = String((req.query as any).q ?? "").trim();
    if (!q || q.length < 2) return reply.send({ ok: true, users: [] });
    // Someone who joined at the office is found from the office, not from
    // Weered: a broker's name and picture are not for the gaming side
    // (lib/officeMember.ts). Null counts as "not the office", said outright,
    // because "not equal" alone leaves out every account with no source.
    const fromOffice = isOfficeHost(hostOfRequest(req));
    const users = await prisma.user.findMany({
      where: {
        AND: [
          {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { usernameKey: { contains: q.toLowerCase() } },
            ],
          },
          ...(fromOffice
            ? []
            : [{ OR: [{ signupSource: null }, { signupSource: { not: OFFICE_SOURCE } }] }]),
        ],
        banned: false,
        isGuest: false,
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
        usernameKey: true,
        avatar: true,
        avatarColor: true,
        tier: true,
        notoriety: true,
      },
      orderBy: { notoriety: "desc" },
      take: 25,
    });
    return reply.send({ ok: true, users });
  });
}
