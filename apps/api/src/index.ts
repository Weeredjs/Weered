import { shownLookBg } from "./lib/lookBg";
import { decodeEntities, stripTags } from "./lib/htmlText";
import { log, logger, swallow } from "./lib/logger";
import { shortMessage } from "./lib/zodSafe";
import { bearerToken, makeVerifyToken } from "./lib/sessionToken";
import { isLobbyBanned } from "./lib/lobbyBanCache";
import { registerWriteBudget } from "./lib/writeBudget";
import { lobbyLevelOf } from "./lib/lobbyAccess";
// Before anything decodes an image: switches off the vulnerable HEIF/AVIF loader.
import "./lib/sharpSafety";
import dotenv from "dotenv";
dotenv.config({ override: true });
import * as Sentry from "@sentry/node";
if (process.env.SENTRY_DSN_API) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN_API,
    environment: process.env.NODE_ENV || "production",
    tracesSampleRate: 0.1,
    ignoreErrors: [
      "Bad escaped character in JSON",
      "Unexpected token",
      "Unexpected end of JSON input",
      "Unsupported Media Type",
      "Body cannot be empty",
      "FST_ERR_CTP_INVALID_MEDIA_TYPE",
      "FST_ERR_CTP_EMPTY_JSON_BODY",
      "Internal server error",
      "api_error",
      "overloaded_error",
      "ECONNRESET",
      "ETIMEDOUT",
      "ENOTFOUND",
      "fetch failed",
    ],
  });
}

process.on("unhandledRejection", (reason: any) => {
  log.error("[unhandledRejection]", reason);
  try {
    Sentry.captureException(reason);
  } catch (e) {
    swallow(e);
  }
});
process.on("uncaughtException", (err: any) => {
  log.error("[uncaughtException]", err);
  try {
    Sentry.captureException(err);
    void Sentry.close(2000).finally(() => process.exit(1));
  } catch {
    process.exit(1);
  }
});
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
  jsonSchemaTransform,
} from "fastify-type-provider-zod";
import fastifySwagger from "@fastify/swagger";
import fastifySwaggerUi from "@fastify/swagger-ui";
import mlbRoutes from "./routes/mlb";
import pgaRoutes from "./routes/pga";
import tenorRoutes from "./routes/tenor";
import twitchRoutes from "./routes/twitch";
import youtubeRoutes from "./routes/youtube";
import fortniteRoutes from "./routes/fortnite";
import scryfallRoutes from "./routes/scryfall";
import mtgRoutes from "./routes/mtg";
import pubgRoutes from "./routes/pubg";
import leagueRoutes from "./routes/league";
import division2Routes from "./routes/division2";
import gameNewsRoutes from "./routes/gameNews";
import signupSourceRoutes from "./routes/signupSource";
import assettoRoutes from "./routes/assetto";
import bungieRoutes from "./routes/bungie";
import eveRoutes from "./routes/eve";
import poeRoutes from "./routes/poe";
import chatMediaRoutes from "./routes/chatMedia";
import mcRoutes from "./routes/mc";
import windroseRoutes from "./routes/windrose";
import helldiversStratagemsRoutes from "./routes/helldivers-stratagems";
import helldiversLoadoutsRoutes from "./routes/helldivers-loadouts";
import steamRoutes from "./routes/steam";
import windroseBuildsRoutes from "./routes/windrose-builds";
import badgesRoutes from "./routes/badges";
import challengesRoutes from "./routes/challenges";
import geoRoutes from "./routes/geo";
import uploadsRoutes from "./routes/uploads";
import tournamentsRoutes from "./routes/tournaments";
import flairContestsRoutes, { startFlairContestTick } from "./routes/flair-contests";
import flairRoutes from "./routes/flair";
import {
  mintFlairItem as mintFlairItemHelper,
  grantFlairToUser as grantFlairToUserHelper,
} from "./lib/flair";
import lfgRoutes from "./routes/lfg";
import redditRoutes from "./routes/reddit";
import helldiversMoRoutes from "./routes/helldivers-mo";
import { runHelldiversWorker } from "./helldiversWorker";
import { runDivision2Worker } from "./division2Worker";
import { runVaDispatchWorker } from "./vaDispatchWorker";
import { runStartggWorker } from "./startggWorker";
import { runGameServerWorker } from "./gameServerWorker";
import gameServerRoutes from "./routes/gameServers";
import paperRoutes from "./routes/paper";
import invitesRoutes from "./routes/invites";
import discordAuthRoutes from "./routes/discordAuth";
import guestJoinRoutes from "./routes/guestJoin";
import officeFloorBuyRoutes from "./routes/officeFloorBuy";
import officeAppealRoutes from "./routes/officeAppeal";
import fathomLinkRoutes from "./routes/fathomLink";
import myOfficeRoutes from "./routes/myOffice";
import officeRoomRoutes from "./routes/officeRooms";
import arsenalRoutes from "./routes/arsenal";
import proProfileRoutes from "./routes/proProfile";
import floorCalendarRoutes from "./routes/floorCalendar";
import floorCallsRoutes from "./routes/floorCalls";
import floorPageRoutes from "./routes/floorPage";
import floorAffiliationRoutes from "./routes/floorAffiliation";
import officeMateRoutes from "./routes/officeMate";
import floorClaimRoutes from "./routes/floorClaims";
import fathomAskRoutes from "./routes/fathomAsk";
import officeSearchRoutes from "./routes/officeSearch";
import { checkFloorSubscriptions } from "./lib/officeFloorBilling";
import { settleCheckouts } from "./lib/floorCheckout";
import { runRetention } from "./lib/retention";
import officeAuthRoutes from "./routes/officeAuth";
import { guestMayEnter, isLobbyGuest } from "./lib/guestScope";
import chessRoutes from "./routes/chess";
import barRoutes from "./routes/bar";
import startggRoutes from "./routes/startgg";
import startggOauthRoutes from "./routes/startggOauth";
import { startChessWorker } from "./chessWorker";
import { startChessChallengeWorker } from "./chessChallengeWorker";
import newsRoutes from "./routes/news";
import modsRoutes from "./routes/mods";
import aiRoutes from "./routes/ai";
import socialRoutes from "./routes/social";
import storeRoutes from "./routes/store";
import notificationsRoutes from "./routes/notifications";
import crewsRoutes from "./routes/crews";
import rapSheetRoutes from "./routes/rapSheet";
import forumRoutes from "./routes/forum";
import forumModRoutes, { autoModTick } from "./routes/forum-mod";
import eventsRoutes from "./routes/events";
import dmRoutes from "./routes/dm";
import groupRoutes from "./routes/groups";
import billingRoutes from "./routes/billing";
import activityRoutes from "./routes/activity";
import staffOpsRoutes from "./routes/staffOps";
import staffTodayRoutes from "./routes/staffToday";
import { startListingSweep } from "./lib/listingHold";
import roomsRoutes from "./routes/rooms";
import lobbiesRoutes from "./routes/lobbies";
import lobbyDesignRoutes from "./routes/lobbyDesign";
import aiBuildRoutes from "./routes/aiBuild";
import placesRoutes, { canEnterPlace, isPlaceId } from "./routes/places";
import aiDescribeRoutes from "./routes/aiDescribe";
import lobbyExtrasRoutes from "./routes/lobbyExtras";
import waitlistRoutes from "./routes/waitlist";
import { greetOnJoin } from "./lib/lobbyHost";
import { runLobbyAutomations } from "./lib/lobbyAutomations";
import uiPrefsRoutes from "./routes/uiPrefs";
import embedCheckRoutes from "./routes/embedCheck";
import staffRoutes from "./routes/staff";
import tradingRoutes from "./routes/trading";
import usersSearchRoutes from "./routes/usersSearch";
import notorietyRoutes from "./routes/notoriety";
import publicMiscRoutes from "./routes/publicMisc";
import desktopRoutes from "./routes/desktop";
import voiceRoutes from "./routes/voice";
import staffContentRoutes from "./routes/staffContent";
import authRoutes from "./routes/auth";
import profileRoutes from "./routes/profile";
import pokerRoutes from "./routes/poker";
import setupTradingSocket from "./sockets/tradingWs";
import { handleCanvas, handleCanvasRelay } from "./sockets/canvas";
import { handleBlockRelay } from "./sockets/blockRelay";
import { handleLaunch, handleYoutube } from "./sockets/roomMedia";
import { handleVoice } from "./sockets/voiceWs";
import { handleQa } from "./sockets/roomQa";
import { handleRecording } from "./sockets/roomRecording";
import { handlePresence } from "./sockets/presence";
import { handleChat, handleCrewDm, handleReactionToggle } from "./sockets/messaging";
import { handleRoomClose, handleRoomMod } from "./sockets/roomMod";
import { handlePoker } from "./sockets/poker";
import { handleAuthHello, handleClose, DOOR_KEEPERS, shutOut } from "./sockets/connection";
import {
  DOOR_MESSAGE,
  floodOn,
  onFloodChange,
  passesShutDoor,
  siteDoor,
  startFloodWatch,
} from "./lib/flood";
import { startPressureWatch } from "./lib/pressure";
import { admitSocket, minorSocketErrors } from "./lib/socketGate";
import { siteOf } from "./lib/messageSite";
import { isLobbyDeleted, startLobbyPurgeSweep } from "./lib/lobbyDelete";
import lobbyDeleteRoutes from "./routes/lobbyDelete";
import campaignsRoutes from "./routes/campaigns";
import characterRoutes from "./routes/characters";
import diceRoutes from "./routes/dice";
import mapsRoutes from "./routes/maps";
import supportRoutes from "./routes/support";
import publicRoutes from "./routes/public";
import overlayRoutes from "./routes/overlay";
import handoverRoutes from "./routes/handover";
import { seedSyntheticActivity, capturePublicActivity } from "./lib/publicActivity";
import jwt from "jsonwebtoken";
import { WebSocketServer } from "ws";
import cors from "@fastify/cors";
import { randomBytes } from "crypto";
import { RoomRole } from "@prisma/client";
import {
  canAccessStaff,
  getLobbyRole,
  getGlobalRole,
  canAssignRoles,
  isGloballyBanned,
  isNameReserved,
  hydrateGlobalRole,
  isStaffRole,
} from "./lib/lobbyAuth";
import {
  getSiteConfig,
  setSiteConfig,
  getAllSiteConfig,
  SITE_CONFIG_DEFAULTS,
} from "./lib/siteConfig";
import {
  resolveMentions,
  toggleReactionOnTarget,
  fetchReactionsForTargets,
  checkChatRateLimit,
  checkUrlSpam,
} from "./lib/chatHelpers";
import {
  setRoomStateDeps,
  rooms,
  articleRoomMeta,
  _lobbyActivityAt,
  announcePresence,
  sendRaw,
  normalizeRoomId,
  ensureRoomLoaded,
  loadExistingRoom,
  safeJson,
  send,
  broadcast,
  isOwner,
  isMod,
  isElevatedGlobal,
  isModOrOwner,
  roleOf,
  banExempt,
  ensureLaunch,
  broadcastLaunch,
  audit,
  buildStatePayload,
  publishStateToSocket,
  publishState,
  leaveRoom,
  settleOfficeDoor,
  SQUARE_NAME,
  type Sock,
  type AuthedUser,
  type RoomState,
} from "./lib/roomState";
import { roleHere } from "./lib/floorStaff";
import {
  dmDeliver,
  isUserOnline,
  seedWelcomeDM,
  sendPush,
  createNotification,
  VAPID_PUBLIC,
  setNotificationsWss,
  getOperatorUserId,
} from "./lib/notifications";
import {
  subscribeBinanceSymbol,
  isTradableSymbol,
  symbolSubscribers,
  livePrices,
  binanceSubs,
  DEFAULT_SYMBOLS,
} from "./lib/binanceFeed";
import { getAI, isAIAvailable } from "./lib/ai";
import { buildOperatorSystemPrompt } from "./lib/operatorPrompt";
import { runFeedWorker, recencyScore } from "./lib/feedWorker";
import {
  setPokerTableDeps,
  pokerTables,
  getOrCreatePokerTable,
  activeSeatCount,
  activePlayersInHand,
  buildPokerStateForUser,
  broadcastToPokerTable,
  broadcastPokerState,
  advancePokerGame,
  startPokerHand,
  sweepStalledTurns,
  takeAllStacks,
} from "./lib/pokerTable";
import {
  setNotorietyDeps,
  awardNotoriety,
  getNotorietyRank,
  NOTORIETY_RANKS,
} from "./lib/notoriety";
import {
  setPresenceWss,
  startPresencePolling,
  STEAM_API_KEY,
  TWITCH_CLIENT_ID,
  OPENXBL_API_KEY,
  resolveXboxGamertag,
  pollSteamPresenceBatch,
  pollTwitchPresenceBatch,
  pollXboxPresenceOne,
} from "./lib/presence";

import { SEED_LOBBIES, SEED_ROOMS } from "./seedData";
import { syncManifest } from "./manifest";
import { startChallengeWorker, setBungieApiKey } from "./challengeWorker";
import { startTournamentAutoDetect } from "./tournamentAutoDetect";
import { startNexusPoller } from "./nexusPoller";

import { prisma } from "./lib/prisma";
import { canEnterGatedRoom } from "./lib/lobbyAccess";
import { isOfficeRoom } from "./lib/officeRooms";
import { isMyOfficeRoom } from "./lib/myOffice";
import { restoreOffices } from "./lib/officeRows";
import { keptWhenIdle } from "./lib/roomKinds";
import { chatFor, isPrivateOffice, isVisitor, visitorArrives } from "./lib/officeSeats";
import { guestMayCall, hostMayCall } from "./lib/guestAllow";
import { accountChecks, issuedBeforeCutoff } from "./lib/sessionCutoff";
import { hostPassStands } from "./lib/hostPass";
import { sessionHook } from "./lib/sessionHook";
import { sayRestarting } from "./lib/restartNotice";
import { allowEmptyJsonBody } from "./lib/emptyJson";
import { mayEnterStaffRoom } from "./lib/staffRooms";
import { withinBudget } from "./lib/roomGate";
import { idsAreShort } from "./lib/socketFrames";
import { awardPaper } from "./lib/economy";
import { BoundedMap } from "./lib/boundedMap";

const JWT_SECRET = (() => {
  const s = process.env.JWT_SECRET;
  if (s) return s;
  if (process.env.NODE_ENV === "development") return "weered-dev-secret";
  throw new Error("FATAL: JWT_SECRET is not set — refusing to start with a default secret.");
})();

const HTTP_PORT = Number(process.env.PORT || 4000);
const WS_PORT = Number(process.env.WS_PORT || 4001);

let wss: WebSocketServer;

async function seedLobbies() {
  for (const l of SEED_LOBBIES) {
    try {
      // Seed copy is BOOTSTRAP-ONLY for anything an admin can edit live:
      // moduleConfig (linked subreddits, twitch category, …) is only filled
      // when the row has none, so admin changes survive every restart.
      const existing = await prisma.lobby.findUnique({
        where: { id: l.id },
        select: { moduleConfig: true },
      });
      // Seeded lobbies are pinned (surfaced on home) unless they opt out. An
      // unlisted lobby must never be pinned — pinning is the one thing that puts
      // it on the home dashboard, which would defeat the point of unlisting it.
      const pinned = (l as any).unlisted ? false : ((l as any).pinned ?? true);
      const unlisted = Boolean((l as any).unlisted);
      await prisma.lobby.upsert({
        where: { id: l.id },
        update: {
          pinned,
          unlisted,
          moduleType: l.moduleType,
          ...(existing?.moduleConfig != null ? {} : { moduleConfig: l.moduleConfig as any }),
        },
        create: {
          id: l.id,
          name: l.name,
          description: l.description,
          pinned,
          unlisted,
          verified: true,
          moduleType: l.moduleType,
          moduleConfig: l.moduleConfig as any,
          keywords: l.keywords,
          accentColor: (l as any).accentColor ?? null,
          logoUrl: (l as any).logoUrl ?? null,
          bannerUrl: (l as any).bannerUrl ?? null,
          websiteUrl: (l as any).websiteUrl ?? null,
        },
      });
    } catch (e) {
      log.warn("seedLobbies:", l.id, e);
    }
  }
  log.log("[weered] lobbies seeded");

  for (const r of SEED_ROOMS) {
    try {
      await prisma.room.upsert({
        where: { id: r.id },
        update: {
          // Only re-assert placement + pinned. Name/description/defaultModule
          // are seeded on CREATE; live edits + room flair survive restarts.
          lobbyId: r.lobbyId,
          pinned: true,
        },
        create: {
          id: r.id,
          name: r.name,
          description: r.description,
          lobbyId: r.lobbyId,
          locked: false,
          pinned: true,
          ...(r.defaultModule !== undefined ? { defaultModule: r.defaultModule } : {}),
          ...((r as any).voiceMode ? { voiceMode: (r as any).voiceMode } : {}),
        },
      });
    } catch (e) {
      log.warn("seedRooms:", r.id, e);
    }
  }
  log.log(`[weered] seeded/updated ${SEED_ROOMS.length} default room(s)`);
}

async function globalAudit(
  actorId: string,
  actorName: string,
  action: string,
  targetId?: string,
  targetName?: string,
  meta?: any,
) {
  try {
    await prisma.globalAudit.create({
      data: {
        actorId,
        actorName,
        action,
        targetId: targetId ?? null,
        targetName: targetName ?? null,
        meta: meta ?? null,
      },
    });
  } catch (e) {
    swallow(e);
  }
}
function removePending(room: RoomState, userId: string) {
  const set = room.pending.get(userId);
  if (set) {
    for (const s of set) {
      try {
        s.pendingRoomId = undefined;
      } catch (e) {
        swallow(e);
      }
    }
  }
  room.pending.delete(userId);
}

function removeKnock(room: RoomState, userId: string) {
  room.knocks = room.knocks.filter((k) => k.userId !== userId);
}

// A session token, never a socket ticket: lib/sessionToken.ts says why. The
// socket's own sign-in passes forSocket (see handleAuthHello below).
const verifyAnyToken = makeVerifyToken(JWT_SECRET);
const verifyToken = (token?: string): AuthedUser | null => verifyAnyToken(token);

function authFromHeader(authHeader?: string): AuthedUser | null {
  if (!authHeader) return null;
  return verifyToken(bearerToken(authHeader));
}

/**
 * For the socket's auth:hello: is this account deleted, or was the token issued
 * before its sign-out-everywhere cut-off (a password reset)? A DB error answers
 * no, as the HTTP hook's does: a blip must not sign everyone out.
 */
async function sessionEnded(userId: string, iat: number): Promise<boolean> {
  const acct = await prisma.user
    .findUnique({ where: { id: userId }, select: { deletedAt: true, tokensValidAfter: true } })
    .catch(() => undefined);
  if (acct === undefined) return false;
  return acct === null || !!acct.deletedAt || issuedBeforeCutoff(iat, acct.tokensValidAfter);
}

async function resolveUserId(raw: string): Promise<string> {
  if (raw.length > 20 && !raw.includes(" ")) return raw;
  const found = await prisma.user.findFirst({
    where: { OR: [{ usernameKey: raw.toLowerCase() }, { name: raw }] },
    select: { id: true },
  });
  return found?.id ?? raw;
}

const ROOM_ALPH = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
function shortRoomId(len = 6): string {
  const b = randomBytes(len);
  let out = "";
  for (let i = 0; i < len; i++) out += ROOM_ALPH[b[i] % ROOM_ALPH.length];
  return out;
}

function findSocketsByUser(room: RoomState, userId: string): Sock[] {
  const out: Sock[] = [];
  for (const s of room.sockets) {
    if (s.user?.id === userId) out.push(s);
  }
  return out;
}

async function persistMember(room: RoomState, user: AuthedUser) {
  if (room.roomId === "lobby") return;
  // The room's own ranks only. roleOf counts a lobby rank too, and saving that
  // left someone a moderator of the room after they lost the rank.
  const dbRole = isOwner(room, user.id)
    ? RoomRole.OWNER
    : isMod(room, user.id)
      ? RoomRole.MOD
      : RoomRole.MEMBER;
  await prisma.roomMember.upsert({
    where: { roomId_userId: { roomId: room.roomId, userId: user.id } },
    update: { name: user.name, role: dbRole },
    create: { roomId: room.roomId, userId: user.id, name: user.name, role: dbRole },
  });
}

async function persistRoomBasics(room: RoomState) {
  if (room.roomId === "lobby") return;
  await prisma.room.update({
    where: { id: room.roomId },
    data: { name: room.name || "", locked: Boolean(room.locked), ownerId: room.ownerId || null },
  });
}

// Office staff: the professional identity allowed into the mtg-* meeting
// namespace and onto the office host surface from a normal Weered session (no
// magic link). Deliberately NARROW — GOD or an explicit env allowlist, never
// the broad staff check (SUPPORT/STAFF must not reach the ECEB book).
const OFFICE_HOST_USER_IDS = new Set(
  String(process.env.OFFICE_HOST_USER_IDS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
);
async function isOfficeStaff(userId?: string): Promise<boolean> {
  if (!userId) return false;
  if (OFFICE_HOST_USER_IDS.has(userId)) return true;
  try {
    return (await getGlobalRole(userId)) === "GOD";
  } catch {
    return false;
  }
}

// Joining an unused id is how a room (or a lobby's chat container) first comes
// to exist, so it stays open, but not at socket speed: every new Room row lands
// at the top of everyone's rooms:list. Per user, per rolling hour.
const NEW_ROOMS_PER_HOUR = 30;
const newRoomsByUser = new Map<string, number[]>();
function mayCreateRoom(userId: string): boolean {
  const now = Date.now();
  const recent = (newRoomsByUser.get(userId) || []).filter((t) => now - t < 3_600_000);
  const ok = recent.length < NEW_ROOMS_PER_HOUR;
  if (ok) recent.push(now);
  if (newRoomsByUser.size > 20_000) newRoomsByUser.clear();
  newRoomsByUser.set(userId, recent);
  return ok;
}

/** False only when this join would create a new room and the user is over the
 *  hourly limit. Called by every path that joins by id, before the room loads. */
async function roomCreationAllowed(ws: Sock, roomId: string): Promise<boolean> {
  if (rooms.has(roomId)) return true;
  const row = await prisma.room
    .findUnique({ where: { id: roomId }, select: { id: true } })
    .catch(() => ({ id: roomId })); // a lookup error must not block a join
  return !!row || mayCreateRoom(String(ws.user?.id || ""));
}

async function doJoin(ws: Sock, roomId: string) {
  roomId = normalizeRoomId(roomId);
  if (!roomId) return false;
  if (!(await roomCreationAllowed(ws, roomId))) {
    send(ws, { type: "room:denied", roomId, reason: "rate_limited" });
    return false;
  }
  // Staff chat (@ops, @admin-<lobby>): staff only, before the room is even
  // loaded, so nobody else can read its history or create it (lib/staffRooms.ts).
  if (!(await mayEnterStaffRoom((ws.user as any)?.id, roomId))) {
    send(ws, { type: "room:denied", roomId, reason: "staff_only" });
    return false;
  }
  // A deleted lobby's rooms let nobody in (lib/lobbyDelete.ts).
  if (isLobbyDeleted(roomId) || isLobbyDeleted(roomId.replace(/^@admin-/, ""))) {
    send(ws, { type: "room:denied", roomId, reason: "lobby_deleted" });
    return false;
  }
  const room = await ensureRoomLoaded(roomId);
  if (isLobbyDeleted(room.lobbyId)) {
    send(ws, { type: "room:denied", roomId, reason: "lobby_deleted" });
    return false;
  }
  if (roomId === "lobby" && !room.name) room.name = SQUARE_NAME;

  {
    const _u = ws.user as any;
    if (_u?.guest || _u?.host) {
      const inScope = await guestMayEnter(_u, roomId, room.lobbyId ?? null);
      if (!inScope) {
        send(ws, { type: "room:denied", roomId, reason: "out_of_scope" });
        return false;
      }
    } else if (isOfficeRoom(roomId)) {
      // Meeting namespace: closed to the public. Office staff (GOD or the env
      // allowlist) walk in from a normal Weered session — the wormhole between
      // the platform and the professional office. Everyone else bounces.
      if (!(await isOfficeStaff(_u?.id))) {
        send(ws, { type: "room:denied", roomId, reason: "private_meeting" });
        return false;
      }
    }
  }

  // Lobby-level gate (Room.minLevel): the private crew room and the staff room.
  // Placed BEFORE the first-joiner-becomes-owner block below, or a refused
  // visitor would still take ownership of an ownerless gated room on the way out.
  // Every entry path runs through here: presence:join and the knock admit alike.
  {
    const minLevel = Number((room as any).minLevel) || 0;
    if (minLevel > 0 && !(await canEnterGatedRoom(ws.user as any, room.lobbyId, minLevel))) {
      send(ws, { type: "room:denied", roomId, reason: "level_required", minLevel });
      return false;
    }
  }

  // A lobby ban holds at the door of every room in that lobby, and its own chat
  // container. LobbyBan used to be checked nowhere in the socket layer, so a banned
  // member simply walked back in (found 2026-09-26). Global staff are exempt, as
  // they are from the level gate. A failed lookup lets the join through: refusing
  // everyone whenever the database hiccups would be worse than a missed ban.
  {
    const u = ws.user as any;
    const banLobbyId = room.lobbyId || room.roomId;
    if (u?.id && !u.guest && !isStaffRole(roleHere(u.globalRole, u.id, banLobbyId, room.roomId))) {
      const ban = await prisma.lobbyBan
        .findUnique({
          where: { lobbyId_userId: { lobbyId: banLobbyId, userId: u.id } },
          select: { id: true },
        })
        .catch(() => null);
      if (ban) {
        send(ws, { type: "room:denied", roomId, reason: "lobby_banned" });
        return false;
      }
    }
  }

  // A member's place (routes/places.ts): its owner's gate holds at its chat and
  // at every room in it. Every entry path runs through here.
  {
    const placeLobby = String(room.lobbyId || (roomId.startsWith("lobby:") ? roomId.slice(6) : ""));
    if (isPlaceId(placeLobby) && !(await canEnterPlace(ws.user as any, placeLobby))) {
      send(ws, { type: "room:denied", roomId, reason: "place_gated" });
      return false;
    }
  }

  // Banned first: the ownership claim below used to run BEFORE this check, so a
  // room-banned user could become the owner of an ownerless room on the way out.
  // Staff and the owner walk through a ban set below them, and it's lifted
  // (lib/roomState.ts banExempt, red team 2026-11-01 finding 7).
  if (ws.user && room.banned.has(ws.user.id)) {
    if (await banExempt(room, ws.user.id)) {
      room.banned.delete(ws.user.id);
      void prisma.roomBan
        .deleteMany({ where: { roomId: room.roomId, userId: ws.user.id } })
        .catch(swallow);
    } else {
      send(ws, { type: "room:banned", roomId, roomName: room.name || "" });
      return false;
    }
  }

  // Kicked: out until the kick runs out (sockets/roomMod.ts KICK_MS). A refresh
  // used to walk them straight back in (James 2026-10-31). Staff are exempt.
  {
    const until = ws.user ? room.kickedUntil?.get(ws.user.id) : undefined;
    if (
      until &&
      until > Date.now() &&
      !isElevatedGlobal(
        roleHere(
          String((ws.user as any)?.globalRole || ""),
          ws.user?.id,
          room.lobbyId,
          room.roomId,
        ),
      )
    ) {
      send(ws, {
        type: "room:denied",
        roomId,
        reason: "kicked",
        minutes: Math.max(1, Math.ceil((until - Date.now()) / 60_000)),
      });
      return false;
    }
    if (until && until <= Date.now()) room.kickedUntil?.delete(ws.user!.id);
  }

  // First joiner claims ONLY an ad-hoc room: never a pinned/seeded platform room,
  // never a room inside a lobby (that lobby's admins govern it), never a lobby's
  // own chat container, never the Home Lobby. It used to claim any ownerless room,
  // so ordinary users held owner powers (lock, rename, kick/ban anyone, close =
  // disconnect everyone) over official rooms: seven were already taken in
  // production when this was found (2026-09-26).
  if (
    !room.ownerId &&
    ws.user &&
    !(ws.user as any).guest &&
    room.roomId !== "lobby" &&
    !room.pinned &&
    !room.lobbyId &&
    !isMyOfficeRoom(room.roomId) && // its owner is on file (lib/officeRows.ts)
    !(await prisma.lobby
      .findUnique({ where: { id: room.roomId }, select: { id: true } })
      .catch(() => ({ id: room.roomId })))
  ) {
    room.ownerId = ws.user.id;
    await prisma.room.update({ where: { id: room.roomId }, data: { ownerId: room.ownerId } });
  }

  // Lobby rank drives the role title + icon shown beside this member's name.
  // One indexed lookup (LobbyMember is unique on lobbyId+userId), best-effort:
  // a slow or failing DB must never stop someone entering a room, it just
  // means no icon this session. Refreshed on their next join, so a promotion
  // shows up without a restart. It's looked up before the socket counts as in
  // the room: with this wait between the two, another join from the same page
  // (a reconnect sends several) published the room without this member, and a
  // message sent on that state was dropped as not in the room (2026-11-03).
  let lobbyRoleLevel: number | undefined;
  if (
    ws.user &&
    ws.roomId !== roomId &&
    room.lobbyId &&
    !(ws.user as any).guest &&
    !room.users.has(ws.user.id)
  ) {
    try {
      // The lobby's owner counts as its owner with or without a member row.
      const level = await lobbyLevelOf(ws.user.id, room.lobbyId);
      if (level > 0) lobbyRoleLevel = level;
    } catch (e) {
      swallow(e);
    }
    // Gone while we looked: don't seat a closed socket.
    if ((ws as any).readyState > 1) return false;
  }

  if (ws.roomId === roomId) {
    publishStateToSocket(ws, room);
    return true;
  }
  if (ws.roomId) leaveRoom(ws);

  ws.roomId = roomId;
  ws.pendingRoomId = undefined;
  room.sockets.add(ws);
  room.lastActiveAt = Date.now();
  if (ws.user) room.pending.delete(ws.user.id);

  if (ws.user && !room.users.has(ws.user.id)) {
    const userEntry = {
      id: ws.user.id,
      name: ws.user.name,
      lobbyRoleLevel,
      isGuest: Boolean((ws.user as any).guest),
      usernameKey: (ws.user as any).usernameKey ?? undefined,
      globalRole: ws.user.globalRole || "USER",
      tier: ws.user.tier || "INNOCENT",
      avatarColor: ws.user.avatarColor ?? undefined,
      avatar: ws.user.avatar ?? undefined,
      steamId: (ws.user as any).steamId ?? undefined,
      twitchLogin: (ws.user as any).twitchLogin ?? undefined,
      xboxGamertag: (ws.user as any).xboxGamertag ?? undefined,
      isAway: Boolean((ws.user as any).isAway),
      livePresence: (ws.user as any).livePresence ?? null,
      pillBgColor: (ws.user as any).pillBgColor ?? undefined,
      pillAccentColor: (ws.user as any).pillAccentColor ?? undefined,
      statusText: (ws.user as any).statusText ?? undefined,
      statusEmoji: (ws.user as any).statusEmoji ?? undefined,
      nameEffect: (ws.user as any).nameEffect ?? undefined,
      avatarFrame: (ws.user as any).avatarFrame ?? undefined,
      // A paid member's background, with the banner it may use (lib/lookBg.ts).
      ...shownLookBg(ws.user as any),
    };
    // A new client in an office: the questions and hands up of the last one go,
    // and what was on the stage too unless the owner is in to see it.
    if (
      isPrivateOffice(roomId) &&
      isVisitor(roomId, userEntry) &&
      visitorArrives(roomId, room, ws.user.id)
    ) {
      (room as any).qa = undefined;
      room.voiceQueue?.clear();
      room.voiceSpeakers?.clear();
      if (!room.users.size) {
        room.activeModule = null;
        room.ytState = null;
      }
    }
    room.users.set(ws.user.id, userEntry);
    announcePresence(room, { type: "presence:join", roomId, user: userEntry });
    // A visitor seated in the walk-in office: the door closes behind them, so
    // nobody walks into their meeting (lib/officeDoor.ts).
    await settleOfficeDoor(room); // office rooms only, to their door's rule (lib/roomState.ts)
  }

  if (ws.user && !(ws.user as any).guest) {
    try {
      await persistMember(room, ws.user);
    } catch (e) {
      swallow(e);
    }
  }

  if (ws.user && !(ws.user as any).guest) awardNotoriety(ws.user.id, "ROOM_JOINED").catch(swallow);

  publishStateToSocket(ws, room);

  if (room.msgs.length && !(ws.user as any)?.guest) {
    // A visitor in a member's office gets this meeting's chat, never an earlier client's.
    const msgs = chatFor(roomId, String(ws.user?.id || ""), room.msgs).slice(-80);
    if (msgs.length) send(ws, { type: "chat:history", roomId, msgs });
  }

  if (room.ytState) {
    send(ws, { type: "youtube:state", roomId, ...room.ytState });
  }

  // The lobby's host (lib/lobbyHost.ts) says hello to a new member in its chat.
  if (room.lobbyId && room.roomId === room.lobbyId && ws.user && !(ws.user as any).guest) {
    void greetOnJoin(room.lobbyId, ws.user as any).catch(swallow);
  }

  return true;
}

async function main() {
  // Trust ONLY the local reverse proxy (Caddy, on loopback). `trustProxy: true`
  // trusted every hop, so req.ip became the leftmost X-Forwarded-For entry,
  // which the client writes itself. With loopback trusted, req.ip is the address
  // Caddy saw, whether Caddy appends to or replaces a forged header.
  const app = Fastify({ loggerInstance: logger, trustProxy: ["127.0.0.1", "::1"] });
  // A bodiless request labelled JSON reads as {} rather than failing (lib/emptyJson.ts).
  allowEmptyJsonBody(app);

  // CORS is normally added at the Caddy edge in production. Non-prod stacks
  // with no edge (e.g. the E2E CI job, where the browser calls the API
  // cross-origin) opt in via ENABLE_CORS — kept OFF in prod so it never
  // duplicates the edge headers.
  if (process.env.ENABLE_CORS === "1") {
    await app.register(cors, { origin: true, credentials: true });
  }
  // Cookie to Authorization, and no session on a lobby's own domain
  // (lib/sessionHook.ts).
  app.addHook("onRequest", sessionHook);

  // Guest deny-by-default: a guest token is valid ONLY on a tiny allowlist
  // (lib/guestAllow.ts); every other HTTP route returns 403. Also enforces
  // revocation -- a deleted/expired/banned guest row kills all its live tokens
  // immediately.
  app.addHook("onRequest", async (req: any, reply: any) => {
    const a = req.headers.authorization;
    if (!a) return;
    let decoded: any = null;
    try {
      decoded = jwt.verify(bearerToken(a), JWT_SECRET, {
        algorithms: ["HS256"],
      });
    } catch {
      return;
    }
    const path = String(req.url || "").split("?")[0];
    // A host pass is fenced the same way (lib/guestAllow.ts hostMayCall).
    if (decoded?.host) {
      if (!hostMayCall(path)) return reply.code(403).send({ ok: false, error: "host_forbidden" });
      if (!(await hostPassStands(decoded, isOfficeStaff)))
        return reply.code(401).send({ ok: false, error: "pass_revoked" });
      return;
    }
    if (!decoded?.guest) return;
    const lobbyGuestRead = isLobbyGuest(decoded) && req.method === "GET";
    if (!guestMayCall(String(req.method || ""), path, lobbyGuestRead)) {
      return reply.code(403).send({ ok: false, error: "guest_forbidden" });
    }
    const gu = await prisma.user
      .findUnique({
        where: { id: String(decoded.sub || "") },
        select: { isGuest: true, banned: true, guestExpiresAt: true },
      })
      .catch(() => null);
    if (
      !gu ||
      !gu.isGuest ||
      gu.banned ||
      (gu.guestExpiresAt && gu.guestExpiresAt.getTime() < Date.now())
    ) {
      return reply.code(401).send({ ok: false, error: "guest_revoked" });
    }
  });

  // Revocation for ordinary sessions (audit 2026-09-26). A JWT is checked by
  // signature alone, so a user banned or deleted after signing in kept a working
  // REST session for the token's full 7 days, while login and the WebSocket
  // handshake already refused them (proven: a banned account's old token still
  // edited its profile). The account is re-read here, cached briefly per user so
  // a busy page does not cost a query per request. A DB error fails open, as the
  // maintenance gate below does: a blip must not sign everyone out.
  // Tokens issued before the account's tokensValidAfter cut-off (a password
  // reset) are refused here too; the cut-off is cached with the account.
  const ACCOUNT_CHECK_MS = 15_000;
  const accountOk = accountChecks; // lib/sessionCutoff.ts: forgotten on every sign-out
  app.addHook("onRequest", async (req: any, reply: any) => {
    const au = authFromHeader(req.headers.authorization);
    if (!au || (au as any).guest || (au as any).host) return;
    const now = Date.now();
    let hit = accountOk.get(au.id);
    if (!hit || now - hit.at > ACCOUNT_CHECK_MS) {
      const row = await prisma.user
        .findUnique({
          where: { id: au.id },
          select: { banned: true, deletedAt: true, tokensValidAfter: true },
        })
        .catch(() => undefined);
      if (row === undefined) return;
      // Self-deleted accounts keep their row (deletedAt is set), so check it too.
      hit = {
        ok: !!row && !row.banned && !row.deletedAt,
        validAfter: row?.tokensValidAfter ?? null,
        at: now,
      };
      if (accountOk.size > 50_000) accountOk.clear();
      accountOk.set(au.id, hit);
    }
    if (hit.ok && !issuedBeforeCutoff((au as any).iat, hit.validAfter)) return;
    if (String(req.url || "").split("?")[0] === "/auth/logout") return; // let the cookie be cleared
    return reply.code(401).send({ ok: false, error: "session_revoked" });
  });

  // The door (lib/flood.ts): maintenance, or "at capacity" in a flood. When
  // shut, non-staff get 503. /health, /auth/*, /staff*, the waitlist, the
  // door's own status and Stripe's webhook always pass, so an operator can
  // sign in and open it again and nobody's payment is dropped.
  // Fail-open: any error here lets the request through so a bug can never down the site.
  app.addHook("onRequest", async (req: any, reply: any) => {
    try {
      const door = siteDoor();
      if (door === "open" || passesShutDoor(req.url)) return;
      const au = authFromHeader(req.headers.authorization);
      if (au && canAccessStaff(await getGlobalRole(au.id))) return;
      return reply.code(503).send({ error: door, message: DOOR_MESSAGE[door] });
    } catch (e) {
      swallow(e);
    }
  });
  // What the "Weered is full" page asks before letting people back in.
  app.get("/site/status", async (_req, reply) =>
    reply.header("cache-control", "no-store").send({
      ok: true,
      door: siteDoor(),
      flood: floodOn(),
      message: siteDoor() === "open" ? "" : DOOR_MESSAGE[siteDoor() as "capacity"],
    }),
  );

  // ── Zod-backed validation + OpenAPI ───────────────────────────────────────
  // The Zod compilers only run for routes that declare a `schema`, so every
  // existing schema-less route is completely unaffected. /docs is staff-gated.
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.setErrorHandler((err, req, reply) => {
    const e = err as any;
    const status = e.statusCode || 500;
    // Schema (Zod) validation failures are client errors: clean 400, no Sentry noise.
    if (status === 400 && (e.validation || e.code === "FST_ERR_VALIDATION")) {
      return reply
        .status(400)
        .send({ ok: false, error: "validation_error", message: shortMessage(e.message) });
    }
    if (status >= 500 && process.env.SENTRY_DSN_API) {
      Sentry.captureException(err, { tags: { route: req.routeOptions?.url || req.url } });
    }
    reply
      .status(status)
      .send({ ok: false, error: status >= 500 ? "internal_error" : e.message || "error" });
  });

  // Unknown routes get the same { ok:false, error, message } envelope as the rest
  // of the API (Fastify's default 404 shape was the odd one out).
  app.setNotFoundHandler((req, reply) => {
    reply
      .status(404)
      .send({ ok: false, error: "not_found", message: `Route ${req.method} ${req.url} not found` });
  });
  await app.register(fastifySwagger, {
    openapi: {
      info: {
        title: "Weered API",
        version: "1.0.0",
        description:
          "Weered platform API. Web clients authenticate with an httpOnly session cookie; mobile/desktop use a Bearer token.",
      },
      tags: [
        { name: "auth", description: "Registration, login, session" },
        { name: "paper", description: "Paper virtual-currency economy" },
        { name: "trading", description: "FakeOut paper trading" },
      ],
    },
    transform: jsonSchemaTransform,
  });
  await app.register(fastifySwaggerUi, {
    routePrefix: "/docs",
    uiHooks: {
      onRequest: async (req: any, reply: any) => {
        try {
          const u = authFromHeader(req.headers.authorization);
          if (u && canAccessStaff(await getGlobalRole(u.id))) return;
        } catch (e) {
          swallow(e);
        }
        return reply.code(403).send({ error: "forbidden" });
      },
    },
  });

  const { default: rateLimit } = await import("@fastify/rate-limit");
  await app.register(rateLimit, {
    global: true,
    max: 600,
    timeWindow: "1 minute",
    // Keyed on req.ip, which trustProxy (above) resolves to the real client. It
    // used to take the LEFTMOST X-Forwarded-For hop: client-written, so rotating
    // that header gave every login attempt a fresh bucket and the auth limits
    // (login 20/15m, register 5/h, reset 10/h) never tripped. Found 2026-09-26.
    keyGenerator: (req) => req.ip,
    errorResponseBuilder: (_req, ctx) => ({
      statusCode: 429,
      error: "rate_limited",
      message: "Too many requests. Slow down.",
      retryAfterSec: Math.ceil(ctx.ttl / 1000),
    }),
  });

  // That limit counts requests. This one counts bytes, per account and per
  // address, so no route can be sent gigabytes whether or not it checks its
  // own input (lib/writeBudget.ts).
  registerWriteBudget(app, (bearer) => verifyToken(bearer)?.id ?? null);

  app.addHook("preParsing", async (req, _reply, payload) => {
    if (req.url === "/subscribe/webhook") {
      const chunks: Buffer[] = [];
      for await (const chunk of payload as any) chunks.push(Buffer.from(chunk));
      const raw = Buffer.concat(chunks);
      (req as any).rawBody = raw;
      const { Readable } = await import("stream");
      const copy = new Readable();
      copy.push(raw);
      copy.push(null);
      return copy;
    }
    return payload;
  });

  const WINDROSE_BANNER_COUNT = 24;
  function applyWindroseReel<T extends { id?: string; bannerUrl?: string | null } | null>(
    lobby: T,
  ): T {
    if (lobby && lobby.id === "windrose") {
      const idx = Math.floor(Math.random() * WINDROSE_BANNER_COUNT) + 1;
      const num = idx.toString().padStart(2, "0");
      (lobby as any).bannerUrl = `/brand/windrose/banners/banner-${num}.webp`;
    }
    return lobby;
  }

  await app.register(publicMiscRoutes, { getSiteConfig, applyWindroseReel });
  app.get("/health", async (_req, reply) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return { ok: true, db: "ok" };
    } catch {
      return reply.code(503).send({ ok: false, db: "down" });
    }
  });

  await app.register(authRoutes, {
    authFromHeader,
    JWT_SECRET,
    isNameReserved,
    getSiteConfig,
    seedWelcomeDM,
    rooms,
    isOfficeStaff,
  });
  await app.register(discordAuthRoutes, { JWT_SECRET, getSiteConfig, seedWelcomeDM });
  await app.register(guestJoinRoutes, { JWT_SECRET });
  // A firm opening its own floor on Reply All (routes/officeFloorBuy.ts).
  await app.register(officeFloorBuyRoutes, { authFromHeader });
  // Reply All's appeal-letter tool (routes/officeAppeal.ts).
  await app.register(officeAppealRoutes, { authFromHeader });
  // Reply All <-> Fathom: the link, the desk, cases in rooms (routes/fathomLink.ts).
  await app.register(fathomLinkRoutes, { authFromHeader });
  // Reply All: a member's own office (routes/myOffice.ts).
  await app.register(myOfficeRoutes, { authFromHeader });
  // Reply All: who may come into a room made through its room setup.
  await app.register(officeRoomRoutes, { authFromHeader });
  // Reply All: a member's Arsenal, and putting a file on a room's screen.
  await app.register(arsenalRoutes, { authFromHeader });
  // Reply All: a member's professional profile and their latest posts.
  await app.register(proProfileRoutes, { authFromHeader });
  await app.register(floorCalendarRoutes, { authFromHeader });
  await app.register(floorCallsRoutes, { authFromHeader });
  await app.register(floorPageRoutes, { authFromHeader });
  await app.register(floorAffiliationRoutes, { authFromHeader });
  await app.register(officeMateRoutes, { authFromHeader });
  await app.register(floorClaimRoutes, { authFromHeader });
  await app.register(fathomAskRoutes, { authFromHeader });
  await app.register(officeSearchRoutes, { authFromHeader });
  await app.register(officeAuthRoutes, { JWT_SECRET, getSiteConfig, authFromHeader });
  await app.register(lobbyDeleteRoutes, { authFromHeader, getGlobalRole });
  // A prebuilt lobby handed to its person by a one-time link (routes/handover.ts).
  await app.register(handoverRoutes, { authFromHeader, getGlobalRole, rooms });
  startLobbyPurgeSweep();

  const WEB_URL = process.env.APP_URL || "https://weered.ca";

  await app.register(voiceRoutes, {
    authFromHeader,
    rooms,
    loadExistingRoom,
    normalizeRoomId,
    isModOrOwner,
    awardNotoriety,
    isOfficeStaff,
  });
  async function lobbyAdminAccess(
    req: any,
    reply: any,
    minLevel = 4,
  ): Promise<{
    user: any;
    lobby: any;
    member: any;
    globalRole: any;
    overrideRole: string | null;
  } | null> {
    const u = authFromHeader(req.headers?.authorization);
    if (!u) {
      reply.code(401).send({ ok: false, error: "unauthorized" });
      return null;
    }
    const lobbyId = String(req.params?.id || req.params?.lobbyId || "");
    const lobby = await prisma.lobby.findUnique({ where: { id: lobbyId } });
    if (!lobby || lobby.deletedAt) {
      reply.code(404).send({ ok: false, error: "lobby_not_found" });
      return null;
    }
    // On a Reply All floor, a Weered staff role counts only for the accounts
    // lib/floorStaff.ts names; anyone else has what the floor made them.
    const gr = roleHere(await getGlobalRole(u.id), u.id, lobbyId) as any;
    // Weered's staff run any lobby as its owner would; SUPPORT doesn't. It used
    // to, so a support account held every lobby's design, domain, roles, bans
    // and revenue share (red team 2026-11-01, finding 9).
    if (canAssignRoles(gr))
      return { user: u, lobby, member: null, globalRole: gr, overrideRole: gr };
    // Support moderates every lobby as one of its moderators would: bans,
    // kicks, clearing and locking chat. Never the owner's design, domain,
    // roles or money (James 2026-11-01: "just help and support").
    if (String(gr) === "SUPPORT" && minLevel <= 3)
      return {
        user: u,
        lobby,
        member: { roleLevel: 3, role: "MOD", userId: u.id, name: u.name } as any,
        globalRole: gr,
        overrideRole: null,
      };
    const member = await prisma.lobbyMember.findUnique({
      where: { lobbyId_userId: { lobbyId, userId: u.id } },
    });
    if (!member || (member.roleLevel ?? 1) < minLevel) {
      reply.code(403).send({ ok: false, error: "forbidden" });
      return null;
    }
    return { user: u, lobby, member, globalRole: gr, overrideRole: null };
  }

  await app.register(lobbiesRoutes, {
    authFromHeader,
    verifyToken,
    getGlobalRole,
    canAccessStaff,
    getLobbyRole,
    applyWindroseReel,
    lobbyAdminAccess,
    globalAudit,
    rooms,
    isNameReserved,
    awardNotoriety,
    send,
  } as any);

  await app.register(roomsRoutes, {
    authFromHeader,
    verifyToken,
    getGlobalRole,
    canAccessStaff,
    rooms,
    ensureRoomLoaded,
    normalizeRoomId,
    buildStatePayload,
    send,
    shortRoomId,
    broadcastToLobby,
  } as any);

  await app.register(staffRoutes, {
    authFromHeader,
    getGlobalRole,
    canAccessStaff,
    canAssignRoles,
    globalAudit,
    broadcast,
    broadcastEvent,
    rooms,
    send,
    getWss: () => wss,
    shortRoomId,
    getAllSiteConfig,
    setSiteConfig,
    SITE_CONFIG_DEFAULTS,
    getSiteConfig,
    isModOrOwner,
    audit,
    publishState,
    findSocketsByUser,
  } as any);

  await app.register(staffContentRoutes, {
    authFromHeader,
    getGlobalRole,
    canAccessStaff,
    globalAudit,
    rooms,
  });
  await app.register(profileRoutes, {
    authFromHeader,
    getNotorietyRank,
    awardNotoriety,
    globalAudit,
    publishState,
    rooms,
    getWss: () => wss,
    resolveXboxGamertag,
    pollSteamPresenceBatch,
    pollTwitchPresenceBatch,
    pollXboxPresenceOne,
    STEAM_API_KEY,
    TWITCH_CLIENT_ID,
    OPENXBL_API_KEY,
  });

  await app.register(geoRoutes, { authFromHeader });

  const onAvatarChanged = (userId: string, avatarUrl: string) => {
    // Past messages in loaded rooms carry the picture they were sent with; give
    // them the new one, as a reload from the DB already does (James 11-26: an
    // earlier message still showed the old initial beside the new picture).
    for (const room of rooms.values()) {
      for (const m of room.msgs as any[]) {
        if (m?.user?.id === userId) m.user = { ...m.user, avatar: avatarUrl };
      }
    }
    for (const sock of wss.clients) {
      const s = sock as Sock;
      if (s.user?.id === userId) {
        s.user.avatar = avatarUrl;
        if (s.roomId) {
          const room = rooms.get(s.roomId);
          if (room) {
            const entry = room.users.get(userId);
            if (entry) (entry as any).avatar = avatarUrl;
            publishState(room);
          }
        }
      }
    }
  };
  await app.register(uploadsRoutes, {
    authFromHeader,
    awardNotoriety,
    canAccessStaff,
    onAvatarChanged,
  });
  await app.register(signupSourceRoutes, { authFromHeader });

  await app.register(notorietyRoutes, { authFromHeader, getNotorietyRank, NOTORIETY_RANKS });
  await app.register(crewsRoutes, {
    authFromHeader,
    verifyToken,
    awardNotoriety,
    createNotification,
    rooms,
    fetchReactionsForTargets,
    getNotorietyRank,
  } as any);
  await app.register(rapSheetRoutes, { authFromHeader });

  await app.register(invitesRoutes, {
    authFromHeader,
    awardNotoriety,
    getGlobalRole,
    canAssignRoles,
    WEB_URL,
  } as any);
  await app.register(chessRoutes, { authFromHeader });
  await app.register(barRoutes, { authFromHeader });
  await app.register(gameServerRoutes);
  await app.register(startggRoutes, { authFromHeader, lobbyAdminAccess });
  await app.register(startggOauthRoutes, { lobbyAdminAccess, jwtSecret: JWT_SECRET });

  await app.register(dmRoutes, {
    authFromHeader,
    resolveUserId,
    fetchReactionsForTargets,
    dmDeliver,
    isUserOnline,
    sendPush,
  } as any);
  await app.register(groupRoutes, {
    authFromHeader,
    resolveUserId,
    dmDeliver,
    isUserOnline,
    sendPush,
    resolveMentions,
    createNotification,
  });

  void runFeedWorker();
  setInterval(runFeedWorker, 20 * 60 * 1000);
  // start.gg announcements. 10 min is well inside the route cache's 5 min at
  // rest / 45 s live, so the worker never costs an extra start.gg request.
  setInterval(() => void runStartggWorker(), 10 * 60 * 1000);
  setTimeout(() => void runStartggWorker(), 45_000);
  // Server aggregate: ~300 HLL servers every 10 min is ~43k samples/day, which
  // the 21-day prune keeps bounded. Offset from the other workers so they do
  // not all wake at once.
  setInterval(() => void runGameServerWorker(), 10 * 60 * 1000);
  setTimeout(() => void runGameServerWorker(), 90_000);
  setInterval(
    () => {
      void runHelldiversWorker({ getAI, broadcastToLobby, countLobbyActiveUsers });
    },
    10 * 60 * 1000,
  );
  setTimeout(() => {
    void runHelldiversWorker({ getAI, broadcastToLobby, countLobbyActiveUsers });
  }, 30_000);
  setInterval(
    () => {
      void runDivision2Worker({ getAI, broadcastToLobby, countLobbyActiveUsers });
    },
    10 * 60 * 1000,
  );
  setTimeout(() => {
    void runDivision2Worker({ getAI, broadcastToLobby, countLobbyActiveUsers });
  }, 45_000);
  // Virtual-airline Dispatch: templated landing and booking calls in the
  // airline's Dispatch room. Every minute; its first pass only primes.
  setInterval(() => void runVaDispatchWorker({ ensureRoomLoaded, broadcastToRoom }), 60_000);
  // Lobby automations: scheduled posts, alerts, feeds (lib/lobbyAutomations.ts).
  setInterval(() => void runLobbyAutomations(), 60_000);
  // A Reply All firm floor whose subscription has ended leaves the building
  // (lib/officeFloorBilling.ts): first a minute after start, then every 6 hours.
  setTimeout(() => void checkFloorSubscriptions().catch(swallow), 60_000);
  setInterval(() => void checkFloorSubscriptions().catch(swallow), 6 * 60 * 60_000);
  setInterval(() => void settleCheckouts().catch(swallow), 5 * 60_000);
  // How long Reply All keeps things (lib/retention.ts): ten minutes after
  // start, then daily. Counts only until RETENTION_LIVE=on; every run is recorded.
  setTimeout(() => void runRetention().catch(swallow), 10 * 60_000);
  setInterval(() => void runRetention().catch(swallow), 24 * 60 * 60_000);

  await app.register(forumRoutes, {
    authFromHeader,
    getGlobalRole,
    canAccessStaff,
    getLobbyRole,
    resolveMentions,
    createNotification,
  } as any);
  await app.register(forumModRoutes, {
    authFromHeader,
    getGlobalRole,
    canAccessStaff,
    getLobbyRole,
  } as any);
  setInterval(() => {
    void autoModTick();
  }, 60_000);

  const NEWS_FEEDS = [
    {
      url: "https://news.google.com/rss/search?q=site:cbc.ca+when:1d&hl=en-CA&gl=CA&ceid=CA:en",
      category: "canada",
      source: "CBC News",
      icon: "https://www.cbc.ca/favicon.ico",
    },
    {
      url: "https://feeds.bbci.co.uk/news/world/rss.xml",
      category: "world",
      source: "BBC World",
      icon: "https://www.bbc.co.uk/favicon.ico",
    },
    {
      url: "https://feeds.bbci.co.uk/news/technology/rss.xml",
      category: "tech",
      source: "BBC Tech",
      icon: "https://www.bbc.co.uk/favicon.ico",
    },
    {
      url: "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml",
      category: "science",
      source: "BBC Science",
      icon: "https://www.bbc.co.uk/favicon.ico",
    },
    {
      url: "https://feeds.bbci.co.uk/news/business/rss.xml",
      category: "business",
      source: "BBC Business",
      icon: "https://www.bbc.co.uk/favicon.ico",
    },
    {
      url: "https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml",
      category: "entertainment",
      source: "BBC Arts",
      icon: "https://www.bbc.co.uk/favicon.ico",
    },
    {
      url: "https://feeds.bbci.co.uk/sport/rss.xml",
      category: "sports",
      source: "BBC Sport",
      icon: "https://www.bbc.co.uk/favicon.ico",
    },
    {
      url: "https://feeds.bbci.co.uk/news/rss.xml",
      category: "top",
      source: "BBC News",
      icon: "https://www.bbc.co.uk/favicon.ico",
    },
    {
      url: "https://news.google.com/rss/search?q=site:ctvnews.ca+when:1d&hl=en-CA&gl=CA&ceid=CA:en",
      category: "canada",
      source: "CTV News",
      icon: "https://www.ctvnews.ca/favicon.ico",
    },
    {
      url: "https://globalnews.ca/feed/",
      category: "canada",
      source: "Global News",
      icon: "https://globalnews.ca/favicon.ico",
    },
    {
      url: "https://news.google.com/rss?hl=en-CA&gl=CA&ceid=CA:en",
      category: "top",
      source: "Google News",
      icon: "https://news.google.com/favicon.ico",
    },
    {
      url: "https://news.google.com/rss/search?q=canada+when:1d&hl=en-CA&gl=CA&ceid=CA:en",
      category: "canada",
      source: "Google News",
      icon: "https://news.google.com/favicon.ico",
    },
    {
      url: "https://www.eurogamer.net/?format=rss",
      category: "gaming",
      source: "Eurogamer",
      icon: "https://www.eurogamer.net/favicon.ico",
    },
    {
      url: "https://www.polygon.com/rss/index.xml",
      category: "gaming",
      source: "Polygon",
      icon: "https://www.polygon.com/favicon.ico",
    },
    {
      url: "https://kotaku.com/rss",
      category: "gaming",
      source: "Kotaku",
      icon: "https://kotaku.com/favicon.ico",
    },
    {
      url: "https://www.gamespot.com/feeds/news/",
      category: "gaming",
      source: "GameSpot",
      icon: "https://www.gamespot.com/favicon.ico",
    },
    {
      url: "https://news.google.com/rss/search?q=site:ign.com+when:2d&hl=en-US&gl=US&ceid=US:en",
      category: "gaming",
      source: "IGN",
      icon: "https://www.ign.com/favicon.ico",
    },
    {
      url: "https://news.google.com/rss/search?q=%22GTA+6%22+OR+%22Grand+Theft+Auto+VI%22+when:7d&hl=en-US&gl=US&ceid=US:en",
      category: "gaming",
      source: "GTA 6 News",
      icon: "https://news.google.com/favicon.ico",
    },
    {
      url: "https://www.cnbc.com/id/100003114/device/rss/rss.html",
      category: "finance",
      source: "CNBC",
      icon: "https://www.cnbc.com/favicon.ico",
    },
    {
      url: "https://www.marketwatch.com/rss/topstories",
      category: "finance",
      source: "MarketWatch",
      icon: "https://www.marketwatch.com/favicon.ico",
    },
    {
      url: "https://feeds.bloomberg.com/markets/news.rss",
      category: "finance",
      source: "Bloomberg",
      icon: "https://www.bloomberg.com/favicon.ico",
    },
  ];

  async function fetchNewsRss(
    feedUrl: string,
    category: string,
    source: string,
    sourceIcon: string,
  ): Promise<any[]> {
    try {
      const res = await fetch(feedUrl, {
        signal: AbortSignal.timeout(15_000),
        headers: { "User-Agent": "Mozilla/5.0 (compatible; Weered/1.0)" },
      });
      const xml = await res.text();
      const items: any[] = [];
      const itemRx = /<item[^>]*>([\s\S]*?)<\/item>/g;
      const titleRx = /<title>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?<\/title>/;
      const linkRx = /<link>\s*(?:<!\[CDATA\[\s*)?(https?:\/\/[^<\s\]]+)/i;
      const dateRx = /<pubDate>(.*?)<\/pubDate>/;
      const descRx = /<description>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/;
      const imgRx1 = /<media:content[^>]+url=["']([^"']+)["']/;
      const imgRx2 = /<media:thumbnail[^>]+url=["']([^"']+)["']/;
      const imgRx3 = /<enclosure[^>]+url=["']([^"']+)["'][^>]+type=["']image/;
      const imgRx4 = /<img[^>]+src=["']([^"']+)["']/;
      let m: RegExpExecArray | null;
      while ((m = itemRx.exec(xml)) !== null) {
        const block = m[1];
        // Titles carry entities too (Kotaku's &#8216;quotes&#8217;); the upsert
        // rewrites stored titles on each refresh, so old rows heal as well.
        const title = decodeEntities(stripTags(titleRx.exec(block)?.[1] || ""))
          .replaceAll(/\s+/g, " ")
          .trim();
        const link = linkRx.exec(block)?.[1]?.trim();
        const dateStr = dateRx.exec(block)?.[1];
        const rawDesc = descRx.exec(block)?.[1] || "";
        const desc = decodeEntities(stripTags(rawDesc))
          .replaceAll(/https?:\/\/\S+/g, "")
          .replaceAll(/\s+/g, " ")
          .trim()
          .slice(0, 250);
        const img =
          imgRx4.exec(rawDesc)?.[1] ||
          imgRx1.exec(block)?.[1] ||
          imgRx2.exec(block)?.[1] ||
          imgRx3.exec(block)?.[1] ||
          null;
        if (!title || !link) continue;
        const publishedAt = dateStr ? new Date(dateStr) : new Date();
        items.push({
          guid: `${category}::${link}`,
          url: link,
          title,
          description: desc,
          imageUrl: img,
          source,
          sourceIcon,
          category,
          publishedAt,
          heat: recencyScore(publishedAt),
        });
      }
      return items.slice(0, 20);
    } catch (e) {
      log.warn(`[news] RSS ${feedUrl} failed:`, e);
      return [];
    }
  }

  async function runNewsWorker() {
    log.log("[news] worker starting fetch...");
    try {
      const results = await Promise.allSettled(
        NEWS_FEEDS.map((f) => fetchNewsRss(f.url, f.category, f.source, f.icon)),
      );
      const all = results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
      const seen = new Set<string>();
      const deduped = all.filter((a) => {
        if (!a.guid || seen.has(a.guid)) return false;
        seen.add(a.guid);
        return true;
      });

      let upserted = 0;
      for (const a of deduped) {
        try {
          await prisma.newsArticle.upsert({
            where: { guid: a.guid },
            update: {
              heat: a.heat,
              title: a.title,
              description: a.description,
              imageUrl: a.imageUrl,
            },
            create: a,
          });
          upserted++;
        } catch (e) {
          swallow(e);
        }
      }

      await prisma.newsArticle.deleteMany({
        where: { publishedAt: { lt: new Date(Date.now() - 72 * 3600 * 1000) } },
      });

      log.log(`[news] worker done: ${upserted} upserted from ${deduped.length} articles`);
    } catch (e) {
      log.error("[news] worker error:", e);
    }
  }

  await app.register(newsRoutes);

  // No announcement is seeded: an empty board stays empty. The old seed put
  // "Early access build, things may break" in front of every newcomer
  // (James 2026-11-01, the newcomer path). Staff post through BroadcastTab.

  await app.register(desktopRoutes, {} as any);

  await app.register(youtubeRoutes, { authFromHeader });

  await app.register(aiRoutes, { authFromHeader, isAIAvailable, getAI, rooms });

  void runNewsWorker();
  setInterval(runNewsWorker, 15 * 60 * 1000);

  // Ephemeral guest cleanup: drop expired guest users (and their room memberships) hourly.
  setInterval(
    () => {
      void (async () => {
        try {
          const expired = await prisma.user.findMany({
            where: { isGuest: true, guestExpiresAt: { lt: new Date() } },
            select: { id: true },
          });
          if (!expired.length) return;
          const ids = expired.map((g) => g.id);
          await prisma.roomMember.deleteMany({ where: { userId: { in: ids } } });
          await prisma.notorietyEvent.deleteMany({ where: { userId: { in: ids } } });
          await prisma.user.deleteMany({ where: { id: { in: ids } } });
        } catch (e) {
          swallow(e);
        }
      })();
    },
    60 * 60 * 1000,
  );

  await seedLobbies();

  await app.register(modsRoutes, { verifyToken });

  wss = new WebSocketServer({ host: "127.0.0.1", port: WS_PORT, maxPayload: 256 * 1024 });
  setRoomStateDeps({ wss, isAIAvailable });
  setPokerTableDeps({ wss, broadcastToLobby });
  setNotorietyDeps({ wss, createNotification });
  setNotificationsWss(wss);
  // The Operator's account row carries its face for profiles and hover cards;
  // write it at boot, not only on the first Operator DM.
  void getOperatorUserId();
  setPresenceWss(wss);
  startPresencePolling();
  startListingSweep();
  // The flood switches (lib/flood.ts) and the pressure watch that can throw
  // the first one by itself (lib/pressure.ts).
  onFloodChange((now, was) => {
    if (now.door !== "open" && was.door === "open")
      for (const c of wss.clients) {
        const u = (c as any).user;
        if (!u || !DOOR_KEEPERS.includes(String(u.globalRole))) shutOut(c, send);
      }
    if (now.flood !== was.flood) {
      const raw = JSON.stringify({ type: "site:flood", on: now.flood !== "off" });
      for (const c of wss.clients) sendRaw(c as Sock, raw);
    }
  });
  startFloodWatch();
  startPressureWatch({ sockets: () => wss.clients.size });
  app.log.info(`WS listening on ws://127.0.0.1:${WS_PORT}`);

  // Guest liveness sweep (60s): WS path mirrors the HTTP revocation hook, so a
  // banned/expired/deleted guest's live socket is severed promptly, not just on HTTP.
  setInterval(() => {
    void (async () => {
      try {
        const guestSockets = [...wss.clients].filter((c: any) => c.user?.guest && c.user?.id);
        if (!guestSockets.length) return;
        const ids = [...new Set(guestSockets.map((c: any) => c.user.id as string))];
        const live = await prisma.user.findMany({
          where: {
            id: { in: ids },
            isGuest: true,
            banned: false,
            guestExpiresAt: { gt: new Date() },
          },
          select: { id: true },
        });
        const liveSet = new Set(live.map((u) => u.id));
        for (const c of guestSockets) {
          if (!liveSet.has((c as any).user.id)) {
            try {
              (c as any).close(4001, "guest_revoked");
            } catch (e) {
              swallow(e);
            }
          }
        }
      } catch (e) {
        swallow(e);
      }
    })();
  }, 60 * 1000);

  setInterval(() => {
    void (async () => {
      // Members too (fan-out audit, 2026-11-13): a socket opened before a
      // password reset, a ban or a deletion kept working until the next
      // restart, still receiving and sending as the account. HTTP checks every
      // request; the socket is now checked once a minute.
      try {
        const memberSockets = [...wss.clients].filter(
          (c: any) => c.user?.id && !c.user.guest && !c.user.host,
        );
        if (!memberSockets.length) return;
        const ids = [...new Set(memberSockets.map((c: any) => c.user.id as string))];
        const rows = await prisma.user.findMany({
          where: { id: { in: ids } },
          select: { id: true, banned: true, deletedAt: true, tokensValidAfter: true },
        });
        const byId = new Map(rows.map((r) => [r.id, r]));
        for (const c of memberSockets) {
          const row = byId.get((c as any).user.id);
          const ended =
            !row ||
            row.banned ||
            !!row.deletedAt ||
            issuedBeforeCutoff((c as any).tokenIat, row.tokensValidAfter);
          if (!ended) continue;
          try {
            (c as any).close(4001, "session_revoked");
          } catch (e) {
            swallow(e);
          }
        }
      } catch (e) {
        swallow(e);
      }
    })();
  }, 60 * 1000);

  // 30s heartbeat: ping every client, terminate any that didn't pong since the
  // previous tick. Reaps stale half-open sockets that otherwise tax all the
  // wss.clients-iterating fanout sites. Browsers/ws auto-reply to ping.
  const wsHeartbeat = setInterval(() => {
    for (const c of wss.clients) {
      const s = c as any;
      if (s.isAlive === false) {
        try {
          s.terminate();
        } catch (e) {
          swallow(e);
        }
        continue;
      }
      s.isAlive = false;
      try {
        s.ping();
      } catch (e) {
        swallow(e);
      }
    }
  }, 30000);
  wss.on("close", () => clearInterval(wsHeartbeat));

  wss.on("connection", (rawWs, req) => {
    const ws = rawWs as Sock;
    minorSocketErrors(ws);
    (ws as any).isAlive = true;
    ws.on("pong", () => {
      (ws as any).isAlive = true;
    });
    // One address can't hold the server open with thousands of sockets, and a
    // socket that never signs in is let go (flood readiness 2026-11-02).
    if (!admitSocket(ws, req)) return;
    // Which site the tab is on: its messages stay there (lib/messageSite.ts).
    (ws as any).site = siteOf(req);
    const signInBy = setTimeout(() => {
      if (!ws.user)
        try {
          ws.close(4008, "auth_timeout");
        } catch (e) {
          swallow(e);
        }
    }, 15_000);
    ws.on("close", () => clearTimeout(signInBy));

    ws.on("message", (raw) => {
      (async () => {
        // A ceiling on everything one socket sends, whatever the kind. Chat,
        // presence, lists and a few relays each had an allowance of their own;
        // every other kind (a room's module, the launch pad, the map, dice,
        // reactions, poker, moderation) had none. The busiest thing a page
        // does, a game's block frames, is eight a second; this allows twenty.
        // Counted before the frame is read, and a socket far past it is closed:
        // frames over it were still parsed, and nothing was ever cut off
        // (hardening 2026-12-20).
        if (!withinBudget(ws, "all", 200, 10_000)) {
          if (!withinBudget(ws, "over", 400, 10_000))
            try {
              ws.close(4029, "too_many_frames");
            } catch (e) {
              swallow(e);
            }
          return;
        }
        const msg = safeJson(raw);
        if (!msg || typeof msg.type !== "string") return;
        // Signing in costs three lookups, so it gets a small one of its own.
        if (msg.type === "auth:hello" && !withinBudget(ws, "hello", 6, 10_000)) return;
        // No id field longer than any id the site makes (lib/socketFrames.ts).
        if (!idsAreShort(msg)) return;

        if (msg.type === "auth:hello") {
          // A socket that is already someone may sign in again as the same
          // person (a refreshed token), never as someone else: the socket kept
          // its room, and every way of removing the first person looked for
          // their id and no longer found it. A new person gets a new socket.
          if (ws.user) {
            const next = verifyAnyToken(msg.token, true);
            if (!next || next.id !== ws.user.id) {
              try {
                ws.close(4009, "identity_change");
              } catch (e) {
                swallow(e);
              }
              return;
            }
          }
          await handleAuthHello(ws, msg, {
            // The one place a socket ticket is good (lib/sessionToken.ts).
            verifyToken: (t?: string) => verifyAnyToken(t, true),
            hydrateGlobalRole,
            isGloballyBanned,
            sessionEnded,
            hostPassOk: (d: any) => hostPassStands(d, isOfficeStaff),
            send,
            awardNotoriety,
            wss,
          });
          return;
        }

        if (!ws.user) {
          send(ws, { type: "auth:fail", reason: "Not authenticated" });
          return;
        }

        if ((ws.user as any).guest) {
          const gt = msg.type as string;
          const guestAllowed =
            gt === "presence:join" ||
            gt === "presence:idle" ||
            gt === "presence:leave" ||
            gt === "rooms:list" ||
            gt === "lobby:rooms" ||
            gt === "room:list" ||
            gt.startsWith("chat:") ||
            gt.startsWith("voice:") ||
            gt.startsWith("qa:") ||
            gt === "reaction:toggle";
          if (!guestAllowed) return;
          if (
            gt.startsWith("chat:") ||
            gt.startsWith("voice:") ||
            gt.startsWith("qa:") ||
            gt === "reaction:toggle"
          ) {
            if (!ws.roomId) return;
            if (msg.roomId && normalizeRoomId(String(msg.roomId)) !== ws.roomId) return;
          }
        }

        // What makes the server work or fans out to a whole room gets a per-socket
        // allowance (lib/roomGate.ts): joins, leaves and idles, room lists and
        // admin state were unthrottled (red team 2026-11-01, finding 14).
        {
          const t = msg.type;
          const family =
            t === "presence:join" || t === "presence:idle" || t === "presence:leave"
              ? "presence"
              : t === "rooms:list" || t === "lobby:rooms" || t === "room:list"
                ? "lists"
                : t === "room:getAdminState"
                  ? "admin"
                  : "";
          if (family && !withinBudget(ws, family, family === "presence" ? 20 : 10, 10_000)) return;
        }

        if (
          msg.type === "rooms:list" ||
          msg.type === "lobby:rooms" ||
          msg.type === "room:list" ||
          msg.type === "presence:join" ||
          msg.type === "presence:idle" ||
          msg.type === "presence:leave"
        ) {
          await handlePresence(ws, msg, {
            rooms,
            send,
            broadcast,
            normalizeRoomId,
            ensureRoomLoaded,
            isModOrOwner,
            doJoin,
            publishState,
            leaveRoom,
            isOfficeStaff,
            roomCreationAllowed,
          });
          return;
        }

        // Banned from the community: no chat, voice, Q&A, recording or closing
        // in its rooms, though they owned or moderated one. These frames went to
        // their handlers before the ban check further down (hardening 2026-12-20).
        // Weered's staff are spared it, but on a Reply All floor only the
        // accounts lib/floorStaff.ts names (2026-12-21).
        if (
          typeof msg.type === "string" &&
          (/^(chat|voice|qa|rec):/.test(msg.type) || msg.type === "room:close")
        ) {
          const bId = normalizeRoomId(String(msg.roomId || ws.roomId || ""));
          const bRoom = bId ? rooms.get(bId) || (await loadExistingRoom(bId)) : null;
          if (
            bRoom?.lobbyId &&
            !isElevatedGlobal(
              roleHere(ws.user.globalRole || "USER", ws.user.id, bRoom.lobbyId, bRoom.roomId),
            ) &&
            (await isLobbyBanned(bRoom.lobbyId, ws.user.id))
          )
            return;
        }
        if (typeof msg.type === "string" && msg.type.startsWith("chat:")) {
          await handleChat(ws, msg, {
            normalizeRoomId,
            loadExistingRoom,
            rooms,
            send,
            broadcast,
            isModOrOwner,
            checkUrlSpam,
            checkChatRateLimit,
            roleOf,
            awardNotoriety,
            resolveMentions,
            createNotification,
            getAI,
            buildOperatorSystemPrompt,
          });
          return;
        }

        if (
          msg.type === "launch:set" ||
          msg.type === "launch:clear" ||
          msg.type === "launch:slot" ||
          msg.type === "launch:ready" ||
          msg.type === "launch:fire" ||
          msg.type === "launch:abort"
        ) {
          handleLaunch(ws, msg, {
            rooms,
            ensureLaunch,
            isOwner,
            isElevatedGlobal,
            broadcastLaunch,
          });
          return;
        }

        if (handleCanvas(ws, msg, { normalizeRoomId, rooms, broadcast, isModOrOwner, send }))
          return;

        if (typeof msg.type === "string" && msg.type.startsWith("voice:")) {
          // In the office's rooms only the office runs the voice, as it runs
          // everything else there: a global staff role is not enough (hardening
          // 2026-12-11; the same gate as the moderation frames below).
          const vRoom = normalizeRoomId(String(msg.roomId || ws.roomId || ""));
          const vGate =
            !!vRoom &&
            isOfficeRoom(vRoom) &&
            !(ws.user as any).host &&
            !(await isOfficeStaff(ws.user.id));
          handleVoice(ws, msg, {
            broadcast,
            send,
            normalizeRoomId,
            rooms,
            isModOrOwner: vGate ? () => false : isModOrOwner,
          });
          return;
        }
        // The room's Q&A (sockets/roomQa.ts).
        if (typeof msg.type === "string" && msg.type.startsWith("qa:")) {
          handleQa(ws, msg, { send, normalizeRoomId, rooms, isModOrOwner });
          return;
        }
        // A host recording on their own computer: who, told to the room (sockets/roomRecording.ts).
        if (typeof msg.type === "string" && msg.type.startsWith("rec:")) {
          handleRecording(ws, msg, {
            send,
            broadcast,
            normalizeRoomId,
            rooms,
            isModOrOwner,
            audit,
          });
          return;
        }
        if (msg.type === "room:close") {
          // In the office's rooms only the office closes one, as with every other
          // moderation there: a global staff role was enough (hardening 2026-12-20).
          const cRoom = normalizeRoomId(String(msg.roomId || ws.roomId || ""));
          const cGate =
            !!cRoom &&
            isOfficeRoom(cRoom) &&
            !(ws.user as any).host &&
            !(await isOfficeStaff(ws.user.id));
          await handleRoomClose(ws, msg, {
            normalizeRoomId,
            rooms,
            isModOrOwner: cGate ? () => false : isModOrOwner,
            send,
            globalAudit,
          });
          return;
        }
        if (msg.type === "reaction:toggle") {
          // reaction:toggle runs several prisma queries; cap per-socket so one
          // connection can't amplify DB load (20 per 5s >> any human cadence).
          const rxNow = Date.now();
          const rx = ((ws as any)._rx || []).filter((t: number) => rxNow - t < 5000);
          if (rx.length >= 20) return;
          rx.push(rxNow);
          (ws as any)._rx = rx;
          await handleReactionToggle(ws, msg, {
            normalizeRoomId,
            loadExistingRoom,
            send,
            broadcast,
          });
          return;
        }

        const isCrewOrDm =
          typeof msg.type === "string" &&
          (msg.type.startsWith("crew:") || msg.type.startsWith("dm:"));
        const roomId = normalizeRoomId(String(msg.roomId || ws.roomId || ws.pendingRoomId || ""));
        if (!roomId && !isCrewOrDm) return;
        // Only a join may create a room. Every message here used to create a Room
        // row for whatever id it named, before any permission check, and new rows
        // top everyone's rooms:list (audit 2026-09-26: 25 frames, 25 ghost rooms).
        const loaded = roomId ? await loadExistingRoom(roomId) : null;
        if (roomId && !loaded) return;
        const room = loaded as RoomState; // null only for crew:/dm: frames with no room

        const actorId = ws.user.id;
        const actorName = ws.user.name;
        const actorGlobalRole = ws.user.globalRole || "USER";
        // Banned from the community: nothing in its rooms, not even a room they
        // owned or moderated (hardening 2026-12-11). A join still goes through
        // so it is turned away with its reason.
        if (
          !isCrewOrDm &&
          room?.lobbyId &&
          msg.type !== "presence:join" &&
          !isElevatedGlobal(roleHere(actorGlobalRole, actorId, room.lobbyId, room.roomId)) &&
          (await isLobbyBanned(room.lobbyId, actorId))
        )
          return;
        // In the office's rooms only the office (its host pass, or office
        // staff) moderates: a global staff role used to be enough to unlock the
        // consult room or admit a visitor (fan-out audit, 2026-11-13).
        const officeGate =
          !!roomId &&
          isOfficeRoom(roomId) &&
          !(ws.user as any).host &&
          !(await isOfficeStaff(actorId));
        const actorIsMod =
          roomId && !officeGate ? isModOrOwner(room, actorId, actorGlobalRole) : false;
        // The room's owner, its lobby's owner, or Weered's staff.
        const actorIsOwner =
          roomId && !officeGate
            ? roleOf(room, actorId) === "owner" ||
              isElevatedGlobal(roleHere(actorGlobalRole, actorId, room?.lobbyId, roomId))
            : false;

        if (isCrewOrDm) {
          await handleCrewDm(ws, msg, {
            checkUrlSpam,
            checkChatRateLimit,
            createNotification,
            dmDeliver,
            isUserOnline,
            resolveMentions,
            resolveUserId,
            send,
            sendPush,
            toggleReactionOnTarget,
            awardNotoriety,
            wss,
          });
          return;
        }

        if (
          msg.type === "room:getAdminState" ||
          msg.type === "room:rename" ||
          msg.type === "room:lock" ||
          msg.type === "room:unlock" ||
          msg.type === "room:chat:lock" ||
          msg.type === "room:chat:unlock" ||
          msg.type === "room:slow" ||
          msg.type === "room:admit" ||
          msg.type === "room:deny" ||
          msg.type === "room:release" ||
          msg.type === "room:lead" ||
          msg.type === "staff:kick" ||
          msg.type === "mod:mute" ||
          msg.type === "mod:unmute" ||
          msg.type === "mod:kick" ||
          msg.type === "mod:ban" ||
          msg.type === "mod:unban" ||
          msg.type === "mod:promote" ||
          msg.type === "mod:demote"
        ) {
          await handleRoomMod(
            ws,
            msg,
            { room, roomId, actorId, actorName, actorIsMod, actorIsOwner },
            {
              publishState,
              broadcast,
              persistRoomBasics,
              audit,
              removeKnock,
              removePending,
              doJoin,
              send,
              getGlobalRole,
              canAccessStaff,
              findSocketsByUser,
              isOwner,
              rooms,
              wss,
            },
          );
          return;
        }

        if (typeof msg.type === "string" && msg.type.startsWith("youtube:")) {
          handleYoutube(ws, msg, { room, roomId }, { send });
          return;
        }

        if (handleCanvasRelay(ws, msg, { room, roomId }, { send })) return;
        if (handleBlockRelay(ws, msg, { room, roomId }, { send })) return;

        if (
          msg.type === "poker:join" ||
          msg.type === "poker:spectate" ||
          msg.type === "poker:leave" ||
          msg.type === "poker:start" ||
          msg.type === "poker:action"
        ) {
          await handlePoker(ws, msg, {
            getOrCreatePokerTable,
            broadcastPokerState,
            startPokerHand,
            buildPokerStateForUser,
            advancePokerGame,
            activePlayersInHand,
            activeSeatCount,
            broadcastToPokerTable,
            awardPaper,
            pokerTables,
            send,
          });
          return;
        }
      })().catch((e) => {
        log.error("[ws-dispatcher] async chain threw:", e);
      });
    });

    ws.on("close", () => {
      handleClose(ws, { rooms, isUserOnline, send, leaveRoom, wss });
    });
  });

  await app.register(socialRoutes, {
    authFromHeader,
    verifyToken,
    awardNotoriety,
    createNotification,
    rooms,
  });

  await app.register(usersSearchRoutes, {} as any);

  await app.register(billingRoutes, {
    authFromHeader,
    getGlobalRole,
    canAccessStaff,
    canAssignRoles,
    globalAudit,
    lobbyAdminAccess,
  } as any);

  function broadcastEvent(title: string, startsAt: Date) {
    const timeStr = startsAt.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
    const payload = {
      type: "system:broadcast",
      message: `Event: ${title} — ${timeStr}`,
      level: "info",
      from: "Events",
      ts: Date.now(),
    };
    const sent = new Set<string>();
    for (const room of rooms.values()) {
      for (const s of room.sockets) {
        const sid = s.user?.id;
        if (!sid || sent.has(sid)) continue;
        sent.add(sid);
        send(s, payload);
      }
    }
    return sent.size;
  }

  await app.register(uiPrefsRoutes, { authFromHeader } as any);
  await app.register(embedCheckRoutes);

  await app.register(lobbyDesignRoutes, {
    authFromHeader,
    getGlobalRole,
    canAccessStaff,
    lobbyAdminAccess,
  } as any);
  await app.register(aiBuildRoutes, { authFromHeader, getAI, lobbyAdminAccess } as any);
  await app.register(placesRoutes, { authFromHeader } as any);
  await app.register(aiDescribeRoutes, { authFromHeader, getAI, lobbyAdminAccess } as any);
  await app.register(lobbyExtrasRoutes, {
    authFromHeader,
    lobbyAdminAccess,
    getGlobalRole,
    canAccessStaff,
  } as any);
  await app.register(waitlistRoutes, { authFromHeader, getGlobalRole } as any);

  await app.register(eventsRoutes, {
    authFromHeader,
    getGlobalRole,
    canAssignRoles,
    canAccessStaff,
    broadcastEvent,
    globalAudit,
    lobbyAdminAccess,
  } as any);

  await app.register(notificationsRoutes, { authFromHeader, VAPID_PUBLIC, sendPush });

  await app.register(activityRoutes, { authFromHeader });

  await app.register(staffOpsRoutes, {
    authFromHeader,
    getGlobalRole,
    canAccessStaff,
    rooms,
    globalAudit,
  } as any);
  await app.register(staffTodayRoutes, {
    authFromHeader,
    getGlobalRole,
    canAccessStaff,
    rooms,
  } as any);

  await app.register(tenorRoutes);
  await app.register(twitchRoutes, { rooms });

  await app.register(mlbRoutes);

  await app.register(pgaRoutes);

  const ytCache = new BoundedMap<string, { data: any; ts: number }>(300);

  app.get<{ Params: { channelId: string } }>("/youtube/channel/:channelId", async (req, reply) => {
    const { channelId } = req.params;
    if (!/^UC[\w-]{20,30}$/.test(channelId))
      return reply.code(400).send({ ok: false, error: "invalid_channel_id" });

    const cached = ytCache.get(channelId);
    if (cached && Date.now() - cached.ts < 5 * 60 * 1000) return reply.send(cached.data);

    try {
      const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;
      const res = await fetch(feedUrl, { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) return reply.code(502).send({ ok: false, error: "youtube_fetch_failed" });
      const xml = await res.text();

      const entries: any[] = [];
      const entryBlocks = xml.split("<entry>").slice(1);
      for (const block of entryBlocks.slice(0, 20)) {
        const tag = (name: string) => {
          const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
          return m ? m[1].trim() : "";
        };
        const attr = (tagName: string, attrName: string) => {
          const m = block.match(new RegExp(`<${tagName}[^>]*${attrName}="([^"]*)"[^>]*/?>`, "i"));
          return m ? m[1] : "";
        };
        const videoId = tag("yt:videoId");
        if (!videoId) continue;
        entries.push({
          videoId,
          title: decodeEntities(tag("title")),
          published: tag("published"),
          updated: tag("updated"),
          channelName: tag("name"),
          thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
          thumbnailHq: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          views: Number.parseInt(attr("media:statistics", "views") || "0", 10),
          starRating: Number.parseFloat(attr("media:starRating", "average") || "0"),
          description: decodeEntities(tag("media:description").slice(0, 300)),
        });
      }

      const payload = { ok: true, channelId, videos: entries };
      ytCache.set(channelId, { data: payload, ts: Date.now() });
      return reply.send(payload);
    } catch (e) {
      log.error("[youtube rss]", e);
      return reply.code(500).send({ ok: false, error: "youtube_parse_failed" });
    }
  });

  await app.register(bungieRoutes, { authFromHeader, awardNotoriety });
  await app.register(eveRoutes, { authFromHeader, awardNotoriety });
  await app.register(poeRoutes, { authFromHeader, awardNotoriety });
  await app.register(chatMediaRoutes, {
    authFromHeader,
    isStaff: isElevatedGlobal,
    createNotification,
  });
  await app.register(mcRoutes, { authFromHeader });

  if (process.env.BUNGIE_API_KEY) {
    syncManifest(process.env.BUNGIE_API_KEY)
      .then((r) => {
        log.log(`[manifest] Startup sync: ${r.ok ? "OK" : "FAILED"} — v${r.version}`, r.counts);
      })
      .catch((e) => log.error("[manifest] Startup sync error:", e));
  }

  await app.register(challengesRoutes, {
    authFromHeader,
    getGlobalRole,
    canAccessStaff,
    getLobbyRole,
  });

  await app.register(badgesRoutes, { authFromHeader });
  await app.register(tournamentsRoutes, {
    authFromHeader,
    awardNotoriety,
    awardPaper,
    createNotification,
    getGlobalRole,
    canAccessStaff,
    getLobbyRole,
    onTournamentMatchLive: (mid: string) =>
      (globalThis as any).__weeredAutoDetect?.onMatchLive(mid),
  } as any);
  await app.register(flairContestsRoutes, {
    authFromHeader,
    awardNotoriety,
    getGlobalRole,
    canAccessStaff,
    getLobbyRole,
    broadcastToLobby,
    createNotification,
  } as any);
  await app.register(flairRoutes, { authFromHeader, getGlobalRole, canAccessStaff } as any);

  await app.register(leagueRoutes);
  await app.register(division2Routes);
  await app.register(gameNewsRoutes);
  await app.register(assettoRoutes, { lobbyAdminAccess } as any);

  await app.register(fortniteRoutes, { authFromHeader, sendPush });
  await app.register(scryfallRoutes, {});
  await app.register(mtgRoutes, {});

  await app.register(pubgRoutes);

  await app.register(windroseRoutes, {
    authFromHeader,
    sendPush,
    awardPaper,
    isAIAvailable,
    getAI,
    broadcastToLobby,
  });
  await app.register((await import("./routes/helldivers")).default, { authFromHeader });
  await app.register((await import("./routes/hll")).default, { authFromHeader });
  await app.register((await import("./routes/hllv")).default, { authFromHeader });
  await app.register((await import("./routes/muster")).default, { authFromHeader });
  await app.register((await import("./routes/stations")).default, { authFromHeader });
  await app.register((await import("./routes/slippi")).default, { authFromHeader });
  // Virtual-airline crew hub (vOCN): roster, PIREPs, group-flight slots, staff desk.
  await app.register((await import("./routes/va")).default, { authFromHeader });
  await app.register((await import("./routes/lobbySearch")).default, { authFromHeader });
  await app.register((await import("./routes/search")).default, { authFromHeader });
  await app.register((await import("./routes/cowork")).default, { authFromHeader });
  await app.register(helldiversStratagemsRoutes);
  await app.register(helldiversLoadoutsRoutes, { authFromHeader });
  await app.register(steamRoutes, { authFromHeader, createNotification });
  await app.register(windroseBuildsRoutes, {
    authFromHeader,
    awardNotoriety,
    broadcastToLobby,
    canAccessStaff,
    getGlobalRole,
  } as any);

  await app.register(lfgRoutes, {
    authFromHeader,
    getGlobalRole,
    canAccessStaff,
    broadcastToLobby,
    awardNotoriety,
    createNotification,
  } as any);
  await app.register(redditRoutes);
  await app.register(helldiversMoRoutes, { authFromHeader, awardPaper, awardNotoriety });

  await app.register(paperRoutes, { authFromHeader, awardPaper });

  await app.register(pokerRoutes, {
    authFromHeader,
    pokerTables,
    buildPokerStateForUser,
    broadcastPokerState,
    awardPaper,
  });

  await app.register(storeRoutes, { authFromHeader });

  for (const sym of DEFAULT_SYMBOLS) subscribeBinanceSymbol(sym);

  function broadcastToLobby(lobbyId: string, event: any) {
    for (const sock of wss.clients) {
      const s = sock as Sock;
      if (s.roomId === `lobby:${lobbyId}` || s.roomId === lobbyId) {
        try {
          send(s, event);
        } catch (e) {
          swallow(e);
        }
      }
    }
    try {
      capturePublicActivity(event, { lobbyId });
    } catch (e) {
      swallow(e);
    }
  }

  function countLobbyActiveUsers(lobbyId: string): number {
    const uids = new Set<string>();
    for (const sock of wss.clients) {
      const s = sock as Sock;
      if (s.roomId === `lobby:${lobbyId}` || s.roomId === lobbyId) {
        const uid = (s as any).user?.id;
        if (uid) uids.add(uid);
      }
    }
    return uids.size;
  }
  function broadcastToRoom(roomId: string, event: any) {
    for (const sock of wss.clients) {
      const s = sock as Sock;
      if (s.roomId === roomId) {
        try {
          send(s, event);
        } catch (e) {
          swallow(e);
        }
      }
    }
    try {
      capturePublicActivity(event, { roomId });
    } catch (e) {
      swallow(e);
    }
  }

  function notifyUser(userId: string, event: any) {
    for (const sock of wss.clients) {
      if ((sock as any).user?.id === userId) {
        try {
          send(sock, event);
        } catch (e) {
          swallow(e);
        }
      }
    }
  }

  const _operatorLastByLobby = new BoundedMap<string, number>(5_000);
  async function operatorCommentateOnTrade(lobbyId: string, context: string) {
    if (countLobbyActiveUsers(lobbyId) === 0) return;
    const now = Date.now();
    const last = _operatorLastByLobby.get(lobbyId) || 0;
    if (now - last < 60_000) return;
    _operatorLastByLobby.set(lobbyId, now);
    try {
      const ai = await getAI();
      if (!ai) return;
      const response = await ai.messages.create({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 80,
        system: `You are "The Operator" — Weered's AI host with a GTA street-smart attitude. You're commenting LIVE on a paper trade in a FakeOut trading lobby. ONE sentence, max 16 words. Witty, never mean, occasional gallows humor. No emojis. No quotes. No hashtags. Speak like a beat reporter at the casino floor. If they made money, give them a nod with attitude. If they lost or averaged down on a loser, ribbing is fair. If the trade is huge, react to size. Never break character.`,
        messages: [{ role: "user", content: context }],
      });
      const reply = (response?.content?.[0]?.text || "").trim();
      if (!reply) return;
      broadcastToLobby(lobbyId, { type: "operator:commentary", body: reply, ts: Date.now() });
    } catch (e) {
      log.error("[operator-trade]", e);
    }
  }

  await app.register(tradingRoutes, {
    authFromHeader,
    awardPaper,
    awardNotoriety,
    livePrices,
    broadcastToLobby,
    notifyUser,
    operatorCommentateOnTrade,
  });

  await app.register(campaignsRoutes, {
    authFromHeader,
    broadcastToLobby,
  });

  await app.register(characterRoutes, {
    authFromHeader,
    getGlobalRole,
    canAccessStaff,
  });

  await app.register(diceRoutes, {
    authFromHeader,
    broadcastToLobby,
  });

  await app.register(mapsRoutes, {
    authFromHeader,
    broadcastToRoom,
  });

  await app.register(supportRoutes, {
    authFromHeader,
    getGlobalRole,
    canAccessStaff,
    globalAudit,
  } as any);

  await app.register(publicRoutes, {
    rooms,
    applyWindroseReel,
    authFromHeader,
  } as any);

  await app.register(overlayRoutes, {
    rooms,
    verifyToken,
  });

  setupTradingSocket(wss, {
    send,
    safeJson,
    subscribeBinanceSymbol,
    isTradableSymbol,
    symbolSubscribers,
    livePrices,
  });

  log.log(
    "[trading] Paper trading engine initialized with",
    DEFAULT_SYMBOLS.length,
    "default symbols",
  );

  setInterval(() => {
    try {
      sweepStalledTurns();
    } catch (e) {
      swallow(e);
    }
  }, 5_000).unref();

  process.on("SIGINT", async () => {
    // Poker chips are Paper taken at the buy-in: hand them back before going.
    for (const s of takeAllStacks()) {
      await awardPaper(
        s.userId,
        "POKER_CASHOUT",
        s.amount,
        `Poker table ${s.tableId} closed for a restart`,
        s.tableId,
      ).catch(swallow);
    }
    await sayRestarting(wss); // pages come straight back (lib/restartNotice.ts)
    for (const [, ws] of binanceSubs) {
      try {
        ws.close();
      } catch (e) {
        swallow(e);
      }
    }
    try {
      await prisma.$disconnect();
    } catch (e) {
      swallow(e);
    }
    process.exit(0);
  });
  const ROOM_TTL_MS = 60 * 60 * 1000;
  const DISSOLUTION_INTERVAL_MS = 5 * 60 * 1000;

  setInterval(() => {
    try {
      seedSyntheticActivity();
    } catch (e) {
      swallow(e);
    }
  }, 32_000);
  for (let i = 0; i < 5; i++) seedSyntheticActivity();

  /** Was this lobby room made by the lobby's staff (its owner, level 3 and up,
   *  or Weered staff)? Those rooms are the lobby's, and stay. */
  async function madeByLobbyStaff(lobbyId: string, userId: string): Promise<boolean> {
    try {
      const lobby = await prisma.lobby.findUnique({
        where: { id: lobbyId },
        select: { ownerId: true },
      });
      if (lobby?.ownerId === userId) return true;
      if (canAccessStaff(roleHere(await getGlobalRole(userId), userId, lobbyId) as any))
        return true;
      const m = await prisma.lobbyMember.findUnique({
        where: { lobbyId_userId: { lobbyId, userId } },
        select: { roleLevel: true },
      });
      return (m?.roleLevel ?? 0) >= 3;
    } catch {
      return true; // when unsure, keep it
    }
  }

  setInterval(async () => {
    const now = Date.now();
    const toDelete: string[] = [];

    for (const [roomId, room] of rooms.entries()) {
      if (room.pinned) continue;
      if (roomId.startsWith("lobby:") || roomId === "lobby" || roomId === "@ops") continue;
      if (room.users.size > 0 || room.sockets.size > 0) continue;
      if (now - room.lastActiveAt < ROOM_TTL_MS) continue;
      // A lobby's own chat (its id is the lobby's), its staff chat and the rooms
      // its staff made belong to the lobby: idle, they leave memory and keep
      // their rows and history (ensureRoomLoaded brings them back). A room a
      // member opened still dissolves an hour after it empties, as before.
      // Every lobby's chat history was being deleted after an idle hour (found
      // 2026-10-31: destiny2, division2, helldivers2, mlb and poe held no
      // messages at all).
      const kept =
        keptWhenIdle(roomId, room.lobbyId) ||
        (!!room.lobbyId && !!room.ownerId && (await madeByLobbyStaff(room.lobbyId, room.ownerId)));
      if (kept) {
        rooms.delete(roomId);
        articleRoomMeta.delete(roomId);
        _lobbyActivityAt.delete(roomId);
        continue;
      }

      toDelete.push(roomId);
    }

    for (const roomId of toDelete) {
      rooms.delete(roomId);
      articleRoomMeta.delete(roomId);
      _lobbyActivityAt.delete(roomId);
      try {
        await prisma.room.delete({ where: { id: roomId } }).catch(swallow);
        await prisma.roomMessage.deleteMany({ where: { roomId } }).catch(swallow);
        await prisma.roomMember.deleteMany({ where: { roomId } }).catch(swallow);
      } catch (e) {
        swallow(e);
      }
      log.log(`[dissolution] Room "${roomId}" dissolved after ${ROOM_TTL_MS / 60000}min empty`);
    }

    if (toDelete.length > 0) {
      log.log(`[dissolution] Cleaned up ${toDelete.length} empty room(s)`);
    }
  }, DISSOLUTION_INTERVAL_MS);

  if (process.env.BUNGIE_API_KEY) {
    setBungieApiKey(process.env.BUNGIE_API_KEY);
    startChallengeWorker(
      prisma,
      awardNotoriety,
      (userId, event) => {
        for (const sock of wss.clients) {
          if ((sock as any).user?.id === userId) send(sock, event);
        }
      },
      awardPaper,
      broadcastToLobby,
      createNotification,
    );
    startChessWorker(prisma);
    startChessChallengeWorker(prisma, awardNotoriety, awardPaper, broadcastToLobby);

    const autoDetect = startTournamentAutoDetect(prisma, {
      notify: (userId, event) => {
        for (const sock of wss.clients) {
          if ((sock as any).user?.id === userId) send(sock, event);
        }
      },
      createNotification,
    });
    (globalThis as any).__weeredAutoDetect = autoDetect;
  }

  startFlairContestTick(prisma, {
    mintFlairItem: mintFlairItemHelper,
    grantFlairToUser: grantFlairToUserHelper,
    createNotification,
    broadcastToLobby,
    intervalMs: 60_000,
  });

  startNexusPoller(prisma);

  try {
    await app.listen({ host: "127.0.0.1", port: HTTP_PORT });
    app.log.info(`HTTP listening at http://127.0.0.1:${HTTP_PORT}`);
    void restoreOffices().catch(swallow);
  } catch (err) {
    app.log.error({ err }, `FATAL: failed to bind HTTP port ${HTTP_PORT}`);
    process.exit(1);
  }
}

main().catch((err) => {
  log.error(err);
  process.exit(1);
});
