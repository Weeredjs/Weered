import { guestLobbyId, guestRoomId, isGuestSession } from "./guestSession";
import { isProHost } from "./officeFloors";

/**
 * The room someone is in closed, or the site's staff put them out of it: what
 * they're told, and the page they go to: the floor or community the room was
 * on, `lobbyId`. They used to land in Weered's Town Square without a word, a
 * client on Reply All in the middle of a meeting (2027-01-01). Null: they're on
 * another page, and nothing changes for them.
 */
export function roomGone(
  type: string,
  roomId: string,
  path: string,
  lobbyId = "",
): { say: string; to: string } | null {
  const pro = isProHost();
  const onFloor = path.startsWith("/lobby/");
  if (type === "room:deleted" && path !== `/room/${encodeURIComponent(roomId)}`) return null;
  // Sent once for the room, and once more for the connection: said once.
  if (type === "staff:kicked" && !roomId) return null;
  const floor = onFloor ? "" : isGuestSession() ? guestLobbyId(path) : lobbyId;
  const to = guestRoomId() ? "/foyer/bye" : floor ? `/lobby/${encodeURIComponent(floor)}` : "/home"; // on Reply All, the Commons (middleware.ts)
  if (type === "staff:kicked")
    return {
      say: `${pro ? "Reply All" : "Weered"}'s staff took you out of this room. You can come back in ten minutes.`,
      to,
    };
  const what = !onFloor ? "room" : pro ? "floor" : "lobby";
  return { say: `This ${what} ${type === "room:deleted" ? "was deleted" : "has closed"}.`, to };
}
