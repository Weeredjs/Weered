// Someone's rank in a lobby changed: it counts in the rooms they're in right
// now, not at their next join. Out of rooms their new rank can't enter, and the
// new badge and powers (or none) in the rest. The admin's role change did this
// and a paid tier ending didn't, so a refunded moderator went on moderating
// until they left (hardening 2026-12-22).
import { broadcast, publishState, roleOf, rooms, send } from "./roomState";
import { evictFromLobbyRooms, leaveItsRooms } from "./lobbyEviction";
import { swallow } from "./logger";
import { voiceFollowsRank } from "../sockets/roomMod";

export function applyLobbyRank(lobbyId: string, userId: string, level: number): void {
  evictFromLobbyRooms({
    rooms,
    send,
    lobbyId,
    userId,
    allowedLevel: level,
    reason: "level_required",
  });
  if (level === 0) void leaveItsRooms(lobbyId, userId).catch(swallow);
  for (const r of rooms.values()) {
    if (r.lobbyId !== lobbyId) continue;
    const entry: any = r.users.get(userId);
    if (!entry) continue;
    entry.lobbyRoleLevel = level;
    broadcast(r, {
      type: "presence:role",
      roomId: r.roomId,
      userId,
      role: roleOf(r, userId),
      lobbyRoleLevel: level,
    });
    publishState(r);
    voiceFollowsRank(r, userId);
  }
}
