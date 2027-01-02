import { leaveRoom, rooms as liveRooms } from "./roomState";
import { putOutOfRoom } from "./putOut";
import { removeFromVoice } from "./livekitAdmin";
import { isStaffRoomId, mayEnterStaffRoom } from "./staffRooms";
import { forgetLobbyBan } from "./lobbyBanCache";
import { keptOutOfRoom } from "./whoGetsIn";

/**
 * Take a user out of a lobby's live rooms after a kick, ban or demotion.
 *
 * Room.minLevel and LobbyBan are checked when someone JOINS. The admin routes
 * only changed LobbyMember/LobbyBan rows, so a member already inside a gated
 * room kept reading and posting there for as long as their tab stayed open:
 * proven 2026-09-26 with a kicked-then-banned crew member still chatting in the
 * vOCN crew lounge. This closes the gap for sockets that are already in.
 *
 * `allowedLevel`:
 *   null   = remove from EVERY room of the lobby (a ban),
 *   number = remove from rooms whose minLevel is above it (kick = 0, demote = new level).
 *
 * Returns how many sockets were removed.
 */
export function evictFromLobbyRooms(opts: {
  rooms: Map<string, any>;
  send: (ws: any, event: any) => void;
  lobbyId: string;
  userId: string;
  allowedLevel: number | null;
  reason: "lobby_banned" | "lobby_kicked" | "level_required";
}): number {
  const { rooms, send, lobbyId, userId, allowedLevel, reason } = opts;
  // A ban counts on the socket at once, not after the cache's half minute.
  forgetLobbyBan(lobbyId, userId);
  let removed = 0;
  for (const [roomId, room] of rooms) {
    // A lobby's rooms, plus its own chat container (the room whose id IS the
    // lobby id) and its staff chat: someone removed from the staff went on
    // reading there what was said about them (hardening 2026-12-22).
    const staffChat = roomId === `@admin-${lobbyId}`;
    if (room?.lobbyId !== lobbyId && roomId !== lobbyId && !staffChat) continue;
    const minLevel = staffChat ? 3 : Number(room.minLevel) || 0;
    if (allowedLevel !== null && minLevel <= allowedLevel) continue;
    for (const s of [...room.sockets]) {
      if (s?.user?.id !== userId) continue;
      try {
        send(s, { type: "room:denied", roomId, reason, minLevel: minLevel || undefined });
      } catch {
        /* the socket may already be closing */
      }
      leaveRoom(s);
      removed++;
    }
    // Nor kept a place on the stage, or in the line for it.
    room.voiceQueue?.delete(userId);
    room.voiceSpeakers?.delete(userId);
    // Voice outlives navigation: the user can be in this room's call while their
    // socket is elsewhere, so remove them from every affected room's call.
    void removeFromVoice(roomId, userId);
  }
  return removed;
}

/** Out of a community's rooms, for someone who is no longer in one that isn't
 *  open to everyone: they left, or stopped paying for it. In an open one they
 *  stay where they are, as anyone may. */
export async function leaveItsRooms(lobbyId: string, userId: string): Promise<void> {
  for (const [roomId, room] of [...liveRooms]) {
    if ((room.lobbyId !== lobbyId && roomId !== lobbyId) || !room.users.has(userId)) continue;
    const reason = await keptOutOfRoom({ id: userId }, roomId, room.lobbyId);
    if (reason) putOutOfRoom(room, userId, { type: "room:denied", roomId, reason, lobbyId });
  }
}

/** Out of the staff rooms this person may no longer enter: a Weered staff role
 *  taken away left them reading the ops room and every lobby's staff chat. */
export async function leaveStaffRooms(userId: string): Promise<void> {
  for (const [roomId, room] of [...liveRooms]) {
    if (!isStaffRoomId(roomId) || !room.users.has(userId)) continue;
    if (await mayEnterStaffRoom(userId, roomId)) continue;
    putOutOfRoom(room, userId, { type: "room:denied", roomId, reason: "level_required" });
  }
}
