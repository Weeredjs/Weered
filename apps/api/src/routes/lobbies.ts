import { isStaffRole } from "../lib/lobbyAuth";
import { log, swallow } from "../lib/logger";
import { publicModuleConfig } from "../lib/publicModuleConfig";
import { logLobbyAudit } from "../lib/lobbyAudit";
import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma";
import { FREE_LOBBIES, releaseEarnedListings } from "../lib/listingHold";
import { designCreateExtras } from "./lobbyDesign";
import { registerLobbyJoin } from "./lobbyJoin";
import { registerFrontDesk } from "./frontDesk";
import { isPlaceId } from "./places";
import { lobbyIdFree } from "../lib/lobbyAccess";
import { brandProblem } from "../lib/brandValues";
import { isLobbyKind, lobbyAddressProblem, lobbyWordsProblem } from "../lib/lobbyFields";
import { z } from "zod";
import { LobbyRole } from "@prisma/client";
import { lastMessageMap } from "../lib/roomRecency";
import {
  DEFAULT_ROLE_NAMES,
  DEFAULT_ROLE_ICONS,
  cleanRoleMap,
  cleanRoleIcons,
} from "../lib/lobbyRoles";
import { LEVEL_PERMS, hasLobbyPerm } from "../lib/lobbyPerms";
import { evictFromLobbyRooms } from "../lib/lobbyEviction";
import { broadcast as broadcastRoom, publishState, roleOf } from "../lib/roomState";
import { registerLobbyPresence } from "./lobbyPresence";

import { touchLobbyViewer } from "../lib/lobbyViewers";
import { lobbyOnlineCount } from "../lib/lobbyCount";
import { isOfficeFloor } from "../lib/officeFloors";
import { alertNewBuilder } from "../lib/growthSignals";
import { homeLobbiesOf } from "../lib/lobbyHomes";
import { lobbyUrl, pingIndexNow } from "../lib/indexNow";
import { DISCOVER_MODES, discoverMode, indexable, placedByWeered } from "../lib/discoverability";
import type { DiscoverMode } from "../lib/discoverability";
import { endLobbyTier } from "../lib/lobbyTierEnd";
import { adoptPicture, pictureName, pictureSize } from "../lib/adoptPicture";
import { officeListed, privacyOf } from "../lib/officeRoomAccess";

type Opts = {
  authFromHeader: (h?: string) => { id: string; name: string } | null;
  verifyToken: (token: string) => { id: string; name: string } | null;
  getGlobalRole: (userId: string) => Promise<string | null>;
  canAccessStaff: (role: string | null) => boolean;
  getLobbyRole: (userId: string, lobbyId: string) => Promise<LobbyRole | null>;
  applyWindroseReel: <T>(lobby: T) => T;
  lobbyAdminAccess: (req: any, reply: any, requiredLevel: number) => Promise<any>;
  globalAudit: (
    actorId: string,
    actorName: string,
    type: string,
    targetId?: string,
    note?: string,
    meta?: any,
  ) => Promise<void>;
  rooms: Map<string, any>;
  isNameReserved: (name: string, scope: "LOBBY" | "USERNAME" | "BOTH") => Promise<boolean>;
  awardNotoriety: (userId: string, action: string) => Promise<number | null>;
  send: (ws: any, msg: any) => void;
};

// Front-door answers can be personal (a real name, an age); moderators and
// up read them, Trusted members (level 2) see the list without them.
function doorAnswersFor<T extends { door?: unknown }>(
  ctx: { member?: { roleLevel?: number } | null; overrideRole?: string | null },
  members: T[],
): T[] {
  const level = ctx.overrideRole ? 5 : (ctx.member?.roleLevel ?? 1);
  return level >= 3 ? members : members.map((m) => ({ ...m, door: undefined }));
}

export default async function lobbiesRoutes(app: FastifyInstance, opts: Opts) {
  const {
    authFromHeader,
    verifyToken,
    getGlobalRole,
    canAccessStaff,
    getLobbyRole: _getLobbyRole,
    applyWindroseReel,
    lobbyAdminAccess,
    globalAudit: _globalAudit,
    rooms,
    isNameReserved,
    awardNotoriety,
    send,
  } = opts;

  // Public "N viewing" ping — records an anonymous viewer and returns the live
  // count. Works on any lobby page; no auth, no DB, no PII. See lib/lobbyViewers
  // for the caps and TTL pruning that keep the registry bounded.
  app.post("/lobbies/:id/viewing", async (req, reply) => {
    const id = String((req as any).params?.id || "").slice(0, 64);
    if (!id) return reply.send({ ok: true, count: 0 });
    const sid = String((req as any).body?.sid || "").slice(0, 64) || "anon";
    return reply.send({ ok: true, count: touchLobbyViewer(id, sid) });
  });

  app.get("/lobbies/:lobbyId/rooms", async (req, reply) => {
    const lobbyId = String((req as any).params?.lobbyId || "");
    // Only whether it exists: this read the whole lobby, design and all, to
    // throw it away, on one of the API's busiest calls.
    const lobby = await prisma.lobby.findUnique({ where: { id: lobbyId }, select: { id: true } });
    if (!lobby) return reply.code(404).send({ ok: false, error: "lobby_not_found" });
    const found = await prisma.room.findMany({
      where: { lobbyId },
      orderBy: [{ isEvent: "desc" }, { pinned: "desc" }, { updatedAt: "desc" }],
      select: {
        id: true,
        name: true,
        description: true,
        locked: true,
        pinned: true,
        isEvent: true,
        ownerId: true,
        iconUrl: true,
        bannerUrl: true,
        accentColor: true,
        minLevel: true,
        defaultModule: true,
        _count: { select: { members: true } },
      },
    });
    const list = officeListed(found, authFromHeader(req.headers.authorization));
    const lastMsgByRoom = await lastMessageMap(list.map((r) => r.id));
    const out = list.map((r) => {
      const wsRoom = rooms.get(r.id);
      const onlineUsers: { id: string; name: string; avatar?: string }[] = [];
      // A gated room (Room.minLevel) shows how many are inside, never who: the
      // occupants of a staff room are part of what the gate protects.
      if (wsRoom?.users && !(Number((r as any).minLevel) > 0)) {
        for (const [uid, u] of wsRoom.users) {
          if (onlineUsers.length >= 4) break;
          onlineUsers.push({ id: uid, name: u?.name || uid, avatar: u?.avatar || undefined });
        }
      }
      return {
        id: r.id,
        roomId: r.id,
        name: r.name || r.id,
        description: r.description || "",
        onlineCount: wsRoom?.users?.size ?? 0,
        onlineUsers,
        lastMessageAt: lastMsgByRoom.get(r.id)?.toISOString() ?? null,
        lastActiveAt: wsRoom?.lastActiveAt ?? null,
        locked: Boolean(r.locked),
        pinned: Boolean((r as any).pinned),
        isEvent: Boolean((r as any).isEvent),
        iconUrl: (r as any).iconUrl || null,
        bannerUrl: (r as any).bannerUrl || null,
        accentColor: (r as any).accentColor || null,
        lobbyId,
        ownerId: r.ownerId,
        hasPassword: !!(wsRoom?.passwordHash || (r as any).passwordHash),
        minLevel: Number((r as any).minLevel) || 0,
        defaultModule: (r as any).defaultModule || null,
        _count: r._count,
      };
    });
    return { ok: true, rooms: out };
  });

  app.post(
    "/lobbies/:lobbyId/claim",
    {
      schema: { tags: ["lobbies"], params: z.object({ lobbyId: z.string().min(1) }) },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      // Staff only (audit 2026-09-27). Any signed-in user could claim any lobby
      // with no owner (43 of 53 in production) and get level 5 plus a verified
      // badge: room creation, guest invites, CRCON linking and gated rooms. The
      // Magic lobby "mtg" was the way into the ECEB consult rooms. No client
      // calls this; handing a community to its leader is a staff action.
      if (!canAccessStaff(await getGlobalRole(u.id)))
        return reply.code(403).send({ ok: false, error: "staff_only" });
      const lobbyId = String((req as any).params?.lobbyId || "");
      const lobby = await prisma.lobby.findUnique({ where: { id: lobbyId } });
      if (!lobby) return reply.code(404).send({ ok: false, error: "lobby_not_found" });
      await prisma.lobby.update({
        where: { id: lobbyId },
        data: { ownerId: u.id, verified: true },
      });
      await prisma.lobbyMember.upsert({
        where: { lobbyId_userId: { lobbyId, userId: u.id } },
        update: { role: LobbyRole.OWNER, roleLevel: 5 },
        create: { lobbyId, userId: u.id, name: u.name, role: LobbyRole.OWNER, roleLevel: 5 },
      });
      return reply.send({ ok: true, lobbyId, claimed: true });
    },
  );

  app.get("/lobbies", async (_req, reply) => {
    const lobbies = await prisma.lobby.findMany({
      where: { unlisted: false }, // browse is a listing surface; unlisted means absent from it
      select: {
        id: true,
        name: true,
        description: true,
        verified: true,
        pinned: true,
        // Downtown's front row (web lib/downtownOrder.ts), set from Ops.
        featured: true,
        // Listed on Weered but kept out of search engines (lib/discoverability.ts).
        searchHidden: true,
        moduleType: true,
        accentColor: true,
        logoUrl: true,
        bannerUrl: true,
        _count: { select: { rooms: true, members: true } },
      },
      orderBy: [{ pinned: "desc" }, { name: "asc" }],
    });
    const enriched = lobbies.map((l: any) =>
      applyWindroseReel({
        ...l,
        searchHidden: !indexable(l),
        onlineCount: lobbyOnlineCount(rooms, l.id),
      }),
    );
    return reply.send({ ok: true, lobbies: enriched });
  });

  // Where each name in the Town Square is from (lib/lobbyHomes.ts): public
  // lobbies only, up to 50 people a call.
  app.get(
    "/lobbies/homes",
    { config: { rateLimit: { max: 120, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const ids = String((req.query as any)?.ids || "")
        .split(",")
        .filter(Boolean);
      reply.header("Cache-Control", "public, max-age=300");
      return reply.send({ ok: true, homes: await homeLobbiesOf(ids) });
    },
  );

  app.get("/me/lobbies", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.send({ ok: true, lobbies: [] });
    const memberships = await prisma.lobbyMember.findMany({
      where: { userId: u.id },
      select: { lobbyId: true, role: true, roleLevel: true },
    });
    if (memberships.length === 0) return reply.send({ ok: true, lobbies: [] });
    const lobbyIds = memberships.map((m: any) => m.lobbyId);
    const lobbies = await prisma.lobby.findMany({
      where: { id: { in: lobbyIds }, deletedAt: null },
      select: {
        id: true,
        name: true,
        description: true,
        verified: true,
        pinned: true,
        accentColor: true,
        logoUrl: true,
        bannerUrl: true,
        _count: { select: { rooms: true, members: true } },
      },
    });
    const memberMap = new Map<string, any>(memberships.map((m: any) => [m.lobbyId, m]));
    const enriched = lobbies.map((l: any) => ({
      ...l,
      onlineCount: lobbyOnlineCount(rooms, l.id),
      role: memberMap.get(l.id)?.role || "MEMBER",
      roleLevel: memberMap.get(l.id)?.roleLevel ?? 1,
    }));
    return reply.send({ ok: true, lobbies: enriched });
  });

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
      .filter((id) => id && id !== "lobby" && !isOfficeFloor(id));
    if (!ids.length) return reply.send(none);
    const lobbies = await prisma.lobby.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: { id: true, name: true, logoUrl: true, accentColor: true },
    });
    if (!lobbies.length) return reply.send(none);
    const byId = new Map<string, any>(lobbies.map((l: any) => [l.id, l]));
    const posts = await prisma.forumPost.findMany({
      where: { lobbyId: { in: [...byId.keys()] }, category: "ANNOUNCEMENT", removedAt: null },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { id: true, title: true, lobbyId: true, authorName: true, createdAt: true },
    });
    const live: any[] = [];
    for (const r of rooms.values() as Iterable<any>) {
      const lobbyId = String(r?.lobbyId || "");
      if (!byId.has(lobbyId)) continue;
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

  app.get("/lobbies/:id", async (req, reply) => {
    const id = (req.params as any).id as string;
    const lobby = await prisma.lobby.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        description: true,
        verified: true,
        pinned: true,
        moduleType: true,
        moduleConfig: true,
        keywords: true,
        accentColor: true,
        logoUrl: true,
        bannerUrl: true,
        websiteUrl: true,
        joinMode: true,
        ownerId: true,
        enabledModules: true,
        // Display labels, not secrets — every surface that renders a member's
        // name needs these to turn their role level into a title and icon.
        roleNames: true,
        roleIcons: true,
        memberPerks: true,
        layout: true,
        customDomain: true,
        domainStatus: true,
        unlisted: true,
        searchHidden: true,
        featured: true,
        rooms: {
          select: {
            id: true,
            name: true,
            description: true,
            locked: true,
            ownerId: true,
            isEvent: true,
            pinned: true,
            iconUrl: true,
            bannerUrl: true,
            accentColor: true,
            minLevel: true,
            defaultModule: true,
            _count: { select: { members: true } },
          },
          orderBy: [{ isEvent: "desc" }, { name: "asc" }],
        },
        _count: { select: { rooms: true, members: true } },
        tiers: {
          where: { active: true },
          select: {
            id: true,
            name: true,
            priceMonthly: true,
            color: true,
            grantLevel: true,
            sortOrder: true,
          },
          orderBy: { sortOrder: "asc" },
        },
        deletedAt: true,
      },
    });
    // A deleted lobby is gone to everyone (lib/lobbyDelete.ts); staff restore
    // it from Ops.
    if (!lobby || lobby.deletedAt) return reply.code(404).send({ ok: false, error: "not_found" });

    (lobby as any).rooms = officeListed(lobby.rooms, authFromHeader(req.headers.authorization));
    const lastMsgByRoom = await lastMessageMap(lobby.rooms.map((r: any) => r.id));
    const enrichedRooms = lobby.rooms.map((r: any) => {
      const wsRoom = rooms.get(r.id);
      const onlineUsers: { id: string; name: string; avatar?: string }[] = [];
      // A gated room (Room.minLevel) shows how many are inside, never who: the
      // occupants of a staff room are part of what the gate protects.
      if (wsRoom?.users && !(Number((r as any).minLevel) > 0)) {
        for (const [uid, u] of wsRoom.users) {
          if (onlineUsers.length >= 4) break;
          onlineUsers.push({ id: uid, name: u?.name || uid, avatar: u?.avatar || undefined });
        }
      }
      return {
        ...r,
        onlineCount: wsRoom?.users?.size ?? 0,
        onlineUsers,
        lastMessageAt: lastMsgByRoom.get(r.id)?.toISOString() ?? null,
        lastActiveAt: wsRoom?.lastActiveAt ?? null,
        privacy: privacyOf(r.id),
      };
    });

    let membership: any = null;
    let joinRequest: any = null;
    const u = authFromHeader((req as any).headers?.authorization);
    if (u && (u as any).guest) {
      // A guest of this lobby, in on its guest link (routes/guestJoin.ts), is in
      // for the visit: a member's view at the first rank, so the page opens the
      // lobby rather than a join button a guest can't press. No other lobby.
      if ((u as any).scope?.lobby === id) membership = { role: "GUEST", roleLevel: 1, guest: true };
    } else if (u) {
      const member = await prisma.lobbyMember.findUnique({
        where: { lobbyId_userId: { lobbyId: id, userId: u.id } },
        select: { role: true, roleLevel: true },
      });
      if (member) {
        membership = { role: member.role, roleLevel: member.roleLevel };
      } else if (lobby.joinMode === "APPROVAL") {
        const req2 = await prisma.lobbyJoinRequest.findUnique({
          where: { lobbyId_userId: { lobbyId: id, userId: u.id } },
          select: { status: true, createdAt: true, denyReason: true },
        });
        if (req2) joinRequest = req2;
      }
    }

    return reply.send({
      ok: true,
      // Fall back to the standard titles the way the admin view does, so a lobby
      // that never customised its roles still labels ranks ("Owner",
      // "Moderator") wherever a member's level is shown. Icons default to none —
      // an unconfigured lobby stays visually exactly as it was.
      lobby: applyWindroseReel({
        ...lobby,
        // The page's robots tag follows the owner's choice (lib/discoverability.ts).
        indexable: indexable(lobby),
        moduleConfig: publicModuleConfig(lobby.moduleConfig) as any,
        roleNames: lobby.roleNames || DEFAULT_ROLE_NAMES,
        roleIcons: lobby.roleIcons || DEFAULT_ROLE_ICONS,
        rooms: enrichedRooms,
      }),
      membership,
      joinRequest,
    });
  });

  registerLobbyJoin(app, { authFromHeader, lobbyAdminAccess });
  registerFrontDesk(app, { authFromHeader });

  app.post(
    "/lobbies",
    {
      schema: {
        tags: ["lobbies"],
        body: z.object({ id: z.string().min(1), name: z.string().min(1) }).passthrough(),
      },
    },
    async (req, reply) => {
      const token = String((req.headers.authorization || "").replace("Bearer ", "").trim());
      const u = verifyToken(token);
      if (!u) return reply.code(401).send({ error: "Unauthorized" });
      const role = await getGlobalRole(u.id);
      const isStaff = isStaffRole(role);
      // "u-" ids are members' places (routes/places.ts), made there, never here.
      if (String((req.body as any)?.id || "").startsWith("u-"))
        return reply.code(403).send({
          ok: false,
          error: "name_reserved",
          message: "Addresses starting with u- are for members' places.",
        });
      // The address and the words are held to one set of rules, checked before
      // anything is looked up (lib/lobbyFields.ts). This route used to take
      // any text of any length for all of them.
      const sent = req.body as any;
      const badAddress = lobbyAddressProblem(sent?.id, isStaff);
      if (badAddress)
        return reply
          .code(badAddress.error === "name_reserved" ? 403 : 400)
          .send({ ok: false, ...badAddress });
      const badWords = lobbyWordsProblem(sent);
      if (badWords) return reply.code(400).send({ ok: false, ...badWords });
      if (sent?.moduleType != null && !isLobbyKind(sent.moduleType))
        return reply
          .code(400)
          .send({ ok: false, error: "bad_kind", message: "That isn't a kind of lobby." });

      // Lobbies are free for everyone, up to three each (James 2026-11-02);
      // Kingpin and staff have no limit. A free account's new lobby is held
      // off the listings until people join it (lib/listingHold.ts).
      let held = false;
      if (!isStaff) {
        const dbUser = await prisma.user.findUnique({
          where: { id: u.id },
          select: { tier: true },
        });
        const tier = String(dbUser?.tier ?? "INNOCENT");
        // A member's place (routes/places.ts) never counts toward the limit.
        const ownedCount = await prisma.lobby.count({
          // A deleted lobby gives its slot back (lib/lobbyDelete.ts).
          where: { ownerId: u.id, deletedAt: null, NOT: { id: { startsWith: "u-" } } },
        });
        if (tier !== "KINGPIN" && ownedCount >= FREE_LOBBIES) {
          return reply.code(403).send({
            ok: false,
            error: "lobby_limit",
            message: `You have ${FREE_LOBBIES} lobbies already, the most one account can have.`,
          });
        }
        held = tier === "INNOCENT";
      }

      const {
        id,
        name,
        description = "",
        pinned = false,
        moduleType = "NONE",
        moduleConfig,
        keywords = [],
        accentColor,
        logoUrl,
        bannerUrl,
        websiteUrl,
        layout,
        enabledModules,
      } = req.body as any;
      if (!id || !name) return reply.code(400).send({ ok: false, error: "id and name required" });
      // Colours and links land in other people's pages (lib/brandValues.ts).
      const badBrand = brandProblem({ accentColor, logoUrl, bannerUrl, websiteUrl });
      if (badBrand)
        return reply.code(400).send({ ok: false, error: "bad_branding", message: badBrand });

      if (!isStaff) {
        const reserved = await isNameReserved(String(id), "LOBBY");
        if (reserved)
          return reply.code(403).send({
            ok: false,
            error: "name_reserved",
            message: "This lobby name is reserved and cannot be used.",
          });
      }

      const shouldPin = isStaff ? Boolean(pinned) : false;

      // POST /lobbies CREATES. It used to be an upsert whose update branch never
      // checked ownership, so any paid user could rewrite ANY existing lobby's
      // name, branding, moduleType and moduleConfig by posting its id — and a
      // one-line body reset a client demo lobby to moduleType NONE. Editing an
      // existing lobby goes through the admin routes, which check the caller's
      // level. Staff keep the upsert (seeding and ops tools use it). The only web
      // caller is app/lobby/create, which checks the slug is free first.
      const existing = await prisma.lobby.findUnique({
        where: { id: String(id) },
        select: { id: true },
      });
      if (!isStaff && existing)
        return reply.code(409).send({
          ok: false,
          error: "lobby_exists",
          message: "A lobby with that id already exists.",
        });
      // A room already holding a new lobby's id would be that lobby's chat,
      // owned by whoever made the room (lib/lobbyAccess.ts lobbyIdFree).
      if (!existing && !(await lobbyIdFree(String(id))))
        return reply.code(409).send({
          ok: false,
          error: "lobby_exists",
          message: "That name is taken. Try another.",
        });
      // A logo or banner linked from another site is copied in and screened
      // like an upload (lib/adoptPicture.ts).
      const logo = await adoptPicture(logoUrl, {
        kind: "banners",
        name: pictureName.lobby(String(id), "logo"),
        uploaderId: u.id,
        ...pictureSize.logo,
      });
      if (!logo.ok)
        return reply.code(logo.code).send({ ok: false, error: logo.error, message: logo.message });
      const banner = await adoptPicture(bannerUrl, {
        kind: "banners",
        name: pictureName.lobby(String(id), "banner"),
        uploaderId: u.id,
        ...pictureSize.banner,
      });
      if (!banner.ok)
        return reply
          .code(banner.code)
          .send({ ok: false, error: banner.error, message: banner.message });
      // moduleConfig drives server-side behaviour (workers, integrations, the
      // virtual-airline Dispatch voice), so only staff set it through here. The
      // create page never sends it.
      const safeModuleConfig = isStaff ? moduleConfig : undefined;

      // The composer sends its design and feature picks with the create.
      const createExtras = designCreateExtras(layout, enabledModules);

      const lobby = await prisma.lobby.upsert({
        where: { id: String(id) },
        update: {
          name: String(name),
          description: String(description ?? ""),
          pinned: shouldPin,
          moduleType: moduleType ?? "NONE",
          moduleConfig: safeModuleConfig ?? undefined,
          keywords: Array.isArray(keywords) ? keywords.map(String) : [],
          accentColor: accentColor ?? null,
          logoUrl: logo.url ?? null,
          bannerUrl: banner.url ?? null,
          websiteUrl: websiteUrl ?? null,
        },
        create: {
          id: String(id),
          name: String(name),
          description: String(description ?? ""),
          pinned: shouldPin,
          verified: true,
          ownerId: u.id,
          moduleType: moduleType ?? "NONE",
          moduleConfig: safeModuleConfig ?? undefined,
          keywords: Array.isArray(keywords) ? keywords.map(String) : [],
          accentColor: accentColor ?? null,
          logoUrl: logo.url ?? null,
          bannerUrl: banner.url ?? null,
          websiteUrl: websiteUrl ?? null,
          ...(held ? { unlisted: true, listingHeld: true } : {}),
          ...createExtras,
        },
      });
      // The creator is the owner: give them the level-5 membership every admin
      // route checks. Without this row lobbyAdminAccess() 403'd a non-staff owner
      // out of their own lobby's admin (it reads LobbyMember.roleLevel only).
      if (lobby.ownerId === u.id)
        await prisma.lobbyMember
          .upsert({
            where: { lobbyId_userId: { lobbyId: lobby.id, userId: u.id } },
            update: { roleLevel: 5, role: "OWNER" },
            create: {
              lobbyId: lobby.id,
              userId: u.id,
              name: u.name || "",
              roleLevel: 5,
              role: "OWNER",
            },
          })
          .catch(swallow);
      awardNotoriety(u.id, "LOBBY_CREATED").catch(swallow);
      // Someone outside staff built one: James hears now (lib/growthSignals.ts).
      if (!existing && !isStaff)
        void alertNewBuilder({
          id: lobby.id,
          name: lobby.name,
          description: lobby.description,
          ownerId: u.id,
        });
      // Public from the start (a paid or staff account's): the search engines
      // hear now. A held one is told when it's released (lib/listingHold.ts).
      if (!existing && !lobby.unlisted) void pingIndexNow([lobbyUrl(lobby.id)]);
      return reply.send({ ok: true, lobby });
    },
  );

  // GET /lobbies/:lobbyId/presence lives in routes/lobbyPresence.ts.
  registerLobbyPresence(app, { authFromHeader, getGlobalRole, canAccessStaff, rooms });

  app.get("/lobbies/:lobbyId/presence/:userId/game-card", async (req, reply) => {
    const token = String((req.headers.authorization || "").replace("Bearer ", "").trim());
    const u = verifyToken(token);
    if (!u) return reply.code(401).send({ error: "Unauthorized" });

    const { lobbyId, userId: targetUserId } = req.params as any;
    const lobby = await prisma.lobby.findUnique({
      where: { id: lobbyId },
      select: { moduleType: true },
    });
    if (!lobby) return reply.code(404).send({ ok: false, error: "not_found" });
    if (lobby.moduleType === "NONE" || lobby.moduleType === "FEED") {
      return reply.send({ ok: true, hasCard: false });
    }

    const account = await prisma.userGameAccount.findUnique({
      where: { userId_gameType: { userId: targetUserId, gameType: lobby.moduleType } },
      select: { displayName: true, platform: true, cardData: true, cardCachedAt: true },
    });
    if (!account?.cardData) return reply.send({ ok: true, hasCard: false });

    const isStale =
      !account.cardCachedAt ||
      Date.now() - new Date(account.cardCachedAt).getTime() > 5 * 60 * 1000;

    return reply.send({
      ok: true,
      hasCard: true,
      gameType: lobby.moduleType,
      displayName: account.displayName,
      platform: account.platform,
      cardData: account.cardData,
      isStale,
    });
  });

  // Who can find it (lib/discoverability.ts): the owner's choice of public,
  // on Weered only, or link only. Featured and pinned lobbies are placed by
  // Weered and stay public; a place is found by its link and its gate. Coming
  // back from link only, a free account's lobby goes through the listing hold
  // again (lib/listingHold.ts), so hiding and unhiding never skips it.
  app.patch("/lobbies/:id/admin/discover", async (req, reply) => {
    const ctx = await lobbyAdminAccess(req, reply, 4);
    if (!ctx) return;
    const mode = String((req.body as any)?.mode || "") as DiscoverMode;
    if (!DISCOVER_MODES.includes(mode))
      return reply.code(400).send({ ok: false, error: "invalid_mode" });
    const l = ctx.lobby as any;
    if (isPlaceId(l.id))
      return reply.code(400).send({
        ok: false,
        error: "place",
        message: "A place is found by its link, and its gate decides who comes in.",
      });
    if (placedByWeered(l) && mode !== "public")
      return reply.code(400).send({
        ok: false,
        error: "placed_by_weered",
        message: "Weered features this lobby, so it stays public. Ask us to take it off first.",
      });

    const data: any = { searchHidden: mode !== "public" };
    if (mode === "link") {
      data.unlisted = true;
      data.listingHeld = false;
    } else if (l.unlisted && !l.listingHeld) {
      // Back from link only. Held again if a new lobby by its owner would be.
      let hold = false;
      if (l.ownerId) {
        const role = await getGlobalRole(l.ownerId);
        if (!isStaffRole(role)) {
          const owner = await prisma.user.findUnique({
            where: { id: l.ownerId },
            select: { tier: true },
          });
          hold = String(owner?.tier ?? "INNOCENT") === "INNOCENT";
        }
      }
      data.unlisted = hold;
      data.listingHeld = hold;
    }
    await prisma.lobby.update({ where: { id: l.id }, data });
    if (data.listingHeld) await releaseEarnedListings().catch(swallow);
    const after = await prisma.lobby.findUnique({
      where: { id: l.id },
      select: {
        unlisted: true,
        searchHidden: true,
        listingHeld: true,
        featured: true,
        pinned: true,
      },
    });
    if (after && indexable(after) && !indexable(l)) void pingIndexNow([lobbyUrl(l.id)]);

    await logLobbyAudit({
      lobbyId: l.id,
      type: "discover_changed",
      actorId: ctx.member?.userId ?? ctx.user.id,
      actorName: ctx.member?.name ?? ctx.user.name ?? "Staff",
      note: `Who can find it: ${mode}`,
    });
    return reply.send({
      ok: true,
      discover: after ? discoverMode(after) : mode,
      discoverHeld: Boolean(after?.listingHeld),
    });
  });

  app.get("/lobbies/:id/admin", async (req, reply) => {
    const ctx = await lobbyAdminAccess(req, reply, 2);
    if (!ctx) return;
    const { lobby, member, overrideRole, globalRole } = ctx;
    const lobbyId = lobby.id;

    const [members, roomList, auditList, banList] = await Promise.all([
      prisma.lobbyMember.findMany({
        where: { lobbyId },
        orderBy: [{ roleLevel: "desc" }, { name: "asc" }],
        select: {
          id: true,
          userId: true,
          name: true,
          role: true,
          roleLevel: true,
          createdAt: true,
          // What they told the front door (lib/lobbyDoor.ts DoorEntry).
          door: true,
        },
      }),
      prisma.room.findMany({
        where: { lobbyId },
        orderBy: { updatedAt: "desc" },
        select: {
          id: true,
          name: true,
          locked: true,
          ownerId: true,
          _count: { select: { members: true } },
        },
      }),
      prisma.lobbyAudit.findMany({
        where: { lobbyId },
        orderBy: { ts: "desc" },
        take: 100,
      }),
      prisma.lobbyBan.findMany({
        where: { lobbyId },
        select: { id: true, userId: true, reason: true, createdAt: true },
      }),
    ]);

    const roleNames = lobby.roleNames || DEFAULT_ROLE_NAMES;
    const roleIcons = lobby.roleIcons || DEFAULT_ROLE_ICONS;
    const myLevel = overrideRole ? 5 : (member?.roleLevel ?? 1);
    // Below Moderator (3) the panel is a read-only roster: members and rooms,
    // not moderation history, ban reasons, the join password, the word filters
    // or private module config. At vOCN level 2 is every pilot (audit 2026-09-27).
    const canModerate = myLevel >= 3;

    return reply.send({
      ok: true,
      lobby: {
        id: lobby.id,
        name: lobby.name,
        // Who owns it (public on the lobby page too): the Delete tab is theirs.
        ownerId: (lobby as any).ownerId ?? null,
        description: lobby.description,
        verified: lobby.verified,
        pinned: lobby.pinned,
        moduleType: lobby.moduleType,
        moduleConfig: canModerate ? lobby.moduleConfig : publicModuleConfig(lobby.moduleConfig),
        accentColor: lobby.accentColor,
        logoUrl: lobby.logoUrl,
        bannerUrl: lobby.bannerUrl,
        websiteUrl: lobby.websiteUrl,
        keywords: lobby.keywords,
        enabledModules: lobby.enabledModules,
        // Admin → What's inside and Front door edit parts of it in place.
        layout: lobby.layout ?? null,
        roleNames,
        roleIcons,
        joinMode: lobby.joinMode || "OPEN",
        // Hashed now (routes/lobbyJoin.ts), so only whether one is set.
        hasJoinPassword: canModerate ? !!lobby.joinPassword : undefined,
        blockedWords: canModerate ? lobby.blockedWords || [] : [],
        blockedDomains: canModerate ? lobby.blockedDomains || [] : [],
        newAccountChatHours: lobby.newAccountChatHours ?? 0,
        newAccountLinkHours: (lobby as any).newAccountLinkHours ?? 0,
        // Branding → member perks edits these; they were never sent, so the
        // editor always opened empty and a save wiped the saved ones.
        memberPerks: Array.isArray((lobby as any).memberPerks) ? (lobby as any).memberPerks : [],
        // Admin → Front door → Who can find it (lib/discoverability.ts).
        discover: discoverMode(lobby as any),
        discoverHeld: Boolean((lobby as any).listingHeld),
        discoverLocked: placedByWeered(lobby as any) || isPlaceId(lobby.id),
      },
      members: doorAnswersFor(ctx, members),
      rooms: roomList.map((r: any) => ({
        id: r.id,
        name: r.name || r.id,
        locked: Boolean(r.locked),
        ownerId: r.ownerId,
        onlineCount: rooms.get(r.id)?.users.size ?? 0,
        memberCount: r._count?.members ?? 0,
      })),
      audit: canModerate ? auditList : [],
      bans: canModerate ? banList : [],
      myLevel,
      overrideRole,
      globalRole: String(globalRole),
      perms: LEVEL_PERMS[myLevel] || [],
    });
  });

  app.patch(
    "/lobbies/:id/admin/branding",
    {
      schema: { tags: ["lobbies"], params: z.object({ id: z.string().min(1) }) },
    },
    async (req, reply) => {
      const ctx = await lobbyAdminAccess(req, reply, 4);
      if (!ctx) return;
      if (
        !hasLobbyPerm(
          ctx.member?.roleLevel ?? (ctx.overrideRole ? 5 : 1),
          "edit_branding",
          ctx.overrideRole,
        )
      ) {
        return reply.code(403).send({ ok: false, error: "no_permission" });
      }
      const body: any = (req as any).body || {};
      const badBrand = brandProblem({
        accentColor: body.accentColor,
        logoUrl: body.logoUrl,
        bannerUrl: body.bannerUrl,
        websiteUrl: body.websiteUrl,
      });
      if (badBrand)
        return reply.code(400).send({ ok: false, error: "bad_branding", message: badBrand });
      // Text over a limit is refused with the reason, never cut. This route
      // used to cut a description to 500 characters and answer "Saved.", and
      // the Branding tab sends the description with every save, so saving a
      // colour shortened a long one mid-sentence (lib/lobbyFields.ts).
      const badWords = lobbyWordsProblem(body);
      if (badWords) return reply.code(400).send({ ok: false, ...badWords });
      const data: any = {};
      if (typeof body.name === "string") data.name = body.name;
      if (typeof body.description === "string") data.description = body.description;
      // An emptied box takes the colour or the link off. The Branding tab
      // sends null for one, and null used to be skipped here: a logo or a
      // website, once set, could never be removed, and the tab said "Saved."
      for (const k of ["accentColor", "logoUrl", "bannerUrl", "websiteUrl"] as const)
        if (body[k] === null || typeof body[k] === "string") data[k] = body[k] || null;
      // A logo or banner linked from another site is copied in and screened
      // like an upload (lib/adoptPicture.ts); the old copy is removed.
      for (const [k, slot] of [
        ["logoUrl", "logo"],
        ["bannerUrl", "banner"],
      ] as const) {
        if (typeof data[k] !== "string" || data[k] === ctx.lobby[k]) continue;
        const got = await adoptPicture(data[k], {
          kind: "banners",
          name: pictureName.lobby(ctx.lobby.id, slot),
          uploaderId: ctx.user.id,
          replacing: ctx.lobby[k] ?? null,
          ...pictureSize[slot],
        });
        if (!got.ok)
          return reply.code(got.code).send({ ok: false, error: got.error, message: got.message });
        data[k] = got.url;
      }
      if (Array.isArray(body.keywords)) data.keywords = body.keywords;

      if (Object.keys(data).length === 0)
        return reply.code(400).send({ ok: false, error: "nothing_to_update" });

      await prisma.lobby.update({ where: { id: ctx.lobby.id }, data });
      await logLobbyAudit({
        lobbyId: ctx.lobby.id,
        type: "branding_update",
        actorId: ctx.user.id,
        actorName: ctx.user.name,
        note: Object.keys(data).join(", "),
      });
      return reply.send({ ok: true, updated: Object.keys(data) });
    },
  );

  app.patch(
    "/lobbies/:id/admin/perks",
    {
      schema: { tags: ["lobbies"], params: z.object({ id: z.string().min(1) }) },
    },
    async (req, reply) => {
      const ctx = await lobbyAdminAccess(req, reply, 4);
      if (!ctx) return;
      if (
        !hasLobbyPerm(
          ctx.member?.roleLevel ?? (ctx.overrideRole ? 5 : 1),
          "edit_branding",
          ctx.overrideRole,
        )
      ) {
        return reply.code(403).send({ ok: false, error: "no_permission" });
      }
      const body: any = (req as any).body || {};
      if (!Array.isArray(body.memberPerks)) {
        return reply.code(400).send({ ok: false, error: "memberPerks_must_be_array" });
      }
      const perks: string[] = body.memberPerks
        .filter((p: any) => typeof p === "string")
        .map((p: string) => p.trim().slice(0, 80))
        .filter((p: string) => p.length > 0)
        .slice(0, 5);
      await prisma.lobby.update({
        where: { id: ctx.lobby.id },
        data: { memberPerks: perks },
      });
      await logLobbyAudit({
        lobbyId: ctx.lobby.id,
        type: "perks_update",
        actorId: ctx.user.id,
        actorName: ctx.user.name,
        note: `${perks.length} perks`,
      });
      return reply.send({ ok: true, memberPerks: perks });
    },
  );

  app.patch(
    "/lobbies/:id/admin/moderation",
    {
      schema: { tags: ["lobbies"], params: z.object({ id: z.string().min(1) }) },
    },
    async (req, reply) => {
      const ctx = await lobbyAdminAccess(req, reply, 4);
      if (!ctx) return;
      if (
        !hasLobbyPerm(
          ctx.member?.roleLevel ?? (ctx.overrideRole ? 5 : 1),
          "edit_branding",
          ctx.overrideRole,
        )
      ) {
        return reply.code(403).send({ ok: false, error: "no_permission" });
      }
      const body: any = (req as any).body || {};
      const cleanList = (arr: unknown, max = 100) =>
        Array.isArray(arr)
          ? Array.from(
              new Set(
                arr
                  .map((s) =>
                    String(s || "")
                      .trim()
                      .toLowerCase(),
                  )
                  .filter((s) => s.length > 0 && s.length <= 60),
              ),
            ).slice(0, max)
          : null;

      const data: any = {};
      if (body.blockedWords !== undefined) {
        const v = cleanList(body.blockedWords);
        if (v === null) return reply.code(400).send({ ok: false, error: "blockedWords_invalid" });
        data.blockedWords = v;
      }
      if (body.blockedDomains !== undefined) {
        const v = cleanList(body.blockedDomains);
        if (v === null) return reply.code(400).send({ ok: false, error: "blockedDomains_invalid" });
        data.blockedDomains = v;
      }
      if (body.newAccountChatHours !== undefined) {
        const n = Math.max(0, Math.min(720, Number(body.newAccountChatHours) || 0));
        data.newAccountChatHours = n;
      }
      if (body.newAccountLinkHours !== undefined) {
        const n = Math.max(0, Math.min(720, Number(body.newAccountLinkHours) || 0));
        data.newAccountLinkHours = n;
      }
      if (Object.keys(data).length === 0)
        return reply.code(400).send({ ok: false, error: "no_changes" });

      await prisma.lobby.update({ where: { id: ctx.lobby.id }, data });
      await logLobbyAudit({
        lobbyId: ctx.lobby.id,
        type: "moderation_update",
        actorId: ctx.user.id,
        actorName: ctx.user.name,
        note: JSON.stringify(data),
      });
      return reply.send({ ok: true, ...data });
    },
  );

  app.patch(
    "/lobbies/:id/admin/modules",
    {
      schema: { tags: ["lobbies"], params: z.object({ id: z.string().min(1) }) },
    },
    async (req, reply) => {
      const ctx = await lobbyAdminAccess(req, reply, 4);
      if (!ctx) return;
      if (
        !hasLobbyPerm(
          ctx.member?.roleLevel ?? (ctx.overrideRole ? 5 : 1),
          "edit_branding",
          ctx.overrideRole,
        )
      ) {
        return reply.code(403).send({ ok: false, error: "no_permission" });
      }
      const body: any = (req as any).body || {};
      const valid = [
        "voice",
        "youtube",
        "video",
        "screen",
        "twitch",
        "browser",
        "article",
        "custom",
        "reddit",
        "fakeout",
        "hq",
      ];
      const enabledModules = Array.isArray(body.enabledModules)
        ? isPlaceId(ctx.lobby.id)
          ? [] // members' places are text only (routes/places.ts)
          : body.enabledModules.filter((m: string) => valid.includes(m))
        : null;
      if (!enabledModules)
        return reply.code(400).send({ ok: false, error: "enabledModules required" });

      await prisma.lobby.update({ where: { id: ctx.lobby.id }, data: { enabledModules } });
      await logLobbyAudit({
        lobbyId: ctx.lobby.id,
        type: "modules_update",
        actorId: ctx.user.id,
        actorName: ctx.user.name,
        note: enabledModules.join(", "),
      });
      return reply.send({ ok: true, enabledModules });
    },
  );

  app.patch(
    "/lobbies/:id/admin/roles",
    {
      schema: { tags: ["lobbies"], params: z.object({ id: z.string().min(1) }) },
    },
    async (req, reply) => {
      const ctx = await lobbyAdminAccess(req, reply, 5);
      if (!ctx) return;
      if (
        !hasLobbyPerm(
          ctx.member?.roleLevel ?? (ctx.overrideRole ? 5 : 1),
          "manage_roles",
          ctx.overrideRole,
        )
      ) {
        return reply.code(403).send({ ok: false, error: "no_permission" });
      }
      const body: any = (req as any).body || {};
      const roleNames = body.roleNames;
      if (!roleNames || typeof roleNames !== "object")
        return reply.code(400).send({ ok: false, error: "roleNames required" });
      const clean = cleanRoleMap(roleNames, DEFAULT_ROLE_NAMES, 24);

      // Icons are optional: a client that never sends them (or an older one)
      // leaves whatever the lobby already had rather than clearing it.
      const iconsIn = body.roleIcons;
      const cleanIcons =
        iconsIn && typeof iconsIn === "object"
          ? cleanRoleIcons(
              iconsIn,
              (ctx.lobby.roleIcons as Record<string, string> | null) ?? DEFAULT_ROLE_ICONS,
            )
          : null;

      await prisma.lobby.update({
        where: { id: ctx.lobby.id },
        data: { roleNames: clean, ...(cleanIcons ? { roleIcons: cleanIcons } : {}) },
      });
      await logLobbyAudit({
        lobbyId: ctx.lobby.id,
        type: "roles_renamed",
        actorId: ctx.user.id,
        actorName: ctx.user.name,
        note: JSON.stringify(cleanIcons ? { names: clean, icons: cleanIcons } : clean),
      });
      return reply.send({ ok: true, roleNames: clean, roleIcons: cleanIcons ?? undefined });
    },
  );

  app.get("/lobbies/:id/admin/members", async (req, reply) => {
    const ctx = await lobbyAdminAccess(req, reply, 2);
    if (!ctx) return;
    const members = await prisma.lobbyMember.findMany({
      where: { lobbyId: ctx.lobby.id },
      orderBy: [{ roleLevel: "desc" }, { name: "asc" }],
      select: {
        id: true,
        userId: true,
        name: true,
        role: true,
        roleLevel: true,
        createdAt: true,
        door: true,
      },
    });
    return reply.send({ ok: true, members: doorAnswersFor(ctx, members) });
  });

  app.post(
    "/lobbies/:id/admin/members/:userId/role",
    {
      schema: {
        tags: ["lobbies"],
        params: z.object({ id: z.string().min(1), userId: z.string().min(1) }),
      },
    },
    async (req, reply) => {
      const ctx = await lobbyAdminAccess(req, reply, 4);
      if (!ctx) return;
      const myLevel = ctx.overrideRole ? 5 : (ctx.member?.roleLevel ?? 1);
      if (!hasLobbyPerm(myLevel, "manage_roles", ctx.overrideRole)) {
        return reply.code(403).send({ ok: false, error: "no_permission" });
      }
      const targetUserId = String((req as any).params?.userId || "");
      const body: any = (req as any).body || {};
      const newLevel = Math.min(Math.max(Number(body.roleLevel) || 1, 1), 5);
      if (newLevel >= myLevel && !ctx.overrideRole)
        return reply.code(403).send({ ok: false, error: "cannot_promote_to_own_level" });
      const target = await prisma.lobbyMember.findUnique({
        where: { lobbyId_userId: { lobbyId: ctx.lobby.id, userId: targetUserId } },
      });
      if (!target) return reply.code(404).send({ ok: false, error: "member_not_found" });
      if ((target.roleLevel ?? 1) >= myLevel && !ctx.overrideRole)
        return reply.code(403).send({ ok: false, error: "cannot_modify_peer_or_above" });

      const lobbyRole =
        newLevel >= 4 ? LobbyRole.OWNER : newLevel >= 3 ? LobbyRole.MOD : LobbyRole.MEMBER;
      await prisma.lobbyMember.update({
        where: { lobbyId_userId: { lobbyId: ctx.lobby.id, userId: targetUserId } },
        data: { roleLevel: newLevel, role: lobbyRole },
      });
      await logLobbyAudit({
        lobbyId: ctx.lobby.id,
        type: "member_role_change",
        actorId: ctx.user.id,
        actorName: ctx.user.name,
        targetId: targetUserId,
        note: `level ${newLevel}`,
      });
      // A demotion takes effect in rooms they are already in, not just at next join.
      evictFromLobbyRooms({
        rooms,
        send,
        lobbyId: ctx.lobby.id,
        userId: targetUserId,
        allowedLevel: newLevel,
        reason: "level_required",
      });
      // The new rank shows, and works, in the rooms they are in right now: it
      // was read only at join, so a promoted moderator had no powers and no
      // badge until they rejoined (2026-10-31).
      for (const r of rooms.values()) {
        if (r.lobbyId !== ctx.lobby.id) continue;
        const entry = r.users.get(targetUserId);
        if (!entry) continue;
        entry.lobbyRoleLevel = newLevel;
        broadcastRoom(r, {
          type: "presence:role",
          roomId: r.roomId,
          userId: targetUserId,
          role: roleOf(r, targetUserId),
          lobbyRoleLevel: newLevel,
        });
        publishState(r);
      }
      return reply.send({ ok: true, userId: targetUserId, roleLevel: newLevel });
    },
  );

  app.post(
    "/lobbies/:id/admin/members/:userId/kick",
    {
      schema: {
        tags: ["lobbies"],
        params: z.object({ id: z.string().min(1), userId: z.string().min(1) }),
      },
    },
    async (req, reply) => {
      const ctx = await lobbyAdminAccess(req, reply, 2);
      if (!ctx) return;
      const myLevel = ctx.overrideRole ? 5 : (ctx.member?.roleLevel ?? 1);
      if (!hasLobbyPerm(myLevel, "kick", ctx.overrideRole))
        return reply.code(403).send({ ok: false, error: "no_permission" });
      const targetUserId = String((req as any).params?.userId || "");
      const target = await prisma.lobbyMember.findUnique({
        where: { lobbyId_userId: { lobbyId: ctx.lobby.id, userId: targetUserId } },
      });
      if (!target) return reply.code(404).send({ ok: false, error: "member_not_found" });
      if ((target.roleLevel ?? 1) >= myLevel && !ctx.overrideRole)
        return reply.code(403).send({ ok: false, error: "cannot_kick_peer_or_above" });
      await prisma.lobbyMember.delete({
        where: { lobbyId_userId: { lobbyId: ctx.lobby.id, userId: targetUserId } },
      });
      await endLobbyTier(ctx.lobby.id, targetUserId);
      await logLobbyAudit({
        lobbyId: ctx.lobby.id,
        type: "member_kicked",
        actorId: ctx.user.id,
        actorName: ctx.user.name,
        targetId: targetUserId,
        note: target.name,
      });
      // Out of the lobby means out of its rooms NOW, including their voice calls.
      evictFromLobbyRooms({
        rooms,
        send,
        lobbyId: ctx.lobby.id,
        userId: targetUserId,
        allowedLevel: null,
        reason: "lobby_kicked",
      });
      return reply.send({ ok: true });
    },
  );

  app.post(
    "/lobbies/:id/admin/members/:userId/ban",
    {
      schema: {
        tags: ["lobbies"],
        params: z.object({ id: z.string().min(1), userId: z.string().min(1) }),
      },
    },
    async (req, reply) => {
      const ctx = await lobbyAdminAccess(req, reply, 3);
      if (!ctx) return;
      const myLevel = ctx.overrideRole ? 5 : (ctx.member?.roleLevel ?? 1);
      if (!hasLobbyPerm(myLevel, "ban", ctx.overrideRole))
        return reply.code(403).send({ ok: false, error: "no_permission" });
      const targetUserId = String((req as any).params?.userId || "");
      const body: any = (req as any).body || {};
      const reason = typeof body.reason === "string" ? body.reason.slice(0, 200) : "";
      // The same peer rule kick has. Ban had none, so a level-3 moderator could
      // ban the level-5 owner out of their own lobby (found 2026-09-26).
      if (!ctx.overrideRole) {
        if (targetUserId === ctx.user.id)
          return reply.code(403).send({ ok: false, error: "cannot_ban_self" });
        if (ctx.lobby.ownerId === targetUserId)
          return reply.code(403).send({ ok: false, error: "cannot_ban_owner" });
        const target = await prisma.lobbyMember.findUnique({
          where: { lobbyId_userId: { lobbyId: ctx.lobby.id, userId: targetUserId } },
          select: { roleLevel: true },
        });
        if (target && (target.roleLevel ?? 1) >= myLevel)
          return reply.code(403).send({ ok: false, error: "cannot_ban_peer_or_above" });
      }
      await prisma.lobbyMember.deleteMany({
        where: { lobbyId: ctx.lobby.id, userId: targetUserId },
      });
      await endLobbyTier(ctx.lobby.id, targetUserId);
      await prisma.lobbyBan.upsert({
        where: { lobbyId_userId: { lobbyId: ctx.lobby.id, userId: targetUserId } },
        update: { reason },
        create: { lobbyId: ctx.lobby.id, userId: targetUserId, reason },
      });
      await logLobbyAudit({
        lobbyId: ctx.lobby.id,
        type: "member_banned",
        actorId: ctx.user.id,
        actorName: ctx.user.name,
        targetId: targetUserId,
        note: reason || undefined,
      });
      evictFromLobbyRooms({
        rooms,
        send,
        lobbyId: ctx.lobby.id,
        userId: targetUserId,
        allowedLevel: null,
        reason: "lobby_banned",
      });
      return reply.send({ ok: true });
    },
  );

  app.delete(
    "/lobbies/:id/admin/members/:userId/ban",
    {
      schema: {
        tags: ["lobbies"],
        params: z.object({ id: z.string().min(1), userId: z.string().min(1) }),
      },
    },
    async (req, reply) => {
      const ctx = await lobbyAdminAccess(req, reply, 3);
      if (!ctx) return;
      const myLevel = ctx.overrideRole ? 5 : (ctx.member?.roleLevel ?? 1);
      if (!hasLobbyPerm(myLevel, "ban", ctx.overrideRole))
        return reply.code(403).send({ ok: false, error: "no_permission" });
      const targetUserId = String((req as any).params?.userId || "");
      await prisma.lobbyBan.deleteMany({
        where: { lobbyId: ctx.lobby.id, userId: targetUserId },
      });
      await logLobbyAudit({
        lobbyId: ctx.lobby.id,
        type: "member_unbanned",
        actorId: ctx.user.id,
        actorName: ctx.user.name,
        targetId: targetUserId,
      });
      return reply.send({ ok: true });
    },
  );

  app.post(
    "/lobbies/:id/admin/rooms/:roomId/pin",
    {
      schema: {
        tags: ["lobbies"],
        params: z.object({ id: z.string().min(1), roomId: z.string().min(1) }),
      },
    },
    async (req, reply) => {
      const ctx = await lobbyAdminAccess(req, reply, 3);
      if (!ctx) return;
      const myLevel = ctx.overrideRole ? 5 : (ctx.member?.roleLevel ?? 1);
      if (!hasLobbyPerm(myLevel, "pin_rooms", ctx.overrideRole))
        return reply.code(403).send({ ok: false, error: "no_permission" });
      const roomId = String((req as any).params?.roomId || "");
      const body: any = (req as any).body || {};
      const pinned = body.pinned !== false;

      const roomRow = await prisma.room.findUnique({ where: { id: roomId } });
      if (!roomRow || roomRow.lobbyId !== ctx.lobby.id) {
        return reply.code(404).send({ ok: false, error: "room_not_in_lobby" });
      }

      const room = rooms.get(roomId);
      if (room) room.pinned = pinned;

      try {
        await prisma.room.update({ where: { id: roomId }, data: { pinned } });
      } catch (e) {
        log.error("[lobby pin] db update failed", e);
      }

      await logLobbyAudit({
        lobbyId: ctx.lobby.id,
        type: pinned ? "room_pinned" : "room_unpinned",
        actorId: ctx.user.id,
        actorName: ctx.user.name,
        targetId: roomId,
      });
      return reply.send({ ok: true, roomId, pinned });
    },
  );

  app.post(
    "/lobbies/:id/admin/rooms/:roomId/event",
    {
      schema: {
        tags: ["lobbies"],
        params: z.object({ id: z.string().min(1), roomId: z.string().min(1) }),
      },
    },
    async (req, reply) => {
      const ctx = await lobbyAdminAccess(req, reply, 3);
      if (!ctx) return;
      const myLevel = ctx.overrideRole ? 5 : (ctx.member?.roleLevel ?? 1);
      if (!hasLobbyPerm(myLevel, "pin_rooms", ctx.overrideRole))
        return reply.code(403).send({ ok: false, error: "no_permission" });
      const roomId = String((req as any).params?.roomId || "");
      const body: any = (req as any).body || {};
      const isEvent = body.isEvent !== false;

      const roomRow = await prisma.room.findUnique({ where: { id: roomId } });
      if (!roomRow || roomRow.lobbyId !== ctx.lobby.id) {
        return reply.code(404).send({ ok: false, error: "room_not_in_lobby" });
      }

      const room = rooms.get(roomId);
      if (room) room.isEvent = isEvent;

      try {
        await prisma.room.update({ where: { id: roomId }, data: { isEvent } });
      } catch (e) {
        log.error("[lobby event] db update failed", e);
      }

      await logLobbyAudit({
        lobbyId: ctx.lobby.id,
        type: isEvent ? "room_event_on" : "room_event_off",
        actorId: ctx.user.id,
        actorName: ctx.user.name,
        targetId: roomId,
      });
      return reply.send({ ok: true, roomId, isEvent });
    },
  );

  app.delete(
    "/lobbies/:id/admin/rooms/:roomId",
    {
      schema: {
        tags: ["lobbies"],
        params: z.object({ id: z.string().min(1), roomId: z.string().min(1) }),
      },
    },
    async (req, reply) => {
      const ctx = await lobbyAdminAccess(req, reply, 3);
      if (!ctx) return;
      const myLevel = ctx.overrideRole ? 5 : (ctx.member?.roleLevel ?? 1);
      if (!hasLobbyPerm(myLevel, "manage_rooms", ctx.overrideRole))
        return reply.code(403).send({ ok: false, error: "no_permission" });
      const roomId = String((req as any).params?.roomId || "");
      const room = await prisma.room.findUnique({
        where: { id: roomId },
        select: { lobbyId: true, name: true, pinned: true },
      });
      if (!room || room.lobbyId !== ctx.lobby.id)
        return reply.code(404).send({ ok: false, error: "room_not_found_in_lobby" });
      if (room.pinned && !ctx.overrideRole)
        return reply.code(409).send({
          ok: false,
          error: "cannot_delete_pinned",
          message: "Pinned house rooms can't be deleted. Unpin first if you really need to.",
        });
      const liveRoom = rooms.get(roomId);
      if (liveRoom) {
        for (const s of liveRoom.sockets) {
          send(s, { type: "room:deleted", roomId });
          try {
            s.close(4000, "room:deleted");
          } catch (e) {
            swallow(e);
          }
        }
        rooms.delete(roomId);
      }
      await prisma.room.delete({ where: { id: roomId } });
      await logLobbyAudit({
        lobbyId: ctx.lobby.id,
        type: "room_deleted",
        actorId: ctx.user.id,
        actorName: ctx.user.name,
        targetId: roomId,
        note: room.name,
      });
      return reply.send({ ok: true });
    },
  );

  app.get("/lobbies/:id/admin/audit", async (req, reply) => {
    const ctx = await lobbyAdminAccess(req, reply, 3);
    if (!ctx) return;
    const logs = await prisma.lobbyAudit.findMany({
      where: { lobbyId: ctx.lobby.id },
      orderBy: { ts: "desc" },
      take: 200,
    });
    return reply.send({ ok: true, logs });
  });
}
