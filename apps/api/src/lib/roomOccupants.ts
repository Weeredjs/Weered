import { ownerOfOffice } from "./myOffice";
import { everOfficeFloor, firmFloorIds } from "./officeFloors";
import { privacyOf } from "./officeRoomAccess";
import { isPrivateOffice, isVisitor } from "./officeSeats";

type Live =
  | {
      locked?: boolean;
      passwordHash?: string;
      lobbyId?: string | null;
      users?: Map<string, any>;
    }
  | null
  | undefined;
type Viewer = { id: string } | null | undefined;

/** Whether a room list may name who is inside, or only count them. A gated
 *  room (minLevel), a locked or password room and a confidential or private
 *  office room show a number, never names: who is in a closed meeting is part
 *  of what closing it protects (hardening 2026-12-11; lobby presence already
 *  hid them since 2026-09-27). On a Reply All floor, where people meet their
 *  clients, names are for someone signed in. */
export function namesOccupants(
  row: { id: string; minLevel?: number | null; locked?: boolean | null },
  live: Live,
  viewer?: Viewer,
): boolean {
  if (!viewer && everOfficeFloor(live?.lobbyId)) return false;
  if (Number(row.minLevel) > 0) return false;
  if (row.locked || live?.locked || live?.passwordHash) return false;
  return privacyOf(row.id) === "open";
}

/** This viewer is in the meeting there, or it's their office. */
export function inTheirMeeting(roomId: string, live: Live, viewer: Viewer): boolean {
  return !!viewer && (!!live?.users?.has(viewer.id) || ownerOfOffice(roomId) === viewer.id);
}

/**
 * Someone's client, in an office to see them: a guest, or a person with an
 * account who isn't one of the firm's own. That they are in that office is for
 * the people in the meeting and its owner. A colleague on the firm's own floor
 * is shown where they are, as in any room.
 */
export function isClientHere(roomId: string, live: Live, userId: string, u: any): boolean {
  const guest = !!u?.isGuest;
  if (!isPrivateOffice(roomId) || !isVisitor(roomId, { id: userId, isGuest: guest })) return false;
  const ours =
    Number(u?.lobbyRoleLevel) > 0 && firmFloorIds().includes(String(live?.lobbyId || ""));
  return guest || !ours;
}

/** The faces on a room's card, four at most. Its number is everyone. */
export function shownOccupants(
  row: { id: string; minLevel?: number | null; locked?: boolean | null },
  live: Live,
  viewer?: Viewer,
): { id: string; name: string; avatar?: string }[] {
  const out: { id: string; name: string; avatar?: string }[] = [];
  if (!live?.users || !namesOccupants(row, live, viewer)) return out;
  const theirs = inTheirMeeting(row.id, live, viewer);
  for (const [id, u] of live.users) {
    if (out.length >= 4) break;
    if (!theirs && isClientHere(row.id, live, id, u)) continue;
    out.push({ id, name: u?.name || id, avatar: u?.avatar || undefined });
  }
  return out;
}
