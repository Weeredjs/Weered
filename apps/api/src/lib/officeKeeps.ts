import { isOfficeRoom } from "./officeRooms";

/** The office's hosts (OFFICE_HOST_USER_IDS). */
function officeHosts(): Set<string> {
  return new Set(
    String(process.env.OFFICE_HOST_USER_IDS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

/** Whether the office keeps this room from this person: an office room is the
 *  office's to clear, close, rename or delete from (its hosts, or GOD), as its
 *  sockets already say. Weered's staff pages reached into it (hardening
 *  2026-12-20: delete, close, clear chat, rename, remove a message). */
export function officeKeeps(roomId: string, userId: string, globalRole: unknown): boolean {
  return isOfficeRoom(roomId) && String(globalRole || "") !== "GOD" && !officeHosts().has(userId);
}
