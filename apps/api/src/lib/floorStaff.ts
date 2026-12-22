import { isOfficeFloor } from "./officeFloors";
import { isMyOfficeRoom } from "./myOffice";
import { isOfficeRoom } from "./officeRooms";

// Reply All's floors are firms' paid spaces. Weered's own staff roles (STAFF,
// ADMIN, SUPPORT) used to reach them like any lobby: clear a firm's chat, wipe
// its branding, hand its floor to someone else, ban its brokers, take the call
// in a locked meeting room (hardening 2026-12-20). On a floor, a staff role now
// counts only for GOD and the accounts named here; everyone else is whatever
// the floor itself made them. James 2026-12-21: limit it to him.

const ids = (key: string): Set<string> =>
  new Set(
    String(process.env[key] || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );

/** May this account use its Weered staff role on a Reply All floor? GOD, or an
 *  id in OFFICE_HOST_USER_IDS (the office hosts) or FLOOR_STAFF_USER_IDS. */
export function floorStaff(userId: string | null | undefined, globalRole: unknown): boolean {
  if (String(globalRole || "").toUpperCase() === "GOD") return true;
  if (!userId) return false;
  return ids("OFFICE_HOST_USER_IDS").has(userId) || ids("FLOOR_STAFF_USER_IDS").has(userId);
}

/** A room or lobby on Reply All: a floor (its lobby, or the floor's own chat),
 *  or an office room, a member's own one included wherever it stands. */
export function onFloor(lobbyId?: string | null, roomId?: string | null): boolean {
  const room = String(roomId || "");
  return (
    isOfficeFloor(lobbyId) || isOfficeFloor(roomId) || isOfficeRoom(room) || isMyOfficeRoom(room)
  );
}

/**
 * The global role that counts here: on a Reply All floor, a staff role the
 * account may not use there counts as none.
 */
export function roleHere(
  globalRole: unknown,
  userId: string | null | undefined,
  lobbyId?: string | null,
  roomId?: string | null,
): string {
  const g = String(globalRole || "");
  if (!g || g.toUpperCase() === "USER") return g;
  if (!onFloor(lobbyId, roomId)) return g;
  return floorStaff(userId, g) ? g : "USER";
}
