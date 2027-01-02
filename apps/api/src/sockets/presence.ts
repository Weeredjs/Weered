import { prisma } from "../lib/prisma";
import { canEnterGatedRoom, lobbyLevelOf } from "../lib/lobbyAccess";
import { keptOutOfRoom, openTo } from "../lib/whoGetsIn";
import { announcePresence, banExempt } from "../lib/roomState";
import { isLobbyDeleted } from "../lib/lobbyDelete";
import { isOfficeRoom } from "../lib/officeRooms";
import { alertOffice } from "../lib/officeAlert";
import { doorRoom } from "../lib/officeDoor";
import { guestMayEnter } from "../lib/guestScope";
import { isStaffRoomId, mayEnterStaffRoom } from "../lib/staffRooms";
import bcrypt from "bcryptjs";
import { onlineCounts } from "../lib/lobbyCount";
import { BoundedMap } from "../lib/boundedMap";
import { isMyOfficeRoom, officeOfUser, ownerOfOffice } from "../lib/myOffice";
import { doorFor, isInvited, officeListed } from "../lib/officeRoomAccess";
import { hasSeat } from "../lib/officeSeats";
import { knockQuietMs, tellOwnerOfKnock, withdrawKnock } from "../lib/knocks";
import { swallow } from "../lib/logger";

/** Wrong room-password guesses, by room and account (see the join below). */
const passwordGuesses = new BoundedMap<string, number[]>(20_000);

/** A visitor here rings the host's phone: the Review Room, or the host's own
 *  office when it's the ECEB address's door (lib/officeDoor.ts doorRoom). */
const ringsOffice = (roomId: string) =>
  (isOfficeRoom(roomId) && !roomId.endsWith("-foyer")) || (!!roomId && roomId === doorRoom());
/** Tapping the alert opens that office: the host's own on Reply All for the
 *  door's room. */
const officeLink = (roomId: string) =>
  roomId === doorRoom() ? { url: `https://replyall.group/room/${encodeURIComponent(roomId)}` } : {};

// Presence WS handlers extracted from the index.ts main message handler:
// the rooms:list/lobby:rooms/room:list trio + presence:join/idle/leave. Void
// handler (dispatcher matches the type-set + returns), so every bare return; is
// preserved verbatim -- including the locked-room / password / knock branches.
// rooms injected by reference (the SAME live Map the WS layer mutates).
type Opts = {
  rooms: Map<string, any>;
  send: (ws: any, msg: any) => void;
  broadcast: (room: any, msg: any) => void;
  normalizeRoomId: (input: string) => string;
  ensureRoomLoaded: (roomId: string) => Promise<any>;
  isModOrOwner: (room: any, userId?: string, globalRole?: string) => boolean;
  doJoin: (ws: any, roomId: string) => Promise<any>;
  /** Optional: why joining can't make the room this id names (lib/newRooms.ts). */
  newRoomRefusal?: (ws: any, roomId: string) => Promise<string>;
  publishState: (room: any) => void;
  leaveRoom: (ws: any) => void;
  // GOD-or-allowlist: lets office staff enter the mtg-* meeting namespace
  isOfficeStaff: (userId?: string) => Promise<boolean>;
};

export async function handlePresence(ws: any, msg: any, opts: Opts): Promise<void> {
  const {
    rooms,
    send,
    normalizeRoomId,
    ensureRoomLoaded,
    isModOrOwner,
    doJoin,
    newRoomRefusal,
    publishState,
    leaveRoom,
    isOfficeStaff,
  } = opts;

  if (
    (ws.user as any)?.guest &&
    (msg.type === "rooms:list" || msg.type === "lobby:rooms" || msg.type === "room:list")
  ) {
    send(ws, { type: msg.type, rooms: [], lobbies: [] });
    return;
  }

  if (msg.type === "rooms:list" || msg.type === "lobby:rooms" || msg.type === "room:list") {
    const [lobbyList, roomList] = await Promise.all([
      prisma.lobby.findMany({
        where: { pinned: true },
        select: {
          id: true,
          name: true,
          description: true,
          verified: true,
          pinned: true,
          moduleType: true,
        },
      }),
      prisma.room.findMany({
        // Unlisted lobbies' rooms stay off global lists (audit 2026-09-27), and
        // so do those of one this person isn't in.
        where: {
          OR: [
            { lobbyId: null },
            { lobby: { unlisted: false, deletedAt: null, ...openTo(ws.user?.id) } },
          ],
        },
        orderBy: { updatedAt: "desc" },
        select: {
          id: true,
          name: true,
          locked: true,
          lobbyId: true,
          iconUrl: true,
          bannerUrl: true,
          accentColor: true,
          pinned: true,
          isEvent: true,
          minLevel: true,
          _count: { select: { members: true } },
        },
        take: 100,
      }),
    ]);
    const lobbyIds = new Set(lobbyList.map((l: any) => l.id));
    const online = onlineCounts(rooms);
    const lobbyOut = lobbyList.map((l: any) => ({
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
    const roomOut = officeListed(roomList, ws.user)
      // Staff chat stays off the public list: staff reach it from the ops and
      // lobby admin pages.
      .filter(
        (r) =>
          !r.id.includes("%") && !lobbyIds.has(r.id) && !isOfficeRoom(r.id) && !isStaffRoomId(r.id),
      )
      .map((r: any) => ({
        id: r.id,
        roomId: r.id,
        name: r.name || r.id,
        onlineCount: rooms.get(r.id)?.users.size ?? 0,
        locked: Boolean(r.locked),
        pinned: Boolean(r.pinned),
        isEvent: Boolean(r.isEvent),
        iconUrl: r.iconUrl ?? null,
        bannerUrl: r.bannerUrl ?? null,
        accentColor: r.accentColor ?? null,
        lobbyId: r.lobbyId ?? null,
        // Lobby-level gate, so the UI can show a crew/staff lock rather than a
        // room that bounces people. The name is not a secret; entry is.
        minLevel: Number(r.minLevel) || 0,
      }));
    send(ws, { type: "rooms", rooms: [...lobbyOut, ...roomOut] });
    return;
  }

  if (msg.type === "presence:join") {
    const roomId = normalizeRoomId(String(msg.roomId || ""));
    if (!roomId) return;
    {
      const _u = ws.user as any;
      if (_u?.guest || _u?.host) {
        // Before the room is loaded, so a guest can't create one by naming it.
        const inScope = await guestMayEnter(_u, roomId);
        if (!inScope) {
          send(ws, { type: "room:denied", roomId, reason: "out_of_scope" });
          return;
        }
      } else if (isOfficeRoom(roomId)) {
        // Meeting namespace: office staff (GOD / allowlist) walk in from a
        // normal Weered session; everyone else bounces. Mirrors doJoin's gate.
        if (!(await isOfficeStaff(_u?.id))) {
          send(ws, { type: "room:denied", roomId, reason: "private_meeting" });
          return;
        }
      }
    }
    // Loading an unknown id makes the room, so this is asked before that
    // happens (doJoin asks it too).
    const noRoom = await newRoomRefusal?.(ws, roomId);
    if (noRoom) {
      send(ws, { type: "room:denied", roomId, reason: noRoom });
      return;
    }
    // Staff chat: staff only (lib/staffRooms.ts; doJoin checks again).
    if (!(await mayEnterStaffRoom(ws.user?.id, roomId))) {
      send(ws, { type: "room:denied", roomId, reason: "staff_only" });
      return;
    }
    // A deleted lobby's rooms let nobody in, and aren't brought back to life
    // by naming them (lib/lobbyDelete.ts).
    if (isLobbyDeleted(roomId) || isLobbyDeleted(roomId.replace(/^@admin-/, ""))) {
      send(ws, { type: "room:denied", roomId, reason: "lobby_deleted" });
      return;
    }
    const room = await ensureRoomLoaded(roomId);
    if (room.banned.has(ws.user.id) && !(await banExempt(room, ws.user.id))) {
      send(ws, { type: "room:banned", roomId });
      return;
    }
    const uid = ws.user.id;

    // Level-gated room: refuse here, before the password and knock branches, so a
    // non-member is told why instead of being queued for a mod to admit. doJoin
    // re-checks, so this is UX, not the security boundary.
    {
      const minLevel = Number((room as any).minLevel) || 0;
      if (minLevel > 0 && !(await canEnterGatedRoom(ws.user, room.lobbyId, minLevel))) {
        send(ws, { type: "room:denied", roomId, reason: "level_required", minLevel });
        return;
      }
    }

    // Not in its community: told here too, before a password or a knock.
    {
      const reason = await keptOutOfRoom(ws.user as any, roomId, room.lobbyId);
      if (reason) {
        send(ws, { type: "room:denied", roomId, reason, lobbyId: room.lobbyId || roomId });
        return;
      }
    }

    // A lobby's own moderators (level 3 and up) pass its rooms' password and
    // lock. Their rank sits on their entry in the room only once they're in, so
    // it's looked up here: a promoted moderator was left knocking at their own
    // locked door (2026-10-31). Asked once, and only when there's a door.
    let staffHere: boolean | undefined;
    const passes = async () => {
      if (staffHere === undefined) {
        staffHere = isModOrOwner(room, uid, ws.user?.globalRole);
        // Invited through Reply All's room setup (lib/officeRoomAccess.ts).
        if (!staffHere && isInvited(roomId, uid)) staffHere = true;
        // A member's own office (lib/myOffice.ts): its floor's admins don't
        // pass its door.
        if (!staffHere && room.lobbyId && !(ws.user as any)?.guest && !isMyOfficeRoom(roomId))
          staffHere = (await lobbyLevelOf(uid, room.lobbyId).catch(() => 0)) >= 3;
      }
      return staffHere;
    };

    // Someone already seated isn't knocking: the door shut behind them (a
    // walk-in office, lib/officeDoor.ts), and their page joining again then
    // rang the host with a knock from someone in the room (2026-12-19).
    // Nor is one whose connection dropped a moment ago (lib/officeSeats.ts),
    // who has given the password already too.
    const seated = room.users.has(uid) || hasSeat(roomId, uid);
    if (room.passwordHash && !seated && !(await passes())) {
      const suppliedPassword = typeof msg.password === "string" ? msg.password : "";
      if (!suppliedPassword) {
        send(ws, { type: "room:password:required", roomId });
        return;
      }
      // Five wrong guesses per room per account in ten minutes, then no more
      // tries: each one costs a slow hash on the API's only thread, and a
      // short password fell in minutes (fan-out audit, 2026-11-13).
      const guessKey = `${roomId}|${uid}`;
      const guesses = (passwordGuesses.get(guessKey) || []).filter(
        (t) => Date.now() - t < 10 * 60_000,
      );
      if (guesses.length >= 5 || suppliedPassword.length > 200) {
        send(ws, { type: "room:password:wrong", roomId, locked: true });
        return;
      }
      const passwordOk = await bcrypt.compare(suppliedPassword, room.passwordHash);
      if (!passwordOk) {
        guesses.push(Date.now());
        passwordGuesses.set(guessKey, guesses);
        send(ws, { type: "room:password:wrong", roomId });
        return;
      }
      passwordGuesses.delete(guessKey);
    }

    if (room.locked && !seated && !(await passes())) {
      // A confidential room turns away members who weren't invited; a guest knocks.
      if (doorFor(roomId, uid, !!(ws.user as any)?.guest) === "refuse") {
        send(ws, { type: "room:denied", roomId, reason: "confidential" });
        return;
      }
      // Do not disturb on a member's own office: no knocking.
      if (isMyOfficeRoom(roomId)) {
        const owner = ownerOfOffice(roomId);
        if (owner && officeOfUser(owner)?.door === "dnd") {
          send(ws, { type: "room:denied", roomId, reason: "dnd" });
          return;
        }
      }
      // A knock already at the door isn't announced again: repeats used to send
      // every moderator a knock and every occupant the full state each time
      // (red team 2026-11-01, finding 14).
      if (ws.pendingRoomId && ws.pendingRoomId !== roomId) withdrawKnock(ws);
      const knocked = room.knocks.some((k: any) => k.userId === uid);
      if (!knocked) {
        room.knocks.push({ userId: uid, name: ws.user.name, ts: Date.now() });
        if (room.knocks.length > 200) room.knocks.splice(0, room.knocks.length - 200);
      }
      let p = room.pending.get(uid);
      if (!p) {
        p = new Set<any>();
        room.pending.set(uid, p);
      }
      p.add(ws);
      ws.pendingRoomId = roomId;
      send(ws, { type: "room:knock:queued", roomId });
      if (knocked) return;
      // A visitor at the office door rings the host's phone
      // (lib/officeAlert.ts), the Review Room's or, since 2026-12-19, the
      // host's own office's on Reply All.
      if (ringsOffice(roomId) && (ws.user as any).guest)
        void alertOffice("knock", uid, {
          title: `${ws.user.name || "Someone"} is knocking`,
          body: "At your office door. Tap to let them in.",
          ...officeLink(roomId),
          quietMs: knockQuietMs(roomId, uid),
        });
      else void tellOwnerOfKnock(roomId, room, { id: uid, name: ws.user.name }).catch(swallow);
      for (const s of room.sockets) {
        const sid = s.user?.id;
        if (!sid || !isModOrOwner(room, sid)) continue;
        send(s, { type: "room:knock", roomId, user: { id: uid, name: ws.user.name } });
      }
      publishState(room);
      return;
    }
    // A visitor walking straight in (Walk-ins on) rings the host too; a page
    // rejoining after a restart doesn't (alertOffice keeps quiet a while).
    if (ringsOffice(roomId) && (ws.user as any).guest && !seated)
      void alertOffice("walkin", uid, {
        title: `${ws.user.name || "Someone"} walked into your office`,
        body: "The door was open. Tap to go in.",
        ...officeLink(roomId),
      });
    await doJoin(ws, roomId);
    return;
  }

  if (msg.type === "presence:idle") {
    if (!ws.user) return;
    const away = Boolean(msg.away);
    ws.user.isAway = away;
    for (const [, room] of rooms) {
      const entry = room.users.get(ws.user.id);
      if (entry) {
        entry.isAway = away;
        announcePresence(room, { type: "presence:join", roomId: room.roomId, user: entry });
      }
    }
    return;
  }

  if (msg.type === "presence:leave") {
    if (ws.pendingRoomId) {
      withdrawKnock(ws);
      return;
    }
    const leaveRid = normalizeRoomId(String(msg.roomId || ""));
    if (leaveRid && ws.roomId && leaveRid !== ws.roomId) return;
    leaveRoom(ws);
    return;
  }
}
