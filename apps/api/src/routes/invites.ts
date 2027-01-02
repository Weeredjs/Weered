import { swallow } from "../lib/logger";
import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma";
import { z } from "zod";
import { canInvite, returnInviteUse, takeInviteUse } from "../lib/invitePower";
import { everOfficeFloor } from "../lib/officeFloors";
import { isFloorPass, visitOfGuest } from "../lib/guestVisit";
import { bookedOn } from "../lib/bookedGuest";
import { readCal } from "../lib/floorCalendar";
import { readDoor } from "../lib/lobbyDoor";
import { blockedEitherWay } from "../lib/blocks";
import { alertPage, siteOf } from "../lib/messageSite";
import { teamNews } from "../lib/teamSite";
import { roleHere } from "../lib/floorStaff";
import { keptOutOfRoom } from "../lib/whoGetsIn";
import { logLobbyAudit } from "../lib/lobbyAudit";

/** What an invitation is to, by name. */
async function invitedTo(type: string, id: string | null): Promise<string> {
  if (!id) return "";
  const where = { id };
  const named = { where, select: { name: true } };
  if (type === "ROOM") return (await prisma.room.findUnique(named))?.name || id;
  if (type === "LOBBY" || type === "GUEST")
    return (await prisma.lobby.findUnique(named))?.name || id;
  if (type !== "CREW") return "";
  const c = await prisma.crew.findUnique({ where, select: { name: true, tag: true } });
  return c ? `${c.name}${c.tag ? ` [${c.tag}]` : ""}` : id;
}

/** In the community now, on someone's word, and its log says so. */
async function comeIn(lobbyId: string, u: { id: string; name: string }): Promise<void> {
  await prisma.lobbyMember.create({
    data: { lobbyId, userId: u.id, name: u.name, role: "MEMBER" },
  });
  await logLobbyAudit({
    lobbyId,
    type: "member_join",
    actorId: u.id,
    actorName: u.name,
    note: "Joined lobby (invite)",
  });
}

type Opts = {
  authFromHeader: (h?: string) => { id: string; name: string } | null;
  awardNotoriety: (userId: string, action: string, refId?: string) => Promise<number | null>;
  getGlobalRole: (userId: string) => Promise<string | null>;
  canAssignRoles: (role: string | null) => boolean;
  WEB_URL: string;
};

export default async function invitesRoutes(app: FastifyInstance, opts: Opts) {
  const { authFromHeader, awardNotoriety, getGlobalRole, canAssignRoles, WEB_URL } = opts;

  app.post(
    "/invites",
    {
      schema: { tags: ["invites"] },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const body: any = (req.body as any) || {};
      const type = String(body.type || "PLATFORM").toUpperCase();
      const targetId = body.targetId ? String(body.targetId) : null;
      const requested = Number(body.maxUses);
      const maxUses =
        Number.isFinite(requested) && requested === 0
          ? 0
          : Math.min(Math.max(Number(body.maxUses) || 1, 1), 100);
      const note = body.note ? String(body.note).slice(0, 200) : null;
      const ttlHours = Number(body.ttlHours) || 0;
      const expiresAt = ttlHours > 0 ? new Date(Date.now() + ttlHours * 3600 * 1000) : null;
      const validTypes = ["PLATFORM", "ROOM", "LOBBY", "CREW", "GUEST"];
      if (!validTypes.includes(type))
        return reply.code(400).send({ ok: false, error: "invalid_type" });
      if (type === "GUEST") {
        if (!targetId) return reply.code(400).send({ ok: false, error: "missing_target" });
        const lob = await prisma.lobby.findUnique({
          where: { id: targetId },
          select: { ownerId: true },
        });
        if (!lob || lob.ownerId !== u.id) {
          return reply.code(403).send({
            ok: false,
            error: "not_lobby_owner",
            message: "Only the lobby's owner can make a guest link.",
          });
        }
      }
      // Making a lobby, room or crew invite takes the power to let people in
      // (lib/invitePower.ts).
      if (["LOBBY", "ROOM", "CREW"].includes(type) && !(await canInvite(type, targetId, u.id)))
        return reply.code(403).send({
          ok: false,
          error: "not_allowed",
          message: "Only someone who can let people in can invite them.",
        });
      const invite = await prisma.invite.create({
        data: { type: type as any, targetId, createdBy: u.id, note, maxUses, expiresAt },
      });
      return reply.send({
        ok: true,
        invite: {
          token: invite.token,
          type: invite.type,
          targetId: invite.targetId,
          maxUses,
          expiresAt,
          url: `${WEB_URL}/invite/${invite.token}`,
        },
      });
    },
  );

  app.get("/invites/mine", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
    const invites = await prisma.invite.findMany({
      where: { createdBy: u.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return reply.send({
      ok: true,
      invites: invites.map((i: { token: any }) => ({ ...i, url: `${WEB_URL}/invite/${i.token}` })),
    });
  });

  app.get("/invites/:token", async (req, reply) => {
    const token = String((req as any).params?.token || "");
    const invite = await prisma.invite.findUnique({ where: { token } });
    if (!invite) return reply.code(404).send({ ok: false, error: "not_found" });
    // A lobby's link that has run out still says which lobby it was for, so the
    // page can point there instead of at a dead end. Whoever holds the link was
    // handed that lobby; its own door still decides who gets in.
    const spent =
      invite.expiresAt && invite.expiresAt < new Date()
        ? "expired"
        : invite.maxUses > 0 && invite.uses >= invite.maxUses
          ? "exhausted"
          : "";
    if (spent) {
      // Whoever came in on it and is still on that visit goes back in, however
      // the link stands: a meeting runs over, and a tab gets closed.
      const me: any = authFromHeader(req.headers.authorization);
      const stillIn = !!me?.guest && (await visitOfGuest(me.id))?.link === invite.id;
      const lob =
        (invite.type === "LOBBY" || invite.type === "GUEST") && invite.targetId
          ? await prisma.lobby
              .findFirst({
                where: { id: invite.targetId, deletedAt: null },
                select: { id: true, name: true },
              })
              .catch(() => null)
          : null;
      return reply.code(410).send({
        ok: false,
        error: spent,
        guest: invite.type === "GUEST",
        stillIn,
        ...(lob
          ? {
              lobbyId: lob.id,
              lobbyName: lob.name || lob.id,
              books: everOfficeFloor(lob.id) && !!readCal().floors[lob.id]?.open,
            }
          : {}),
      });
    }
    const targetName = await invitedTo(invite.type, invite.targetId).catch(
      () => invite.targetId || "",
    );
    const creator = await prisma.user
      .findUnique({ where: { id: invite.createdBy }, select: { name: true, usernameKey: true } })
      .catch(() => null);
    return reply.send({
      ok: true,
      invite: {
        ...invite,
        // On a Reply All floor the note is the owner's own label for their list
        // of links, or a booking's number: neither is for whoever opens it.
        note: invite.type === "GUEST" && everOfficeFloor(invite.targetId) ? null : invite.note,
        booked: bookedOn(invite),
        targetName,
        creatorName:
          creator?.name || creator?.usernameKey || (isFloorPass(invite) ? targetName : "unknown"),
      },
    });
  });

  app.post(
    "/invites/:token/accept",
    {
      schema: { tags: ["invites"], params: z.object({ token: z.string().min(1) }) },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const token = String((req as any).params?.token || "");
      const invite = await prisma.invite.findUnique({ where: { token } });
      if (!invite) return reply.code(404).send({ ok: false, error: "not_found" });
      if (invite.expiresAt && invite.expiresAt < new Date())
        return reply.code(410).send({ ok: false, error: "expired" });
      if (invite.maxUses > 0 && invite.uses >= invite.maxUses)
        return reply.code(410).send({ ok: false, error: "exhausted" });

      // An invite works only while its maker may still make it, and never gets
      // a banned person back in or past a lobby's front door.
      if (
        ["LOBBY", "ROOM", "CREW"].includes(invite.type) &&
        !(await canInvite(invite.type, invite.targetId, invite.createdBy))
      )
        return reply
          .code(403)
          .send({ ok: false, error: "invite_revoked", message: "This invite no longer works." });
      const banned = (message: string) =>
        reply.code(403).send({ ok: false, error: "banned", message });
      const full = () => reply.code(410).send({ ok: false, error: "exhausted" });
      // Someone already in is sent there, and the invite keeps its use.
      const here = (redirect: string) =>
        reply.send({ ok: true, redirect, type: invite.type, targetId: invite.targetId });
      // Which site it was for: a floor's word stays on Reply All wherever the
      // link was opened.
      let onFloor: string | null = null;
      const team = invite.type === "CREW" ? await teamNews(String(invite.targetId)) : null;
      const site = siteOf(req);

      let redirect = site === "ra" ? "/lobby/commons" : "/lobby";
      if (team) redirect = alertPage(site, { dock: "crew" });
      if (invite.type === "GUEST" && invite.targetId)
        // A guest link is for people without an account; a member just goes in.
        return here(`/lobby/${encodeURIComponent(invite.targetId)}`);
      if (invite.type === "ROOM" && invite.targetId) {
        const room = await prisma.room.findUnique({
          where: { id: invite.targetId },
          select: { lobbyId: true },
        });
        const roomBan = await prisma.roomBan
          .findUnique({ where: { roomId_userId: { roomId: invite.targetId, userId: u.id } } })
          .catch(() => null);
        const lobbyBan = room?.lobbyId
          ? await prisma.lobbyBan
              .findUnique({ where: { lobbyId_userId: { lobbyId: room.lobbyId, userId: u.id } } })
              .catch(() => null)
          : null;
        if (roomBan || lobbyBan) return banned("You are banned from this room.");
        onFloor = room?.lobbyId ?? null;
        redirect = `/room/${encodeURIComponent(invite.targetId)}`;
        const at = { roomId: invite.targetId, userId: u.id };
        // A room in a community they aren't in, where not everyone may walk in:
        // whoever may let people into the community brings them into both. From
        // anyone else, or past a front door's questions, they join there first.
        const outside = await keptOutOfRoom(u, invite.targetId, room?.lobbyId);
        const lobbyId = room?.lobbyId || invite.targetId;
        if (outside) {
          const lobby = await prisma.lobby.findUnique({
            where: { id: lobbyId },
            select: { name: true, layout: true },
          });
          if (
            outside !== "join_first" ||
            readDoor(lobby?.layout) ||
            !(await canInvite("LOBBY", lobbyId, invite.createdBy))
          )
            return reply.code(409).send({
              ok: false,
              error: "join_first",
              lobbyId,
              lobbyName: lobby?.name || lobbyId,
            });
        } else if (await prisma.roomMember.findUnique({ where: { roomId_userId: at } }))
          return here(redirect);
        if (!(await takeInviteUse(invite))) return full();
        try {
          if (outside) await comeIn(lobbyId, u);
          const mine = { ...at, name: u.name, role: "MEMBER" as const };
          await prisma.roomMember.upsert({
            where: { roomId_userId: at },
            update: {},
            create: mine,
          });
        } catch (e) {
          swallow(e);
          await returnInviteUse(token);
        }
      } else if (invite.type === "LOBBY" && invite.targetId) {
        const lobbyId = invite.targetId;
        if (
          await prisma.lobbyBan.findUnique({
            where: { lobbyId_userId: { lobbyId, userId: u.id } },
          })
        )
          return banned("You are banned from this lobby.");
        const lobby = await prisma.lobby.findUnique({
          where: { id: lobbyId },
          select: { layout: true },
        });
        if (!lobby) return reply.code(404).send({ ok: false, error: "not_found" });
        const already = await prisma.lobbyMember.findUnique({
          where: { lobbyId_userId: { lobbyId, userId: u.id } },
        });
        // The front door still asks its questions: the lobby's own join takes
        // the invite from there and skips only the lock (routes/lobbyJoin.ts).
        if (!already && readDoor(lobby.layout))
          return reply.code(409).send({
            ok: false,
            error: "door_required",
            redirect: `/lobby/${encodeURIComponent(lobbyId)}?invite=${encodeURIComponent(token)}`,
          });
        onFloor = lobbyId;
        redirect = `/lobby/${encodeURIComponent(lobbyId)}`;
        if (already) return here(redirect);
        if (!(await takeInviteUse(invite))) return full();
        await comeIn(lobbyId, u).catch(() => returnInviteUse(token));
      } else if (invite.type === "CREW" && invite.targetId) {
        const at = { crewId: invite.targetId, userId: u.id };
        if (await prisma.crewMember.findFirst({ where: at, select: { id: true } }))
          return here(redirect);
        if (!(await takeInviteUse(invite))) return full();
        // Paid once, for really joining (a second go at it is "already in").
        const joined = await prisma.crewMember
          .create({
            data: { crewId: invite.targetId, userId: u.id, name: u.name, role: "MEMBER" },
          })
          .catch(() => null);
        if (joined) awardNotoriety(u.id, "CREW_JOINED", invite.targetId).catch(swallow);
        else await returnInviteUse(token);
      } else if (!(await takeInviteUse(invite))) return full();

      if (invite.createdBy !== u.id && !(await blockedEitherWay(u.id, invite.createdBy))) {
        const to =
          (await invitedTo(invite.type, invite.targetId).catch(() => "")) ||
          (site === "ra" ? "Reply All" : "Weered");
        const msg = `${u.name} joined ${to} with your invite.`;
        await prisma.directMessage
          .create({
            data: {
              fromId: u.id,
              toId: invite.createdBy,
              body: msg,
              site: everOfficeFloor(onFloor) ? "ra" : team?.site || (onFloor ? "weered" : site),
            },
          })
          .catch(swallow);
      }

      return reply.send({ ok: true, redirect, type: invite.type, targetId: invite.targetId });
    },
  );

  app.post(
    "/invites/send",
    {
      schema: { tags: ["invites"] },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const body: any = (req.body as any) || {};
      const username = String(body.username || "")
        .toLowerCase()
        .trim()
        .replace(/^@/, "");
      const type = String(body.type || "PLATFORM").toUpperCase();
      const targetId = body.targetId ? String(body.targetId) : null;
      if (!username) return reply.code(400).send({ ok: false, error: "username_required" });
      const validTypes = ["PLATFORM", "ROOM", "LOBBY", "CREW", "GUEST"];
      if (!validTypes.includes(type))
        return reply.code(400).send({ ok: false, error: "invalid_type" });
      if (type === "GUEST") {
        if (!targetId) return reply.code(400).send({ ok: false, error: "missing_target" });
        const lob = await prisma.lobby.findUnique({
          where: { id: targetId },
          select: { ownerId: true },
        });
        if (!lob || lob.ownerId !== u.id) {
          return reply.code(403).send({
            ok: false,
            error: "not_lobby_owner",
            message: "Only the lobby's owner can make a guest link.",
          });
        }
      }
      // Making a lobby, room or crew invite takes the power to let people in
      // (lib/invitePower.ts).
      if (["LOBBY", "ROOM", "CREW"].includes(type) && !(await canInvite(type, targetId, u.id)))
        return reply.code(403).send({
          ok: false,
          error: "not_allowed",
          message: "Only someone who can let people in can invite them.",
        });
      // By username first. A display name can be shared, and then the sender
      // says which of them they mean.
      const select = { id: true, name: true };
      const called = await prisma.user.findUnique({ where: { usernameKey: username }, select });
      const named = called
        ? [called]
        : await prisma.user.findMany({
            where: {
              name: { equals: username, mode: "insensitive" },
              isGuest: false,
              deletedAt: null,
            },
            select,
            take: 2,
          });
      if (named.length > 1)
        return reply.code(409).send({
          ok: false,
          error: "which_one",
          message: "More than one person here is called that. Type their @username.",
        });
      const target = named[0];
      if (!target) return reply.code(404).send({ ok: false, error: "user_not_found" });
      if (target.id === u.id)
        return reply.code(400).send({ ok: false, error: "cannot_invite_self" });
      // A block either way: no invite, and no message (lib/blocks.ts).
      if (await blockedEitherWay(u.id, target.id))
        return reply
          .code(403)
          .send({ ok: false, error: "not_delivered", message: "Invite not delivered." });
      const invite = await prisma.invite.create({
        data: {
          type: type as any,
          targetId,
          createdBy: u.id,
          maxUses: 1,
          expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
        },
      });
      const inviteUrl = `${WEB_URL}/invite/${invite.token}`;
      const msg =
        type === "PLATFORM"
          ? `${u.name} invited you to join Weered! ${inviteUrl}`
          : `${u.name} invited you to join a ${type.toLowerCase()}. ${inviteUrl}`;
      await prisma.directMessage.create({
        data: { fromId: u.id, toId: target.id, body: msg, site: siteOf(req) },
      });
      return reply.send({ ok: true, token: invite.token, url: inviteUrl, sentTo: target.name });
    },
  );

  app.delete(
    "/invites/:token",
    {
      schema: { tags: ["invites"], params: z.object({ token: z.string().min(1) }) },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const token = String((req as any).params?.token || "");
      const invite = await prisma.invite.findUnique({ where: { token } });
      if (!invite) return reply.code(404).send({ ok: false, error: "not_found" });
      // A floor's links: only lib/floorStaff.ts's accounts revoke as staff.
      const role = roleHere(
        await getGlobalRole(u.id),
        u.id,
        invite.type === "LOBBY" ? invite.targetId : null,
        invite.type === "ROOM" ? invite.targetId : null,
      );
      if (invite.createdBy !== u.id && !canAssignRoles(role))
        return reply.code(403).send({ ok: false, error: "forbidden" });
      await prisma.invite.delete({ where: { token } });
      return reply.send({ ok: true });
    },
  );
}
