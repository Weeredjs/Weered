import { swallow } from "../lib/logger";
import { prisma } from "../lib/prisma";
import { RoomRole } from "@prisma/client";
import { closeLiveRoom, putOutEverywhere, putOutOfRoom } from "../lib/putOut";
import { forgetRoomMaps } from "../lib/roomMaps";
import { cameOnOpenLink } from "../lib/guestVisit";
import { isModOrOwner as runsRoom, leaveRoom, rankIn, rankOf, roleOf } from "../lib/roomState";
import { enforceVoice } from "./voiceWs";
import { isPrivateOffice } from "../lib/officeSeats";
import { isOfficeRoom } from "../lib/officeRooms";
import { restoreOfficeRow } from "../lib/officeRows";
import { isOfficeFloor } from "../lib/officeFloors";
import { roomForOneMore } from "../lib/socketFrames";
import { mayActOn } from "../lib/roleLadder";

/** How long a kick keeps someone out of the room. */
export const KICK_MS = 10 * 60_000;
const CLOSED = { code: 4004, reason: "room:closed" };

/** A new rank counts in the call now, not when they next join it: a co-host made
 *  one mid-session couldn't unmute in a listen-only room (hardening 2026-12-22). */
export function voiceFollowsRank(room: any, userId: string) {
  enforceVoice(room, runsRoom, userId);
}

/** Mutes are kept on the room's row, so a deploy or an idle hour doesn't lift
 *  them (lib/roomState.ts loadRoom reads them back). */
function saveMuted(room: any) {
  void prisma.room
    .update({
      where: { id: room.roomId },
      data: { mutedUserIds: Array.from(room.muted as Set<string>) } as any,
    })
    .catch(swallow);
}

// Room lifecycle + moderation WS handlers extracted from the index.ts main
// message handler. handleRoomClose (room:close) is dispatched PRE-preamble: it
// self-resolves via rooms.get (it only closes already-loaded in-memory rooms,
// never DB-loads), so it must NOT go through the ensureRoomLoaded preamble.
// handleRoomMod covers the POST-preamble permission surface
// (room:getAdminState/rename/lock/unlock/admit/deny + staff:kick + mod:*) and
// receives the preamble snapshot (room/roomId/actor*) via ctx, so the
// actorIsMod / actorIsOwner gates evaluate exactly as before. Void handlers --
// every bare return; preserved verbatim. rooms + wss injected by reference.

export async function handleRoomClose(
  ws: any,
  msg: any,
  opts: {
    normalizeRoomId: (input: string) => string;
    rooms: Map<string, any>;
    isModOrOwner: (room: any, userId?: string, globalRole?: string) => boolean;
    send: (ws: any, msg: any) => void;
    globalAudit: (
      actorId: string,
      actorName: string,
      action: string,
      targetId?: string,
      targetName?: string,
      meta?: any,
    ) => Promise<any>;
  },
): Promise<void> {
  const { normalizeRoomId, rooms, isModOrOwner, send, globalAudit } = opts;

  if (msg.type === "room:close") {
    const roomId = normalizeRoomId(String(msg.roomId || ws.roomId || ""));
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    if (!isModOrOwner(room, ws.user.id, ws.user?.globalRole)) return;
    // Closing deletes the room and its history: its owner or staff, never a
    // moderator, and never a lobby's own chat (red team 2026-11-01, finding 20).
    // A pinned room too (fan-out audit, 2026-11-13).
    if (rankIn(room, ws.user.id, ws.user?.globalRole) < 4) {
      send(ws, { type: "mod:error", roomId, reason: "Only the owner can close this room." });
      return;
    }
    if (!room.pinned) {
      const lobbyChat = await prisma.lobby
        .findUnique({ where: { id: roomId }, select: { id: true } })
        .catch(() => null);
      if (lobbyChat) {
        send(ws, { type: "mod:error", roomId, reason: "A lobby's own chat can't be closed." });
        return;
      }
    }

    if (room.pinned) {
      closeLiveRoom(roomId, { type: "room:closed", roomId, by: ws.user.name }, CLOSED);
      return;
    }

    closeLiveRoom(roomId, { type: "room:closed", roomId, by: ws.user.name }, CLOSED);
    try {
      await prisma.roomMessage.deleteMany({ where: { roomId } }).catch(swallow);
      await prisma.roomMember.deleteMany({ where: { roomId } }).catch(swallow);
      await prisma.room.delete({ where: { id: roomId } }).catch(swallow);
      await forgetRoomMaps(roomId);
    } catch (e) {
      swallow(e);
    }

    // Closing a member's own office clears it; the office itself stays theirs.
    await restoreOfficeRow(roomId).catch(swallow);

    await globalAudit(ws.user.id, ws.user.name, "room_close", roomId);
    return;
  }
}

export async function handleRoomMod(
  ws: any,
  msg: any,
  ctx: {
    room: any;
    roomId: string;
    actorId: string;
    actorName: string;
    actorIsMod: boolean;
    actorIsOwner: boolean;
  },
  opts: {
    publishState: (room: any) => void;
    broadcast: (room: any, msg: any) => void;
    persistRoomBasics: (room: any) => Promise<any>;
    audit: (room: any, item: any) => void;
    removeKnock: (room: any, userId: string) => void;
    removePending: (room: any, userId: string) => void;
    doJoin: (ws: any, roomId: string) => Promise<any>;
    send: (ws: any, msg: any) => void;
    getGlobalRole: (userId: string) => Promise<any>;
    canAccessStaff: (role: any) => boolean;
    findSocketsByUser: (room: any, userId: string) => any[];
    isOwner: (room: any, userId?: string) => boolean;
    rooms: Map<string, any>;
    wss: any;
  },
): Promise<void> {
  const { room, roomId, actorId, actorName, actorIsMod, actorIsOwner } = ctx;
  const {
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
  } = opts;

  // Someone banned from the room moderates nothing in it, and nobody lifts
  // their own ban or mute (fan-out audit, 2026-11-13).
  if (room?.banned?.has(actorId) && !isOwner(room, actorId)) return;
  if (
    (msg.type === "mod:unban" || msg.type === "mod:unmute") &&
    String(msg.userId || "") === actorId
  )
    return;

  if (msg.type === "room:getAdminState") {
    // It broadcasts the room's full state to everyone in it, so only someone in
    // the room (or running it) may ask; a stranger could otherwise make any room
    // re-broadcast at socket speed.
    if (!actorIsMod && !room.users.has(actorId)) return;
    publishState(room);
    return;
  }

  /** Whoever is at the door as this person walks in, on every page still open
   *  and still at it. False: nobody came in. */
  const letIn = async (userId: string): Promise<boolean> => {
    let came = false;
    removeKnock(room, userId);
    for (const s of [...(room.pending.get(userId) || [])]) {
      if (s.user?.id !== userId || s.pendingRoomId !== room.roomId || s.readyState > 1) continue;
      if (!(await doJoin(s, roomId))) continue;
      came = true;
      send(s, { type: "room:admitted", roomId });
    }
    removePending(room, userId);
    return came;
  };

  if (msg.type === "room:rename") {
    if (!actorIsMod) return;
    const nextName = String(msg.name || "")
      .trim()
      .slice(0, 64);
    if (!nextName) return;
    room.name = nextName;
    await persistRoomBasics(room);
    audit(room, { type: "room:rename", actorId, actorName, note: nextName });
    publishState(room);
    broadcast(room, { type: "room:renamed", roomId, name: room.name });
    return;
  }

  if (msg.type === "room:lock") {
    if (!actorIsMod) return;
    room.locked = true;
    room.lockHeld = true; // an office stays shut until they unlock it (lib/roomState.ts)
    await persistRoomBasics(room);
    audit(room, { type: "room:lock", actorId, actorName });
    publishState(room);
    broadcast(room, { type: "room:locked", roomId, locked: true });
    return;
  }

  if (msg.type === "room:unlock") {
    if (!actorIsMod) return;
    room.locked = false;
    room.lockHeld = false;
    await persistRoomBasics(room);
    audit(room, { type: "room:unlock", actorId, actorName });
    // The door's open: whoever was already at it comes in, where they went on
    // waiting at an open door. An office has one client in at a time, and its
    // host lets each of them in.
    if (!isPrivateOffice(roomId)) for (const id of [...room.pending.keys()]) await letIn(id);
    publishState(room);
    broadcast(room, { type: "room:locked", roomId, locked: false });
    return;
  }

  if (msg.type === "room:admit") {
    if (!actorIsMod) return;
    const targetId = String(msg.userId || "");
    if (!targetId) return;
    // Letting them in ends a kick: it held, and the host saw the knock go and
    // nobody come in.
    room.kickedUntil?.delete(targetId);
    const waiting = !!room.pending.get(targetId)?.size;
    if (!(await letIn(targetId)) && waiting)
      send(ws, {
        type: "mod:error",
        roomId,
        reason: room.banned.has(targetId)
          ? "They're banned from this room. Lift the ban to let them in."
          : "They couldn't come in: their role or their link doesn't open this room.",
      });
    audit(room, { type: "room:admit", actorId, actorName, targetId });
    publishState(room);
    return;
  }

  if (msg.type === "room:deny") {
    if (!actorIsMod) return;
    const targetId = String(msg.userId || "");
    if (!targetId) return;
    removeKnock(room, targetId);
    const set = room.pending.get(targetId);
    if (set && set.size) {
      for (const s of set) {
        send(s, { type: "room:denied", roomId });
        try {
          s.pendingRoomId = undefined;
        } catch (e) {
          swallow(e);
        }
      }
    }
    removePending(room, targetId);
    audit(room, { type: "room:deny", actorId, actorName, targetId });
    publishState(room);
    return;
  }

  // The office host steps a seated visitor back out to the waiting room.
  // Visitors only, and only in an office: they can knock again, so nothing
  // holds them out. They hear room:denied with a reason, which the guest page
  // reads as "back to the waiting room"; leaveRoom takes them off the call and
  // settles the door.
  if (msg.type === "room:release") {
    if (!actorIsMod || !isOfficeRoom(roomId) || roomId.endsWith("-foyer")) return;
    const targetId = String(msg.userId || "");
    if (!targetId || targetId === actorId) return;
    const seated: any = room.users.get(targetId);
    if (!seated?.isGuest) return;
    for (const s of findSocketsByUser(room, targetId)) {
      send(s, { type: "room:denied", roomId, reason: "released" });
      leaveRoom(s);
    }
    audit(room, { type: "room:release", actorId, actorName, targetId });
    publishState(room);
    return;
  }

  // The office host takes everyone in the room to a floor of the building. Host
  // only, from an office (not its foyer), to an office floor; it lands on the
  // floor's Boardroom when it has one. Everyone in the room hears where to go;
  // each visitor's page walks in as a guest of that floor under the name they
  // came with (web lib/officeFloors.ts).
  if (msg.type === "room:lead") {
    if (!actorIsMod || !isOfficeRoom(roomId) || roomId.endsWith("-foyer")) return;
    const lobby = String(msg.lobby || "").slice(0, 64);
    if (!lobby || !isOfficeFloor(lobby)) return;
    const [lb, floorRooms] = await Promise.all([
      prisma.lobby
        .findFirst({ where: { id: lobby, deletedAt: null }, select: { name: true } })
        .catch(() => null),
      prisma.room
        .findMany({ where: { lobbyId: lobby }, select: { id: true, name: true } })
        .catch(() => [] as { id: string; name: string | null }[]),
    ]);
    if (!lb) return;
    const want = String(msg.room || "");
    const target =
      floorRooms.find((r) => r.id === want) ||
      floorRooms.find((r) => /boardroom/i.test(String(r.name || ""))) ||
      null;
    broadcast(room, {
      type: "room:lead",
      roomId,
      lobby,
      room: target?.id || "",
      roomName: target?.name || "",
      lobbyName: lb.name || lobby,
      by: actorName,
    });
    audit(room, { type: "room:lead", actorId, actorName, lobby });
    return;
  }

  if (msg.type === "staff:kick") {
    const kickActorId = ws.user?.id || "";
    const kickActorName = ws.user?.name || "staff";
    if (!kickActorId) return;
    const kickRole = await getGlobalRole(kickActorId);
    if (!canAccessStaff(kickRole)) return;
    const targetId = String(msg.userId || "");
    if (!targetId || targetId === kickActorId) return;
    // The same rank rule as the HTTP kick (lib/roleLadder.ts): support may
    // not throw staff, or the owner, off every connection (fan-out audit,
    // 2026-11-13).
    if (!mayActOn(kickRole, await getGlobalRole(targetId))) return;
    // Kept out a while, like a room kick (a refresh walked them back in).
    putOutEverywhere(targetId, {
      clients: wss.clients,
      notice: { type: "staff:kicked" },
      close: { code: 4001, reason: "staff:kick" },
      keepOutMs: KICK_MS,
      after: (r) => {
        audit(r, { type: "staff:kick", actorId: kickActorId, actorName: kickActorName, targetId });
        publishState(r);
      },
    });
    return;
  }

  // Moderators act only on people below them: a mod can't kick another mod,
  // the owner, or Weered's staff (only the owner was protected before).
  // At least what the dispatcher found them to be (a room mod, an owner).
  const actorRank = Math.max(
    rankIn(room, actorId, ws.user?.globalRole),
    actorIsOwner ? 4 : actorIsMod ? 2 : 1,
  );
  // An absent target is ranked from the database (lib/roomState.ts rankOf).
  const outranks = async (targetId: string) => {
    const targetRank = Math.max(await rankOf(room, targetId), isOwner(room, targetId) ? 4 : 1);
    if (targetRank < actorRank) return true;
    send(ws, { type: "mod:error", roomId, reason: "They're at or above your rank here." });
    return false;
  };
  const where = { roomId, roomName: room.name || "", lobbyId: room.lobbyId || null, by: actorName };

  if (msg.type === "room:slow") {
    if (!actorIsMod) return;
    const allowed = [0, 5, 10, 30, 60, 120];
    const sec = Number(msg.seconds);
    room.slowSec = allowed.includes(sec) ? sec : 0;
    void prisma.room
      .update({ where: { id: roomId }, data: { slowSec: room.slowSec } as any })
      .catch(swallow);
    audit(room, { type: "room:slow", actorId, actorName, note: `${room.slowSec}s` });
    publishState(room);
    return;
  }

  if (msg.type === "room:chat:lock" || msg.type === "room:chat:unlock") {
    if (!actorIsMod) return;
    room.chatLocked = msg.type === "room:chat:lock";
    void prisma.room
      .update({ where: { id: roomId }, data: { chatLocked: room.chatLocked } as any })
      .catch(swallow);
    audit(room, { type: msg.type, actorId, actorName });
    broadcast(room, { type: room.chatLocked ? "room:chat:disable" : "room:chat:enable", roomId });
    publishState(room);
    return;
  }

  if (msg.type === "mod:mute") {
    if (!actorIsMod) return;
    const targetId = String(msg.userId || "");
    if (!targetId || targetId === actorId || !(await outranks(targetId))) return;
    if (!roomForOneMore(room.muted, targetId)) return;
    room.muted.add(targetId);
    saveMuted(room);
    for (const s of findSocketsByUser(room, targetId)) send(s, { type: "mod:muted", ...where });
    audit(room, { type: "mod:mute", actorId, actorName, targetId });
    publishState(room);
    return;
  }

  if (msg.type === "mod:unmute") {
    if (!actorIsMod) return;
    const targetId = String(msg.userId || "");
    if (!targetId) return;
    room.muted.delete(targetId);
    saveMuted(room);
    for (const s of findSocketsByUser(room, targetId)) send(s, { type: "mod:unmuted", ...where });
    audit(room, { type: "mod:unmute", actorId, actorName, targetId });
    publishState(room);
    return;
  }

  if (msg.type === "mod:kick") {
    if (!actorIsMod) return;
    const targetId = String(msg.userId || "");
    if (!targetId || targetId === actorId || !(await outranks(targetId))) return;
    // A kick holds for a while: a refresh used to walk them straight back in
    // without ever knowing. doJoin refuses until then.
    (room.kickedUntil ||= new Map()).set(targetId, Date.now() + KICK_MS);
    room.mods.delete(targetId);
    if (room.roomId !== "lobby") {
      void prisma.roomMember
        .updateMany({
          where: { roomId: room.roomId, userId: targetId },
          data: { role: RoomRole.MEMBER },
        })
        .catch(swallow);
    }
    if (
      !putOutOfRoom(
        room,
        targetId,
        { type: "mod:kicked", ...where, minutes: KICK_MS / 60_000 },
        { send },
      )
    )
      broadcast(room, { type: "presence:leave", roomId, userId: targetId });
    audit(room, { type: "mod:kick", actorId, actorName, targetId });
    publishState(room);
    return;
  }

  if (msg.type === "mod:ban") {
    if (!actorIsMod) return;
    const targetId = String(msg.userId || "");
    if (!targetId || targetId === actorId || !(await outranks(targetId))) return;
    if (!roomForOneMore(room.banned, targetId)) return;
    room.banned.add(targetId);
    room.mods.delete(targetId);
    if (room.roomId !== "lobby") {
      // A banned moderator stops being one, saved too: the role used to come
      // back with the room after a restart (fan-out audit, 2026-11-13).
      void prisma.roomMember
        .updateMany({
          where: { roomId: room.roomId, userId: targetId },
          data: { role: RoomRole.MEMBER },
        })
        .catch(swallow);
      void prisma.roomBan
        .upsert({
          where: { roomId_userId: { roomId: room.roomId, userId: targetId } },
          update: {},
          create: { roomId: room.roomId, userId: targetId },
        })
        .catch(swallow);
    }
    void cameOnOpenLink(targetId).then((open) => {
      if (open)
        send(ws, {
          type: "mod:error",
          reason:
            "They're out. The guest link they came on still works: delete it if they shouldn't be able to open it again.",
        });
    }, swallow);
    if (!putOutOfRoom(room, targetId, { type: "mod:banned", ...where }, { send }))
      broadcast(room, { type: "presence:leave", roomId, userId: targetId });
    audit(room, { type: "mod:ban", actorId, actorName, targetId });
    publishState(room);
    return;
  }

  if (msg.type === "mod:unban") {
    if (!actorIsMod) return;
    const targetId = String(msg.userId || "");
    if (!targetId) return;
    room.banned.delete(targetId);
    if (room.roomId !== "lobby") {
      void prisma.roomBan
        .deleteMany({ where: { roomId: room.roomId, userId: targetId } })
        .catch(swallow);
    }
    audit(room, { type: "mod:unban", actorId, actorName, targetId });
    publishState(room);
    return;
  }

  if (msg.type === "mod:promote") {
    if (!actorIsOwner) return;
    const targetId = String(msg.userId || "");
    if (!targetId || targetId === actorId || !(await outranks(targetId))) return;
    if (!roomForOneMore(room.mods, targetId)) return;
    room.mods.add(targetId);
    if (room.roomId !== "lobby") {
      void prisma.roomMember
        .upsert({
          where: { roomId_userId: { roomId: room.roomId, userId: targetId } },
          update: { role: RoomRole.MOD },
          create: { roomId: room.roomId, userId: targetId, name: "", role: RoomRole.MOD },
        })
        .catch(swallow);
    }
    audit(room, { type: "mod:promote", actorId, actorName, targetId });
    publishState(room);
    voiceFollowsRank(room, targetId);
    // Lists re-sort and show the badge now, not at their next poll.
    broadcast(room, {
      type: "presence:role",
      roomId,
      userId: targetId,
      role: roleOf(room, targetId),
    });
    return;
  }

  if (msg.type === "mod:demote") {
    if (!actorIsOwner) return;
    const targetId = String(msg.userId || "");
    if (!targetId || targetId === actorId || !(await outranks(targetId))) return;
    room.mods.delete(targetId);
    if (room.roomId !== "lobby") {
      void prisma.roomMember
        .updateMany({
          where: { roomId: room.roomId, userId: targetId },
          data: { role: RoomRole.MEMBER },
        })
        .catch(swallow);
    }
    audit(room, { type: "mod:demote", actorId, actorName, targetId });
    publishState(room);
    voiceFollowsRank(room, targetId);
    broadcast(room, {
      type: "presence:role",
      roomId,
      userId: targetId,
      role: roleOf(room, targetId),
    });
    return;
  }
}
