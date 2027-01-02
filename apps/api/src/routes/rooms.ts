import { bearerToken } from "../lib/sessionToken";
import { isStaffRole } from "../lib/lobbyAuth";
import { roleHere } from "../lib/floorStaff";
import { log, swallow } from "../lib/logger";
import { isPlaceId } from "./places";
import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma";
import { isValidRoomModule } from "../lib/roomModules";
import { isOfficeRoom } from "../lib/officeRooms";
import { isCampaignDm, managesRoom, mayReadRoom, roomIfEnterable } from "../lib/roomAccess";
import { z } from "zod";
import { RoomRole } from "@prisma/client";
import bcrypt from "bcryptjs";
import { onlineCounts } from "../lib/lobbyCount";
import { BoundedMap } from "../lib/boundedMap";
import { getAI, restingLine } from "../lib/ai";
import { isSafeLink } from "../lib/brandValues";
import { adoptPicture, pictureName, pictureSize } from "../lib/adoptPicture";
import { isMyOfficeRoom } from "../lib/myOffice";
import { officeListed } from "../lib/officeRoomAccess";
import { buildingsOwn } from "../lib/officeFloors";
import { canManageLobby } from "../lib/lobbyAccess";
import { AI_DAILY, takeAiBudget } from "../lib/aiBudget";
import { isLobbyBanned } from "../lib/lobbyBanCache";
import { quick, saidBy } from "../lib/shortAnswer";
import { openTo } from "../lib/whoGetsIn";

type Opts = {
  authFromHeader: (h?: string) => { id: string; name: string } | null;
  verifyToken: (token: string) => { id: string; name: string; globalRole?: string } | null;
  getGlobalRole: (userId: string) => Promise<string | null>;
  canAccessStaff: (role: string | null) => boolean;
  rooms: Map<string, any>;
  ensureRoomLoaded: (roomId: string) => Promise<any>;
  normalizeRoomId: (id: string) => string;
  buildStatePayload: (room: any) => any;
  send: (sock: any, payload: any) => void;
  shortRoomId: (n: number) => string;
  broadcastToLobby?: (lobbyId: string, event: any) => void;
};

export default async function roomsRoutes(app: FastifyInstance, opts: Opts) {
  const {
    authFromHeader,
    verifyToken,
    getGlobalRole,
    rooms,
    ensureRoomLoaded,
    normalizeRoomId,
    buildStatePayload,
    send,
    shortRoomId,
    broadcastToLobby,
  } = opts;

  app.get("/rooms", async (req) => {
    const lobbyList = await prisma.lobby.findMany({
      where: { pinned: true },
      select: {
        id: true,
        name: true,
        description: true,
        verified: true,
        pinned: true,
        moduleType: true,
      },
    });
    const online = onlineCounts(rooms);
    const lobbyOut = lobbyList.map((l) => ({
      id: l.id,
      roomId: l.id,
      name: l.name,
      description: l.description,
      verified: l.verified,
      pinned: true,
      moduleType: l.moduleType,
      onlineCount: online(l.id),
      locked: false,
    }));

    const lobbyIds = new Set(lobbyList.map((l) => l.id));
    const viewer = authFromHeader((req as any).headers?.authorization);
    const roomList = await prisma.room.findMany({
      // Unlisted lobbies' rooms stay off global lists (audit 2026-09-27), and so
      // do those of one this viewer isn't in.
      where: {
        OR: [
          { lobbyId: null },
          { lobby: { unlisted: false, deletedAt: null, ...openTo(viewer?.id) } },
        ],
      },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        name: true,
        locked: true,
        lobbyId: true,
        _count: { select: { members: true } },
      },
      take: 100,
    });
    const roomOut = officeListed(roomList, viewer)
      // Office rooms are the private meeting namespace (client consults): never listed.
      // Nor a member's own office (lib/myOffice.ts): pinned ones show on their floor.
      .filter(
        (r) =>
          !r.id.includes("%") &&
          !lobbyIds.has(r.id) &&
          !isOfficeRoom(r.id) &&
          !isMyOfficeRoom(r.id),
      )
      .map((r) => ({
        id: r.id,
        roomId: r.id,
        name: r.name || r.id,
        onlineCount: rooms.get(r.id)?.users.size ?? 0,
        locked: Boolean(r.locked),
        pinned: false,
        lobbyId: r.lobbyId ?? null,
      }));

    return { ok: true, rooms: [...lobbyOut, ...roomOut] };
  });

  const roomCreateWindow = new BoundedMap<string, number[]>(20_000);
  const ROOM_CREATE_WINDOW_MS = 60 * 60 * 1000;
  const ROOM_CREATE_MAX_PER_HR = 8;
  const ROOM_USER_ACTIVE_CAP = 25;
  const ROOM_FLOOR_ACTIVE_CAP = 200; // a floor's rooms last until they're closed
  const ROOM_STARTER_CAP = 20;
  const ROOM_LOBBY_CEILING = 500;

  app.post(
    "/rooms",
    {
      schema: {
        tags: ["rooms"],
        body: z.object({ name: z.string().min(1), lobbyId: z.string().min(1) }).passthrough(),
      },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u)
        return reply
          .code(401)
          .send({ ok: false, error: "unauthorized", message: "Sign in to create rooms." });
      const body: any = (req as any).body || {};
      const name = (typeof body.name === "string" ? body.name : "").trim().slice(0, 64);
      const lobbyId = typeof body.lobbyId === "string" ? body.lobbyId.trim() : null;

      if (!name) return reply.code(400).send({ ok: false, error: "name_required" });
      if (!lobbyId) return reply.code(400).send({ ok: false, error: "lobbyId_required" });

      const actorRole = roleHere(await getGlobalRole(u.id), u.id, lobbyId);
      const isStaff = isStaffRole(actorRole);
      const lobby = await prisma.lobby.findUnique({ where: { id: lobbyId } });
      // The rooms a new community opens with are part of making it: past eight,
      // the ones its owner had picked were refused without a word.
      const settingUp =
        !!lobby &&
        lobby.ownerId === u.id &&
        Date.now() - lobby.createdAt.getTime() < ROOM_CREATE_WINDOW_MS &&
        (await prisma.room.count({ where: { lobbyId, ownerId: u.id } })) < ROOM_STARTER_CAP;

      if (!isStaff && !settingUp) {
        const now = Date.now();
        const userWindow = (roomCreateWindow.get(u.id) || []).filter(
          (t) => now - t < ROOM_CREATE_WINDOW_MS,
        );
        if (userWindow.length >= ROOM_CREATE_MAX_PER_HR) {
          const oldest = userWindow[0];
          const waitMs = ROOM_CREATE_WINDOW_MS - (now - oldest);
          return reply.code(429).send({
            ok: false,
            error: "rate_limited",
            message: `Too many rooms. Try again in ${Math.ceil(waitMs / 60000)} min.`,
            retryAfterMs: waitMs,
          });
        }

        const activeCount = await prisma.room.count({
          where: { ownerId: u.id, pinned: false },
        });
        if (activeCount >= (buildingsOwn(lobbyId) ? ROOM_FLOOR_ACTIVE_CAP : ROOM_USER_ACTIVE_CAP)) {
          return reply.code(400).send({
            ok: false,
            error: "room_cap_reached",
            message: `You already own ${activeCount} rooms. Clean some up before creating more.`,
          });
        }

        const lobbyCount = await prisma.room.count({
          where: { lobbyId, pinned: false },
        });
        if (lobbyCount >= ROOM_LOBBY_CEILING) {
          return reply.code(400).send({
            ok: false,
            error: "lobby_full",
            message: "This lobby has hit its room cap. Try a different lobby.",
          });
        }

        userWindow.push(now);
        roomCreateWindow.set(u.id, userWindow);
      }

      if (!lobby) return reply.code(404).send({ ok: false, error: "lobby_not_found" });

      if (!isStaff && lobby.ownerId !== u.id) {
        const member = await prisma.lobbyMember.findUnique({
          where: { lobbyId_userId: { lobbyId, userId: u.id } },
          select: { roleLevel: true },
        });
        if (!member) {
          return reply.code(403).send({
            ok: false,
            error: "not_a_member",
            message: `Join the ${lobby.name} lobby to create rooms here.`,
          });
        }
      }

      const existing = await prisma.room.findFirst({
        where: { lobbyId, name: { equals: name, mode: "insensitive" } },
      });
      if (existing)
        return reply.code(409).send({
          ok: false,
          error: "room_name_taken",
          message: `A room named "${name}" already exists in this lobby.`,
        });

      // Only staff choose a room's id, and never a lobby's: a lobby's chat is
      // the Room whose id IS the lobby id, so a member who picked one took over
      // that lobby's chat (red team 2026-11-01, finding 3).
      let wanted = isStaff && typeof body.roomId === "string" ? body.roomId.trim() : "";
      if (wanted) wanted = wanted.replaceAll(/[^a-zA-Z0-9_-]/g, "").slice(0, 32);
      if (
        wanted &&
        (await prisma.lobby.findUnique({ where: { id: wanted }, select: { id: true } }))
      )
        return reply
          .code(409)
          .send({ ok: false, error: "room_id_taken", message: "That id belongs to a lobby." });
      let id = wanted || shortRoomId(6);
      let tries = 0;
      while (tries < 10) {
        const exists = await prisma.room.findUnique({ where: { id } });
        if (!exists) break;
        id = shortRoomId(6);
        tries++;
      }

      const ownerId = u?.id ?? null;
      const rawPassword = typeof body.password === "string" ? body.password.trim() : "";
      const passwordHash = rawPassword ? await bcrypt.hash(rawPassword, 10) : null;

      let isEvent = Boolean(body.isEvent);
      if (isEvent) {
        const actorRole = u ? roleHere(await getGlobalRole(u.id), u.id, lobby.id) : "USER";
        const isStaff = isStaffRole(actorRole);
        const isLobbyOwner = !!u && !!lobby.ownerId && lobby.ownerId === u.id;
        if (!isStaff && !isLobbyOwner) isEvent = false;
      }

      const rawDM =
        typeof body.defaultModule === "string" ? body.defaultModule.trim().toLowerCase() : "";
      // Members' places are text only (routes/places.ts).
      const defaultModule = isValidRoomModule(rawDM) && !isPlaceId(lobbyId) ? rawDM : null;
      const rawDisabled = Array.isArray(body.disabledModules) ? body.disabledModules : [];
      const disabledModules = Array.from(
        new Set(
          rawDisabled
            .map((m: any) =>
              String(m || "")
                .trim()
                .toLowerCase(),
            )
            .filter((m: string) => isValidRoomModule(m) && m !== defaultModule),
        ),
      );
      // Who gets in, by lobby level (0 anyone, 1 members, 2 trusted, 3 mods,
      // 4 admins): the lobby's moderators and up, and never above their own.
      let minLevel = 0;
      const wantLevel = Math.max(0, Math.min(5, Math.floor(Number(body.minLevel) || 0)));
      if (wantLevel > 0) {
        const myLevel = isStaff
          ? 5
          : lobby.ownerId === u.id
            ? 5
            : ((
                await prisma.lobbyMember.findUnique({
                  where: { lobbyId_userId: { lobbyId, userId: u.id } },
                  select: { roleLevel: true },
                })
              )?.roleLevel ?? 1);
        if (myLevel < 3)
          return reply.code(403).send({
            ok: false,
            error: "level_forbidden",
            message: "Only moderators and up can make a members-only room.",
          });
        minLevel = Math.min(wantLevel, myLevel);
      }
      await prisma.room.create({
        data: {
          id,
          name,
          locked: false,
          ownerId,
          lobbyId,
          isEvent,
          defaultModule,
          disabledModules,
          minLevel,
          passwordHash,
        } as any,
      });

      if (ownerId) {
        await prisma.roomMember.upsert({
          where: { roomId_userId: { roomId: id, userId: ownerId } },
          update: { role: RoomRole.OWNER },
          create: { roomId: id, userId: ownerId, name: u?.name ?? "", role: RoomRole.OWNER },
        });
      }

      const r = await ensureRoomLoaded(id);
      r.name = name;
      r.isEvent = isEvent;
      if (ownerId) r.ownerId = ownerId;
      if (passwordHash) r.passwordHash = passwordHash;
      (r as any).minLevel = minLevel;
      rooms.set(id, r);
      try {
        broadcastToLobby?.(lobbyId, {
          type: "room:created",
          lobbyId,
          room: { id, name, isEvent, defaultModule },
        });
      } catch (e) {
        swallow(e);
      }
      return reply.send({
        ok: true,
        id,
        roomId: id,
        room: {
          id,
          roomId: id,
          name,
          locked: false,
          lobbyId,
          hasPassword: !!passwordHash,
          isEvent,
          defaultModule,
          disabledModules,
          minLevel,
        },
      });
    },
  );

  app.get("/rooms/:roomId", async (req, reply) => {
    const roomId = String((req as any).params?.roomId || "");
    const r: any = await prisma.room.findUnique({ where: { id: roomId } });
    if (!r) return reply.code(404).send({ ok: false, error: "not_found" });
    let lobbyModuleType: string | null = null;
    if (r.lobbyId) {
      const lob: any = await prisma.lobby.findUnique({
        where: { id: r.lobbyId },
        select: { moduleType: true },
      });
      lobbyModuleType = lob?.moduleType || null;
    }
    return reply.send({
      ok: true,
      room: {
        id: r.id,
        roomId: r.id,
        name: r.name || r.id,
        description: r.description || "",
        locked: Boolean(r.locked),
        pinned: Boolean(r.pinned),
        isEvent: Boolean(r.isEvent),
        ownerId: r.ownerId || null,
        lobbyId: r.lobbyId || null,
        lobbyModuleType,
        iconUrl: r.iconUrl || null,
        bannerUrl: r.bannerUrl || null,
        accentColor: r.accentColor || null,
        defaultModule: r.defaultModule || null,
        disabledModules: Array.isArray(r.disabledModules) ? r.disabledModules : [],
      },
    });
  });

  app.patch(
    "/rooms/:roomId",
    {
      schema: { tags: ["rooms"], params: z.object({ roomId: z.string().min(1) }) },
    },
    async (req, reply) => {
      const u = verifyToken(bearerToken(req.headers.authorization));
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const roomId = String((req.params as any).roomId || "");
      const r: any = await prisma.room.findUnique({ where: { id: roomId } });
      if (!r) return reply.code(404).send({ ok: false, error: "not_found" });

      const globalRole = roleHere(await getGlobalRole(u.id), u.id, r.lobbyId, roomId).toUpperCase();
      const isStaff = ["GOD", "ADMIN", "STAFF", "SUPPORT"].includes(globalRole);
      // A room's owner who is banned from its community owns nothing there.
      const banned = await isLobbyBanned(r.lobbyId, u.id);
      const isOwner = r.ownerId && r.ownerId === u.id && !banned;
      // Whoever runs the community sets up its rooms too, as they already name,
      // lock and clear them: a firm's owner couldn't save what a room a
      // colleague made is for. Not a member's own office, nor a private room
      // they aren't let into.
      const runsIt = async () =>
        !!r.lobbyId &&
        !banned &&
        !isMyOfficeRoom(roomId) &&
        officeListed([{ id: roomId }], u).length > 0 &&
        (await canManageLobby(u.id, r.lobbyId));
      if (!isOwner && !isStaff && !(await runsIt()))
        return reply.code(403).send({
          ok: false,
          error: "not_authorized",
          message: "Only whoever opened this room, or runs the community it's in, can change it.",
        });

      const body: any = (req as any).body || {};
      const data: any = {};
      if (typeof body.description === "string") data.description = body.description.slice(0, 500);
      // A picture address is https or a path here, under 500 characters, with
      // nothing that could leave an attribute; anything else is refused, not
      // cut short (fan-out audit, 2026-11-13).
      for (const key of ["iconUrl", "bannerUrl"] as const) {
        if (body[key] === null || body[key] === "") data[key] = null;
        else if (typeof body[key] === "string") {
          const v = body[key].trim();
          if (!isSafeLink(v) || !/^(https:\/\/|\/(?![/\\]))/i.test(v))
            return reply.code(400).send({ ok: false, error: `bad_${key}` });
          data[key] = v;
        }
      }
      if (typeof body.accentColor === "string" || body.accentColor === null) {
        const v = body.accentColor ? String(body.accentColor).trim() : null;
        if (v && !/^#[0-9a-f]{6}$/i.test(v))
          return reply.code(400).send({ ok: false, error: "bad_accent" });
        data.accentColor = v;
      }
      if (Array.isArray(body.disabledModules)) {
        data.disabledModules = Array.from(
          new Set(
            body.disabledModules
              .map((m: any) =>
                String(m || "")
                  .trim()
                  .toLowerCase(),
              )
              .filter((m: string) => isValidRoomModule(m)),
          ),
        );
      }
      // A picture linked from another site is copied in and screened like an
      // upload (lib/adoptPicture.ts); the old copy is removed.
      for (const [key, slot, size] of [
        ["iconUrl", "icon", pictureSize.icon],
        ["bannerUrl", "banner", pictureSize.banner],
      ] as const) {
        if (typeof data[key] !== "string" || data[key] === r[key]) continue;
        const got = await adoptPicture(data[key], {
          kind: "banners",
          name: pictureName.room(roomId, slot),
          uploaderId: u.id,
          replacing: r[key] ?? null,
          ...size,
        });
        if (!got.ok)
          return reply.code(got.code).send({ ok: false, error: got.error, message: got.message });
        data[key] = got.url;
      }
      if (Object.keys(data).length === 0)
        return reply.code(400).send({ ok: false, error: "no_changes" });

      const updated: any = await prisma.room.update({ where: { id: roomId }, data });

      const live: any = rooms.get(normalizeRoomId(roomId));
      if (live) {
        if ("description" in data) live.description = updated.description || undefined;
        if ("iconUrl" in data) live.iconUrl = updated.iconUrl || undefined;
        if ("bannerUrl" in data) live.bannerUrl = updated.bannerUrl || undefined;
        if ("accentColor" in data) live.accentColor = updated.accentColor || undefined;
        if ("disabledModules" in data) {
          live.disabledModules = Array.isArray(updated.disabledModules)
            ? updated.disabledModules
            : [];
          if (live.activeModule && live.disabledModules.includes(live.activeModule.mode)) {
            live.activeModule = null;
            live.ytState = null;
            for (const sock of live.sockets)
              send(sock, { type: "module:state", roomId: live.roomId, activeModule: null });
          }
          for (const sock of live.sockets)
            send(sock, {
              type: "room:settings",
              roomId: live.roomId,
              disabledModules: live.disabledModules,
            });
        }
        const payload = buildStatePayload(live);
        for (const sock of live.sockets) send(sock, payload);
      }

      // Notify the lobby so the right-rail room list refetches the new
      // icon/banner/accent (room-only sockets above don't reach lobby viewers).
      if (r.lobbyId) broadcastToLobby?.(r.lobbyId, { type: "lobby:activity", roomId });

      return reply.send({
        ok: true,
        room: {
          id: updated.id,
          name: updated.name,
          description: updated.description || "",
          iconUrl: updated.iconUrl || null,
          bannerUrl: updated.bannerUrl || null,
          accentColor: updated.accentColor || null,
          disabledModules: Array.isArray(updated.disabledModules) ? updated.disabledModules : [],
        },
      });
    },
  );

  function buildNpcSystemPrompt(name: string, cfg: any): string {
    return [
      `You are ${name}, a character in a Dungeons & Dragons world.`,
      `\nPERSONALITY: ${cfg.personality || "A friendly NPC."}`,
      `APPEARANCE: ${cfg.appearance || "An ordinary person."}`,
      `WHAT YOU KNOW: ${cfg.knowledge || "Common knowledge of the local area."}`,
      `SECRETS (do NOT reveal these easily — only hint if pressed hard, and never all at once): ${cfg.secrets || "None."}`,
      `\nRULES:`,
      `- Stay in character at ALL times. You ARE ${name}.`,
      `- Be conversational and concise — 1 to 3 sentences. Longer only if asked for a story or explanation.`,
      `- Show emotion, suspicion, humor, or fear as ${name} would.`,
      `- You do NOT know you are an AI. You live in this fantasy world.`,
      `- If asked about things outside your knowledge, say you don't know.`,
      `- If players try to get your secrets, be evasive, nervous, or change the subject. Never just hand them over.`,
      `- Address the speaker as "adventurer," "traveler," or by name if they introduced themselves.`,
      `- You may use *asterisks* for actions like *leans in* or *glances around nervously*.`,
    ].join("\n");
  }

  // NPCs (audit 2026-09-26). Create took any roomId, so a stranger could plant
  // NPCs in a staff-only room or one that does not exist, and edit/delete found
  // the NPC by id alone, so anyone could rewrite or remove any NPC anywhere. The
  // tavern stays collaborative: whoever may enter a room may add NPCs to it.
  // Changing one takes its creator, the room's owner or DM, a lobby moderator,
  // or staff. The config is the model's system prompt on every reply, so its
  // size is capped too.
  const NPC_CONFIG_MAX_CHARS = 8_000;
  const npcConfigTooBig = (config: unknown) =>
    JSON.stringify(config ?? {}).length > NPC_CONFIG_MAX_CHARS;
  async function mayChangeNpc(
    npc: { createdBy: string; roomId: string },
    room: Awaited<ReturnType<typeof roomIfEnterable>>,
    userId: string,
  ): Promise<boolean> {
    if (!room) return false;
    if (npc.createdBy === userId) return true;
    if (await managesRoom(room, userId)) return true;
    return isCampaignDm(npc.roomId, userId);
  }

  app.get("/rooms/:roomId/npcs", async (req, reply) => {
    const roomId = String((req as any).params?.roomId || "");
    if (!(await mayReadRoom(roomId, authFromHeader((req as any).headers?.authorization))))
      return reply.code(403).send({ ok: false, error: "forbidden" });
    const npcs = await prisma.roomNpc.findMany({
      where: { roomId },
      orderBy: { createdAt: "asc" },
    });
    return reply.send({ ok: true, npcs });
  });

  app.post(
    "/rooms/:roomId/npcs",
    {
      schema: { tags: ["rooms"], params: z.object({ roomId: z.string().min(1) }) },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const roomId = String((req as any).params?.roomId || "");
      const body: any = (req as any).body || {};
      const name = (typeof body.name === "string" ? body.name : "").trim().slice(0, 64);
      if (!name) return reply.code(400).send({ ok: false, error: "name_required" });
      if (!(await roomIfEnterable(roomId, u)))
        return reply.code(403).send({ ok: false, error: "room_forbidden" });

      const config = body.config && typeof body.config === "object" ? body.config : {};
      if (npcConfigTooBig(config))
        return reply.code(400).send({ ok: false, error: "config_too_large" });
      const npc = await prisma.roomNpc.create({
        data: {
          roomId,
          name,
          portrait: (typeof body.portrait === "string" ? body.portrait : "🧙").slice(0, 10),
          config,
          createdBy: u.id,
        },
      });

      if (config.greeting) {
        await prisma.npcMessage.create({
          data: {
            npcId: npc.id,
            role: "assistant",
            content: String(config.greeting).slice(0, 2000),
          },
        });
      }

      try {
        const campaign = await prisma.campaign.findFirst({ where: { roomId } });
        if (campaign) {
          const existing = await prisma.npcEncounter.findFirst({
            where: { campaignId: campaign.id, name },
          });
          if (!existing) {
            await prisma.npcEncounter.create({
              data: {
                campaignId: campaign.id,
                name,
                status: "ALLIED" as any,
                notes:
                  typeof config?.persona === "string" ? String(config.persona).slice(0, 2000) : "",
              },
            });
          }
        }
      } catch (e) {
        log.error("[npc auto-encounter]", e);
      }

      return reply.send({ ok: true, npc });
    },
  );

  app.put(
    "/rooms/:roomId/npcs/:npcId",
    {
      schema: {
        tags: ["rooms"],
        params: z.object({ roomId: z.string().min(1), npcId: z.string().min(1) }),
      },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const roomId = String((req as any).params?.roomId || "");
      const npcId = String((req as any).params?.npcId || "");
      const existing = await prisma.roomNpc.findFirst({ where: { id: npcId, roomId } });
      if (!existing) return reply.code(404).send({ ok: false, error: "npc_not_found" });
      if (!(await mayChangeNpc(existing, await roomIfEnterable(roomId, u), u.id)))
        return reply.code(403).send({ ok: false, error: "forbidden" });
      const body: any = (req as any).body || {};
      const data: any = {};
      if (typeof body.name === "string") data.name = body.name.trim().slice(0, 64);
      if (typeof body.portrait === "string") data.portrait = body.portrait.slice(0, 10);
      if (body.config && typeof body.config === "object") {
        if (npcConfigTooBig(body.config))
          return reply.code(400).send({ ok: false, error: "config_too_large" });
        data.config = body.config;
      }
      const npc = await prisma.roomNpc.update({ where: { id: npcId }, data });
      return reply.send({ ok: true, npc });
    },
  );

  app.delete(
    "/rooms/:roomId/npcs/:npcId",
    {
      schema: {
        tags: ["rooms"],
        params: z.object({ roomId: z.string().min(1), npcId: z.string().min(1) }),
      },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const roomId = String((req as any).params?.roomId || "");
      const npcId = String((req as any).params?.npcId || "");
      const existing = await prisma.roomNpc.findFirst({ where: { id: npcId, roomId } });
      if (!existing) return reply.send({ ok: true }); // already gone
      if (!(await mayChangeNpc(existing, await roomIfEnterable(roomId, u), u.id)))
        return reply.code(403).send({ ok: false, error: "forbidden" });
      await prisma.roomNpc.delete({ where: { id: npcId } }).catch(swallow);
      return reply.send({ ok: true });
    },
  );

  app.get("/rooms/:roomId/npcs/:npcId/messages", async (req, reply) => {
    const roomId = String((req as any).params?.roomId || "");
    const npcId = String((req as any).params?.npcId || "");
    if (!(await mayReadRoom(roomId, authFromHeader((req as any).headers?.authorization))))
      return reply.code(403).send({ ok: false, error: "forbidden" });
    const owned = await prisma.roomNpc.findFirst({
      where: { id: npcId, roomId },
      select: { id: true },
    });
    if (!owned) return reply.code(404).send({ ok: false, error: "npc_not_found" });
    // The latest hundred, oldest first: it was the first hundred ever said.
    const messages = await prisma.npcMessage.findMany({
      where: { npcId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return reply.send({ ok: true, messages: messages.reverse() });
  });

  const npcCooldowns = new BoundedMap<string, number>(20_000);
  app.post(
    "/rooms/:roomId/npcs/:npcId/messages",
    {
      schema: {
        tags: ["rooms"],
        params: z.object({ roomId: z.string().min(1), npcId: z.string().min(1) }),
      },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });

      const cdKey = u.id;
      const now = Date.now();
      if ((npcCooldowns.get(cdKey) || 0) > now - 3000)
        return reply.code(429).send({ ok: false, error: "slow_down" });
      npcCooldowns.set(cdKey, now);

      const npcId = String((req as any).params?.npcId || "");
      const body: any = (req as any).body || {};
      const content = (typeof body.content === "string" ? body.content : "").trim().slice(0, 1000);
      if (!content) return reply.code(400).send({ ok: false, error: "content_required" });

      // Talking to an NPC costs a model call, so the room must be one the
      // caller can be in, and the NPC must belong to it.
      const roomId = String((req as any).params?.roomId || "");
      const npc = await prisma.roomNpc.findFirst({ where: { id: npcId, roomId } });
      if (!npc) return reply.code(404).send({ ok: false, error: "npc_not_found" });
      if (!(await roomIfEnterable(roomId, u)))
        return reply.code(403).send({ ok: false, error: "room_forbidden" });
      // The same switches and the same money as every other AI call (lib/ai.ts
      // getAI). This one called the model directly and kept spending through
      // both (fan-out audit, 2026-11-13).
      const ai = await getAI("weered");
      if (!ai)
        return reply.code(503).send({
          ok: false,
          error: "ai_resting",
          message: restingLine(npc.name || "This character", "weered"),
        });
      // Their day's allowance and the site's, like every other AI call.
      if (!takeAiBudget(u.id, "npc"))
        return reply
          .code(429)
          .send({ ok: false, error: "daily_npc_cap_reached", cap: AI_DAILY.npc });

      const cfg = (npc.config as any) || {};

      await prisma.npcMessage.create({
        data: { npcId, userId: u.id, userName: u.name || "", role: "user", content },
      });

      // The last thirty, oldest first. It took the first thirty, so after about
      // fifteen exchanges a character never heard what was just said to it
      // (hardening 2026-12-22). A model's turn starts with someone speaking.
      const history = (
        await prisma.npcMessage.findMany({
          where: { npcId },
          orderBy: { createdAt: "desc" },
          take: 30,
        })
      ).reverse();
      while (history[0]?.role === "assistant") history.shift();
      const claudeMessages = history.map((m: any) => ({
        role: m.role as "user" | "assistant",
        content: m.role === "user" ? `[${m.userName || "Adventurer"}]: ${m.content}` : m.content,
      }));

      try {
        const aiData: any = await ai.messages.create(
          {
            ...quick,
            max_tokens: 400,
            system: buildNpcSystemPrompt(npc.name, cfg),
            messages: claudeMessages,
          },
          { timeout: 30_000, maxRetries: 0 },
        );
        const aiText = saidBy(aiData) || "*says nothing*";

        const saved = await prisma.npcMessage.create({
          data: { npcId, role: "assistant", content: aiText },
        });
        return reply.send({ ok: true, message: saved });
      } catch (e: any) {
        log.error("NPC chat error:", e?.message || e);
        return reply.code(500).send({ ok: false, error: "ai_error" });
      }
    },
  );
}
