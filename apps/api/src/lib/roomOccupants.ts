import { privacyOf } from "./officeRoomAccess";

/** Whether a room list may name who is inside, or only count them. A gated
 *  room (minLevel), a locked or password room and a confidential or private
 *  office room show a number, never names: who is in a closed meeting is part
 *  of what closing it protects (hardening 2026-12-11; lobby presence already
 *  hid them since 2026-09-27). */
export function namesOccupants(
  row: { id: string; minLevel?: number | null; locked?: boolean | null },
  live: { locked?: boolean; passwordHash?: string } | null | undefined,
): boolean {
  if (Number(row.minLevel) > 0) return false;
  if (row.locked || live?.locked || live?.passwordHash) return false;
  return privacyOf(row.id) === "open";
}
