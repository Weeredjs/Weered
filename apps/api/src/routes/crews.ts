import { bearerToken } from "../lib/sessionToken";
import { log, swallow } from "../lib/logger";
import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma";
import { resolveUserNames, displayName } from "../lib/userNames";
import { cleanCrewTag, isUniqueClash, looksLikeTag } from "../lib/crewTag";
import { crewImageOk } from "../lib/ownImages";
import { blockedEitherWay } from "../lib/blocks";
import { roomKeptFromFriends } from "../lib/roomState";
import { handOffCrew } from "../lib/crewOwner";
import { z } from "zod";
import { listLimit } from "../lib/listLimit";
import { isOfficeHost } from "../lib/officeMember";
import { hostOfRequest } from "../lib/siteHost";
import { crewsOfThisSite, firmTeams, teamNews } from "../lib/teamSite";
import { alertPage } from "../lib/messageSite";
import type { CreateNotification } from "../lib/notifications";

const tagTaken = (tag: string) => ({
  ok: false,
  error: "tag_taken",
  message: `[${tag}] is taken. Try another.`,
});

/** An image link for a crew: https (or a Weered path), no quotes, brackets or spaces. */
function imageUrl(v: string): string | null {
  const s = v.trim().slice(0, 500);
  if (!s) return null;
  if (/[\s"'()<>\\]/.test(s)) return null;
  return /^https:\/\/[^/]/i.test(s) || /^\/[a-z0-9]/i.test(s) ? s : null;
}

type Opts = {
  authFromHeader: (h?: string) => { id: string; name: string } | null;
  verifyToken: (token: string) => { id: string; name: string } | null;
  awardNotoriety: (userId: string, action: string, refId?: string) => Promise<number | null>;
  createNotification: CreateNotification;
  rooms: Map<string, { name?: string; users: Map<string, any> }>;
  fetchReactionsForTargets: (targetType: string, ids: string[]) => Promise<Record<string, any[]>>;
  getNotorietyRank: (score: number) => { title: string };
};

export default async function crewsRoutes(app: FastifyInstance, opts: Opts) {
  const {
    authFromHeader,
    verifyToken,
    awardNotoriety,
    createNotification,
    rooms,
    fetchReactionsForTargets,
    getNotorietyRank,
  } = opts;

  app.get("/crews/leaderboard", async (req, reply) => {
    const limit = listLimit((req as any).query?.limit, 25, 50);
    const db = prisma as any;
    const all: any[] = await db.crew.findMany({
      include: { members: { select: { userId: true } } },
      take: 100,
    });
    const crews = await crewsOfThisSite(req, all);
    const crewScores: {
      id: string;
      name: string;
      tag: string;
      memberCount: number;
      totalScore: number;
    }[] = [];
    for (const crew of crews) {
      const userIds = crew.members.map((m: any) => m.userId);
      if (!userIds.length) continue;
      const agg = await prisma.user.aggregate({
        where: { id: { in: userIds } },
        _sum: { notoriety: true },
      });
      crewScores.push({
        id: crew.id,
        name: crew.name,
        tag: crew.tag,
        memberCount: userIds.length,
        totalScore: agg._sum.notoriety ?? 0,
      });
    }
    crewScores.sort((a, b) => b.totalScore - a.totalScore);
    const ranked = crewScores.slice(0, limit).map((c, i) => ({
      position: i + 1,
      ...c,
      rank: getNotorietyRank(Math.floor(c.totalScore / c.memberCount)).title,
    }));
    return reply.send({ ok: true, leaders: ranked });
  });

  app.get("/crews/mine", async (req, reply) => {
    const u = verifyToken(bearerToken(req.headers.authorization));
    if (!u) return reply.code(401).send({ error: "Unauthorized" });
    const db = prisma as any;
    const memberships = await db.crewMember.findMany({
      where: { userId: u.id },
      include: {
        crew: { include: { members: { select: { userId: true, name: true, role: true } } } },
      },
    });
    const crews = await Promise.all(
      (memberships as any[]).map(async (m: any) => {
        const memberIds = (m.crew.members || []).map((cm: any) => cm.userId);
        const userAvatars = memberIds.length
          ? await prisma.user.findMany({
              where: { id: { in: memberIds } },
              select: { id: true, avatar: true, avatarColor: true, joinPolicy: true } as any,
            })
          : [];
        const avatarMap = new Map(userAvatars.map((u: any) => [u.id, u]));

        type Pres = {
          userId: string;
          name: any;
          role: any;
          online: boolean;
          roomId: string | null;
          roomName: string | null;
        };
        const pres: Pres[] = (m.crew.members || []).map((cm: any) => {
          let roomId: string | null = null;
          let roomName: string | null = null;
          let online = false;
          // Where a crewmate is: what a friend would be told (GET /friends), and
          // nothing if they've said nobody may follow them in.
          const joinOff =
            String((avatarMap.get(cm.userId) as any)?.joinPolicy || "FRIENDS") === "OFF";
          for (const [rid, rs] of rooms) {
            if (!rs.users.has(cm.userId)) continue;
            online = true;
            if (!joinOff && !roomKeptFromFriends(rid, rs)) {
              roomId = rid;
              roomName = rs.name || rid;
            }
            break;
          }
          return {
            userId: cm.userId,
            name: cm.name,
            role: cm.role,
            online,
            roomId,
            roomName,
          };
        });

        const activeRoomIds = [...new Set(pres.map((p) => p.roomId).filter(Boolean))] as string[];
        const lobbySet = activeRoomIds.length
          ? new Set(
              (
                await prisma.lobby.findMany({
                  where: { id: { in: activeRoomIds } },
                  select: { id: true },
                })
              ).map((l) => l.id),
            )
          : new Set<string>();

        const memberPresence = pres.map((p) => {
          const ua: any = avatarMap.get(p.userId);
          return {
            ...p,
            roomIsLobby: p.roomId ? lobbySet.has(p.roomId) : false,
            avatar: ua?.avatar || null,
            avatarColor: ua?.avatarColor || null,
          };
        });
        return { ...m.crew, myRole: m.role, members: memberPresence };
      }),
    );
    return reply.send({ crews });
  });

  app.post(
    "/crews",
    {
      schema: { tags: ["crews"], body: z.object({ name: z.string().min(1) }).passthrough() },
    },
    async (req, reply) => {
      const u = verifyToken(bearerToken(req.headers.authorization));
      if (!u) return reply.code(401).send({ error: "Unauthorized" });
      const { name, tag, description } = req.body as any;
      if (!name?.trim()) return reply.code(400).send({ error: "Name required" });
      // One crew per tag (lib/crewTag.ts).
      const t = cleanCrewTag(tag);
      if (!t.ok) return reply.code(400).send(t);
      const db = prisma as any;
      if (t.key && (await db.crew.findUnique({ where: { tagKey: t.key }, select: { id: true } })))
        return reply.code(409).send(tagTaken(t.tag));
      // Founded while in a lobby, a crew shows in that lobby's crew list (GET
      // /lobbies/:lobbyId/crews; the GTA 6 launch strip's "Crews here"). Not in
      // a member's place, which is theirs.
      const here = String((req.body as any)?.lobbyId || "").slice(0, 64);
      const shownIn =
        here &&
        !here.startsWith("u-") &&
        (await db.lobby.findUnique({ where: { id: here }, select: { id: true } }))
          ? [here]
          : [];
      let crew;
      try {
        crew = await db.crew.create({
          data: {
            name: String(name).trim().slice(0, 40),
            tag: t.tag,
            tagKey: t.key,
            publicInLobbies: shownIn,
            description: String(description || "")
              .trim()
              .slice(0, 200),
            ownerId: u.id,
            members: { create: { userId: u.id, name: u.name, role: "LEADER" } },
          },
          include: { members: true },
        });
      } catch (e) {
        if (isUniqueClash(e)) return reply.code(409).send(tagTaken(t.tag));
        throw e;
      }
      awardNotoriety(u.id, "CREW_CREATED").catch(swallow);
      return reply.send({ ok: true, crew });
    },
  );

  app.post(
    "/crews/:crewId/invite/:userId",
    {
      schema: {
        tags: ["crews"],
        params: z.object({ crewId: z.string().min(1), userId: z.string().min(1) }),
      },
    },
    async (req, reply) => {
      const u = verifyToken(bearerToken(req.headers.authorization));
      if (!u) return reply.code(401).send({ error: "Unauthorized" });
      const { crewId, userId } = req.params as any;
      const db = prisma as any;
      const myMembership = await db.crewMember.findUnique({
        where: { crewId_userId: { crewId, userId: u.id } },
      });
      if (!myMembership || myMembership.role === "MEMBER")
        return reply.code(403).send({ error: "Not an officer" });
      const target = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true, usernameKey: true },
      });
      if (!target) return reply.code(404).send({ error: "User not found" });
      // Nobody is put in the crew of someone they blocked, or who blocked them
      // (fan-out audit, 2026-11-13).
      if (await blockedEitherWay(u.id, userId)) return reply.code(403).send({ error: "blocked" });
      const already = await db.crewMember.findUnique({
        where: { crewId_userId: { crewId, userId } },
      });
      if (already) return reply.send({ ok: true, already: true });
      const crew = await db.crew.findUnique({
        where: { id: crewId },
        select: { name: true, tag: true },
      });
      // An invitation, theirs to take up. It put them in the crew on the spot,
      // as often as an officer liked, and a crew sees where its members are
      // (hardening 2026-12-22). The invite page (routes/invites.ts) lets them in.
      // For the one person: two members can share a name.
      const note = `For ${target.name} (@${target.usernameKey})`.slice(0, 200);
      const { site, word } = await teamNews(crewId);
      const waiting = await prisma.invite.findFirst({
        where: {
          type: "CREW",
          targetId: crewId,
          note,
          uses: 0,
          expiresAt: { gt: new Date() },
        },
        select: { id: true },
      });
      if (waiting) return reply.send({ ok: true, invited: true });
      const invite = await prisma.invite.create({
        data: {
          type: "CREW",
          targetId: crewId,
          createdBy: u.id,
          note,
          maxUses: 1,
          expiresAt: new Date(Date.now() + 14 * 86_400_000),
        },
      });
      createNotification({
        userId,
        type: "CREW_INVITE",
        title: `${u.name} invited you to ${crew?.name || `a ${word}`}`,
        body: "Tap to have a look and join.",
        actorId: u.id,
        actorName: u.name,
        actionUrl: `/invite/${invite.token}`,
        meta: { crewId },
        site,
      }).catch(swallow);
      return reply.send({ ok: true, invited: true });
    },
  );

  app.post(
    "/crews/:crewId/requests",
    {
      schema: { tags: ["crews"], params: z.object({ crewId: z.string().min(1) }) },
    },
    async (req, reply) => {
      const u = verifyToken(bearerToken(req.headers.authorization));
      if (!u) return reply.code(401).send({ error: "Unauthorized" });
      const { crewId } = req.params as any;
      const note = String((req.body as any)?.note || "").slice(0, 280);
      const db = prisma as any;
      const crew = await db.crew.findUnique({
        where: { id: crewId },
        select: { id: true, name: true, recruiting: true, ownerId: true },
      });
      if (!crew) return reply.code(404).send({ error: "Crew not found" });
      const existingMember = await db.crewMember.findUnique({
        where: { crewId_userId: { crewId, userId: u.id } },
      });
      if (existingMember) return reply.code(409).send({ error: "Already a member" });
      if (await blockedEitherWay(u.id, crew.ownerId))
        return reply.code(403).send({ error: "This crew isn't taking requests from you." });
      // Asking again while it waits changes the note, and rings nobody twice.
      const waiting = await db.crewJoinRequest.findUnique({
        where: { crewId_userId: { crewId, userId: u.id } },
        select: { status: true },
      });
      await db.crewJoinRequest.upsert({
        where: { crewId_userId: { crewId, userId: u.id } },
        update: {
          status: "PENDING",
          note,
          createdAt: new Date(),
          decidedAt: null,
          decidedBy: null,
          userName: u.name,
        },
        create: { crewId, userId: u.id, userName: u.name, note, status: "PENDING" },
      });
      const staff = await db.crewMember.findMany({
        where: { crewId, role: { in: ["LEADER", "OFFICER"] } },
        select: { userId: true },
      });
      const { site } = await teamNews(crewId);
      for (const s of waiting?.status === "PENDING" ? [] : staff) {
        createNotification({
          site,
          userId: s.userId,
          type: "CREW_INVITE",
          title: `${u.name} wants to join ${crew.name}`,
          body: note || "Tap to review the request.",
          actorId: u.id,
          actorName: u.name,
          actionUrl: `/crew/${crewId}`,
          meta: { crewId, kind: "join_request" },
        }).catch(swallow);
      }
      return reply.send({ ok: true, status: "PENDING" });
    },
  );

  app.get("/crews/:crewId/requests", async (req, reply) => {
    const u = verifyToken(bearerToken(req.headers.authorization));
    if (!u) return reply.code(401).send({ error: "Unauthorized" });
    const { crewId } = req.params as any;
    const db = prisma as any;
    const myMembership = await db.crewMember.findUnique({
      where: { crewId_userId: { crewId, userId: u.id } },
    });
    if (!myMembership || myMembership.role === "MEMBER")
      return reply.code(403).send({ error: "Not an officer" });
    const requests = await db.crewJoinRequest.findMany({
      where: { crewId, status: "PENDING" },
      orderBy: { createdAt: "asc" },
      select: { id: true, userId: true, userName: true, note: true, createdAt: true },
    });
    return reply.send({ ok: true, requests });
  });

  app.post(
    "/crews/:crewId/requests/:userId/:decision",
    {
      schema: {
        tags: ["crews"],
        params: z.object({
          crewId: z.string().min(1),
          userId: z.string().min(1),
          decision: z.string().min(1),
        }),
      },
    },
    async (req, reply) => {
      const u = verifyToken(bearerToken(req.headers.authorization));
      if (!u) return reply.code(401).send({ error: "Unauthorized" });
      const { crewId, userId, decision } = req.params as any;
      if (decision !== "approve" && decision !== "decline")
        return reply.code(400).send({ error: "Bad decision" });
      const db = prisma as any;
      const myMembership = await db.crewMember.findUnique({
        where: { crewId_userId: { crewId, userId: u.id } },
      });
      if (!myMembership || myMembership.role === "MEMBER")
        return reply.code(403).send({ error: "Not an officer" });
      const reqRow = await db.crewJoinRequest.findUnique({
        where: { crewId_userId: { crewId, userId } },
      });
      if (!reqRow || reqRow.status !== "PENDING")
        return reply.code(404).send({ error: "No pending request" });
      const crew = await db.crew.findUnique({ where: { id: crewId }, select: { name: true } });
      const { site, word } = await teamNews(crewId);
      if (decision === "approve") {
        const target = await prisma.user.findUnique({
          where: { id: userId },
          select: { id: true, name: true },
        });
        const joined = await db.crewMember
          .create({
            data: { crewId, userId, name: target?.name || reqRow.userName, role: "MEMBER" },
          })
          .catch((e: any) => {
            if (isUniqueClash(e)) return null; // in already, by an invite
            throw e;
          });
        if (joined) awardNotoriety(userId, "CREW_JOINED", crewId).catch(swallow);
        createNotification({
          site,
          userId,
          type: "CREW_INVITE",
          title: `You're in: ${crew?.name || `the ${word}`}`,
          body: `${u.name} approved your request`,
          actorId: u.id,
          actorName: u.name,
          actionUrl: `/crew/${crewId}`,
          meta: { crewId },
        }).catch(swallow);
      } else {
        createNotification({
          site,
          userId,
          type: "CREW_INVITE",
          title: `Request to ${crew?.name || `the ${word}`} declined`,
          body: "",
          actorId: u.id,
          actorName: u.name,
          actionUrl: alertPage(site, { dock: "crew" }),
          meta: { crewId },
        }).catch(swallow);
      }
      await db.crewJoinRequest.update({
        where: { crewId_userId: { crewId, userId } },
        data: {
          status: decision === "approve" ? "APPROVED" : "DECLINED",
          decidedAt: new Date(),
          decidedBy: u.id,
        },
      });
      return reply.send({ ok: true });
    },
  );

  app.post(
    "/crews/:crewId/members/:userId/role",
    {
      schema: {
        tags: ["crews"],
        params: z.object({ crewId: z.string().min(1), userId: z.string().min(1) }),
      },
    },
    async (req, reply) => {
      const u = verifyToken(bearerToken(req.headers.authorization));
      if (!u) return reply.code(401).send({ error: "Unauthorized" });
      const { crewId, userId } = req.params as any;
      const newRole = String((req.body as any)?.role || "").toUpperCase();
      if (newRole !== "OFFICER" && newRole !== "MEMBER")
        return reply.code(400).send({ error: "Role must be OFFICER or MEMBER" });
      const db = prisma as any;
      const crew = await db.crew.findUnique({
        where: { id: crewId },
        select: { ownerId: true, name: true },
      });
      if (!crew) return reply.code(404).send({ error: "Crew not found" });
      const myMembership = await db.crewMember.findUnique({
        where: { crewId_userId: { crewId, userId: u.id } },
      });
      const isLeader = myMembership?.role === "LEADER" || crew.ownerId === u.id;
      if (!isLeader) return reply.code(403).send({ error: "Leader only" });
      if (userId === crew.ownerId)
        return reply.code(400).send({ error: "Can't change the owner's role" });
      const target = await db.crewMember.findUnique({
        where: { crewId_userId: { crewId, userId } },
      });
      if (!target) return reply.code(404).send({ error: "Not a member" });
      await db.crewMember.update({
        where: { crewId_userId: { crewId, userId } },
        data: { role: newRole },
      });
      createNotification({
        site: (await teamNews(crewId)).site,
        userId,
        type: "CREW_INVITE",
        title:
          newRole === "OFFICER"
            ? `Promoted to Officer in ${crew.name}`
            : `Role changed in ${crew.name}`,
        body:
          newRole === "OFFICER"
            ? "You can now manage members and requests."
            : "You're now a Member.",
        actorId: u.id,
        actorName: u.name,
        actionUrl: `/crew/${crewId}`,
        meta: { crewId },
      }).catch(swallow);
      return reply.send({ ok: true, role: newRole });
    },
  );

  app.delete(
    "/crews/:crewId/members/:userId",
    {
      schema: {
        tags: ["crews"],
        params: z.object({ crewId: z.string().min(1), userId: z.string().min(1) }),
      },
    },
    async (req, reply) => {
      const u = verifyToken(bearerToken(req.headers.authorization));
      if (!u) return reply.code(401).send({ error: "Unauthorized" });
      const { crewId, userId } = req.params as any;
      const db = prisma as any;
      const crew = await db.crew.findUnique({ where: { id: crewId } });
      if (!crew) return reply.code(404).send({ error: "Crew not found" });
      const myMembership = await db.crewMember.findUnique({
        where: { crewId_userId: { crewId, userId: u.id } },
      });
      const isSelf = userId === u.id;
      const isLeader = myMembership?.role === "LEADER" || crew.ownerId === u.id;
      if (!isSelf && !isLeader) return reply.code(403).send({ error: "Forbidden" });
      // The owner goes only of their own accord, and the crew goes to the next
      // in line (lib/crewOwner.ts).
      if (userId === crew.ownerId) {
        if (!isSelf) return reply.code(403).send({ error: "That's the crew's owner." });
        const then = await handOffCrew(crewId, userId);
        return reply.send({ ok: true, crew: then });
      }
      await db.crewMember.deleteMany({ where: { crewId, userId } });
      return reply.send({ ok: true });
    },
  );

  app.delete(
    "/crews/:crewId",
    {
      schema: { tags: ["crews"], params: z.object({ crewId: z.string().min(1) }) },
    },
    async (req, reply) => {
      const u = verifyToken(bearerToken(req.headers.authorization));
      if (!u) return reply.code(401).send({ error: "Unauthorized" });
      const { crewId } = req.params as any;
      const db = prisma as any;
      const crew = await db.crew.findUnique({ where: { id: crewId } });
      if (!crew || crew.ownerId !== u.id) return reply.code(403).send({ error: "Leader only" });
      await db.crew.delete({ where: { id: crewId } });
      return reply.send({ ok: true });
    },
  );

  // Is a tag free? For the crew editor as it's typed. crewId: the crew being
  // edited, whose own tag counts as free.
  app.get("/crews/tag-check", async (req, reply) => {
    const q: any = (req as any).query || {};
    const t = cleanCrewTag(q.tag);
    if (!t.ok) return reply.send({ ok: true, available: false, message: t.message });
    if (!t.key) return reply.send({ ok: true, available: true, tag: "" });
    const held = await (prisma as any).crew.findUnique({
      where: { tagKey: t.key },
      select: { id: true },
    });
    const free = !held || held.id === String(q.crewId || "");
    return reply.send({
      ok: true,
      available: free,
      tag: t.tag,
      ...(free ? {} : { message: tagTaken(t.tag).message }),
    });
  });

  app.get("/crews/:crewId", async (req, reply) => {
    const { crewId } = req.params as any;
    const db = prisma as any;
    const include = {
      members: {
        select: { userId: true, name: true, role: true, joinedAt: true },
        orderBy: [{ role: "asc" }, { joinedAt: "asc" }],
        take: 100,
      },
    };
    // weered.ca/crew/TAG: a tag is a crew's address too (lib/crewTag.ts).
    const crew =
      (await db.crew.findUnique({ where: { id: crewId }, include })) ||
      (looksLikeTag(crewId)
        ? await db.crew.findUnique({ where: { tagKey: crewId.toUpperCase() }, include })
        : null);
    if (!crew) return reply.code(404).send({ ok: false, error: "not_found" });
    // A firm's team is Reply All's; on Weered only its own people open it.
    const me = authFromHeader((req as any).headers?.authorization);
    if (
      !isOfficeHost(hostOfRequest(req)) &&
      !crew.members.some((m: any) => m.userId === me?.id) &&
      (await firmTeams([crew])).has(crew.id)
    )
      return reply.code(404).send({ ok: false, error: "not_found" });
    return reply.send({
      ok: true,
      crew: {
        id: crew.id,
        name: crew.name,
        tag: crew.tag,
        description: crew.description,
        logoUrl: crew.logoUrl,
        bannerUrl: crew.bannerUrl,
        accentColor: crew.accentColor,
        // The badge's corners; the crew editor starts from it, so a crew page
        // without it reset every square or pill crew to rounded on save.
        tagShape: crew.tagShape || "rounded",
        homePort: crew.homePort,
        recruiting: crew.recruiting,
        recruitingNote: crew.recruitingNote,
        publicInLobbies: crew.publicInLobbies,
        ownerId: crew.ownerId,
        createdAt: crew.createdAt,
        memberCount: crew.members.length,
        members: crew.members,
      },
    });
  });

  app.patch(
    "/crews/:crewId",
    {
      schema: { tags: ["crews"], params: z.object({ crewId: z.string().min(1) }) },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const { crewId } = req.params as any;
      const db = prisma as any;
      const crew = await db.crew.findUnique({ where: { id: crewId } });
      if (!crew) return reply.code(404).send({ ok: false, error: "not_found" });
      if (crew.ownerId !== u.id) return reply.code(403).send({ ok: false, error: "leader_only" });
      const body: any = (req as any).body || {};
      const data: any = {};
      if (typeof body.name === "string") data.name = body.name.trim().slice(0, 60);
      // Checked only when it changes: a tag from before the rules (2026-11-01)
      // mustn't stop its crew saving anything else.
      if (typeof body.tag === "string" && body.tag.trim().toUpperCase() !== (crew.tag || "")) {
        const t = cleanCrewTag(body.tag);
        if (!t.ok) return reply.code(400).send(t);
        if (t.key && t.key !== crew.tagKey) {
          const held = await db.crew.findUnique({ where: { tagKey: t.key }, select: { id: true } });
          if (held && held.id !== crew.id) return reply.code(409).send(tagTaken(t.tag));
        }
        data.tag = t.tag;
        data.tagKey = t.key;
      }
      if (typeof body.description === "string")
        data.description = body.description.trim().slice(0, 800);
      // The crew page draws these inside CSS url(): a link only, nothing that
      // could close the url() and add styles of its own. And only the crew's
      // own upload (POST /crews/:id/image), a /brand/ picture or what it has:
      // an outside address skipped moderation (lib/ownImages.ts).
      for (const k of ["logoUrl", "bannerUrl"] as const) {
        if (typeof body[k] !== "string") continue;
        const v = imageUrl(body[k]);
        if (v && !crewImageOk(v, crew.id, crew[k]))
          return reply.code(400).send({
            ok: false,
            error: "bad_image",
            message: "Upload the picture on the crew page instead.",
          });
        data[k] = v;
      }
      if (typeof body.accentColor === "string")
        data.accentColor = /^#[0-9a-f]{6}$/i.test(body.accentColor) ? body.accentColor : null;
      if (typeof body.tagShape === "string" && /^(rounded|square|pill)$/.test(body.tagShape))
        data.tagShape = body.tagShape;
      if (typeof body.homePort === "string")
        data.homePort = body.homePort.trim().slice(0, 80) || null;
      if (typeof body.recruiting === "boolean") data.recruiting = body.recruiting;
      if (typeof body.recruitingNote === "string")
        data.recruitingNote = body.recruitingNote.trim().slice(0, 400);
      if (Array.isArray(body.publicInLobbies)) {
        // Only communities the crew's owner belongs to, never someone's place
        // (hardening 2026-12-11): a crew listed itself in any "Crews here".
        const asked = [
          ...new Set(
            body.publicInLobbies
              .map((x: any) => String(x).trim())
              .filter((x: string) => x && !x.startsWith("u-")),
          ),
        ].slice(0, 20) as string[];
        const ownerId = String((crew as any)?.ownerId || "");
        const mine = asked.length
          ? await db.lobbyMember.findMany({
              where: { userId: ownerId, lobbyId: { in: asked }, lobby: { deletedAt: null } },
              select: { lobbyId: true },
            })
          : [];
        const ok = new Set(mine.map((m: any) => m.lobbyId));
        data.publicInLobbies = asked.filter((x) => ok.has(x));
      }
      try {
        const updated = await db.crew.update({ where: { id: crewId }, data });
        return reply.send({ ok: true, crew: updated });
      } catch (e) {
        if (isUniqueClash(e)) return reply.code(409).send(tagTaken(data.tag || ""));
        log.error("[crews PATCH]", e);
        return reply.code(500).send({ ok: false, error: "update_failed" });
      }
    },
  );

  app.get("/lobbies/:lobbyId/crews", async (req, reply) => {
    const { lobbyId } = req.params as any;
    const db = prisma as any;
    try {
      const listed: any[] = await db.crew.findMany({
        where: { publicInLobbies: { has: String(lobbyId) } },
        orderBy: [{ recruiting: "desc" }, { updatedAt: "desc" }],
        take: 60,
        include: { members: { select: { userId: true, name: true, role: true }, take: 100 } },
      });
      const crews = await crewsOfThisSite(req, listed);

      const userToCrew = new Map<string, string>();
      for (const c of crews) {
        for (const m of c.members || []) {
          if (!userToCrew.has(m.userId)) userToCrew.set(m.userId, c.id);
        }
      }
      const memberIds = Array.from(userToCrew.keys());
      const bountyStats = new Map<string, { kills: number; earned: number }>();
      if (memberIds.length && String(lobbyId) === "windrose") {
        const settled: any[] = await db.windroseBounty.findMany({
          where: { lobbyId: "windrose", status: "SETTLED", claimantId: { in: memberIds } },
          select: { claimantId: true, amount: true },
          take: 5000,
        });
        for (const b of settled) {
          const crewId = userToCrew.get(b.claimantId);
          if (!crewId) continue;
          const slot = bountyStats.get(crewId) || { kills: 0, earned: 0 };
          slot.kills += 1;
          slot.earned += Number(b.amount) || 0;
          bountyStats.set(crewId, slot);
        }
      }

      const shaped = crews.map((c: any) => {
        const leader = (c.members || []).find((m: any) => m.userId === c.ownerId);
        return {
          id: c.id,
          name: c.name,
          tag: c.tag,
          description: c.description,
          logoUrl: c.logoUrl,
          bannerUrl: c.bannerUrl,
          accentColor: c.accentColor,
          tagShape: c.tagShape || "rounded",
          homePort: c.homePort,
          recruiting: c.recruiting,
          recruitingNote: c.recruitingNote,
          memberCount: c.members.length,
          updatedAt: c.updatedAt,
          bountyKills: bountyStats.get(c.id)?.kills ?? 0,
          bountyEarned: bountyStats.get(c.id)?.earned ?? 0,
          ownerId: c.ownerId,
          ownerName: leader?.name || "",
        };
      });
      return reply.send({ ok: true, crews: shaped });
    } catch (e) {
      log.error("[lobbies/:id/crews GET]", e);
      return reply.code(500).send({ ok: false, error: "fetch_failed" });
    }
  });

  app.get("/lobbies/:lobbyId/crews/leaderboard", async (req, reply) => {
    const { lobbyId } = req.params as any;
    const db = prisma as any;
    try {
      const listed: any[] = await db.crew.findMany({
        where: { publicInLobbies: { has: String(lobbyId) } },
        include: { members: { select: { userId: true }, take: 200 } },
        take: 200,
      });
      const crews = await crewsOfThisSite(req, listed);
      const userToCrew = new Map<string, string>();
      for (const c of crews)
        for (const m of c.members || [])
          if (!userToCrew.has(m.userId)) userToCrew.set(m.userId, c.id);
      const memberIds = Array.from(userToCrew.keys());

      const bountyStats = new Map<string, { kills: number; earned: number }>();
      if (memberIds.length && String(lobbyId) === "windrose") {
        const settled: any[] = await db.windroseBounty.findMany({
          where: { lobbyId: "windrose", status: "SETTLED", claimantId: { in: memberIds } },
          select: { claimantId: true, amount: true },
          take: 5000,
        });
        for (const b of settled) {
          const crewId = userToCrew.get(b.claimantId);
          if (!crewId) continue;
          const slot = bountyStats.get(crewId) || { kills: 0, earned: 0 };
          slot.kills += 1;
          slot.earned += Number(b.amount) || 0;
          bountyStats.set(crewId, slot);
        }
      }

      const base = crews.map((c) => ({
        id: c.id,
        name: c.name,
        tag: c.tag,
        logoUrl: c.logoUrl,
        accentColor: c.accentColor,
        tagShape: c.tagShape || "rounded",
        recruiting: c.recruiting,
        memberCount: (c.members || []).length,
        updatedAt: c.updatedAt,
        bountyKills: bountyStats.get(c.id)?.kills ?? 0,
        bountyEarned: bountyStats.get(c.id)?.earned ?? 0,
      }));

      const largest = [...base]
        .filter((c) => c.memberCount > 0)
        .sort((a, b) => b.memberCount - a.memberCount || a.name.localeCompare(b.name))
        .slice(0, 10);

      const mostDecorated = [...base]
        .filter((c) => c.bountyEarned > 0 || c.bountyKills > 0)
        .sort((a, b) => b.bountyEarned - a.bountyEarned || b.bountyKills - a.bountyKills)
        .slice(0, 10);

      const recruitingNow = [...base]
        .filter((c) => c.recruiting)
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
        .slice(0, 10);

      return reply.send({
        ok: true,
        stats: {
          crewCount: base.length,
          totalMembers: base.reduce((s, c) => s + c.memberCount, 0),
          recruitingCount: base.filter((c) => c.recruiting).length,
          totalKills: base.reduce((s, c) => s + c.bountyKills, 0),
        },
        largest,
        mostDecorated,
        recruiting: recruitingNow,
      });
    } catch (e) {
      log.error("[lobbies/:id/crews/leaderboard]", e);
      return reply.code(500).send({ ok: false, error: "fetch_failed" });
    }
  });

  app.get("/crews/:crewId/messages", async (req, reply) => {
    const u = authFromHeader(req.headers.authorization);
    if (!u) return reply.code(401).send({ ok: false });

    const crewId = (req.params as any).crewId;

    const membership = await prisma.crewMember.findFirst({
      where: { crewId, userId: u.id },
    });
    if (!membership) return reply.code(403).send({ ok: false, error: "Not a crew member" });

    const messages = await prisma.crewMessage.findMany({
      where: { crewId },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        userId: true,
        userName: true,
        body: true,
        createdAt: true,
        editedAt: true,
        deletedAt: true,
        replyToId: true,
        replyToUserId: true,
        replyToUserName: true,
        replyToBody: true,
      },
    });
    const reactionsByMsg = await fetchReactionsForTargets(
      "CREW_MESSAGE",
      messages.map((m: any) => m.id),
    );
    // userName on a message is the author's name at send time, so a rename
    // would otherwise leave it stale forever. Resolve live, fall back to the
    // stored copy for deleted accounts.
    const nameIds = new Set<string>();
    for (const m of messages as any[]) {
      if (m.userId) nameIds.add(m.userId);
      if (m.replyToUserId) nameIds.add(String(m.replyToUserId));
    }
    const liveNames = await resolveUserNames(nameIds);
    const enriched = messages.map((m: any) => ({
      ...m,
      userName: displayName(liveNames, m.userId, m.userName),
      replyToUserName: m.replyToId
        ? displayName(liveNames, m.replyToUserId, m.replyToUserName)
        : m.replyToUserName,
      reactions: reactionsByMsg[m.id] || [],
    }));

    return reply.send({ ok: true, messages: enriched.reverse() });
  });
}
