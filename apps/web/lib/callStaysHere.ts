// Where a call stands once you walk away from its room.
//
// A call, and a screen shared in it, once went everywhere with its owner: Home,
// another community, a new room, still sharing without their knowing. Now:
//
//   here    on the call's own room page: nothing changes
//   nearby  elsewhere in the same community, floor or office (its page, its
//           admin, another of its rooms): the voice stays, but a camera or a
//           screen share stops, as you can't see what you're showing
//   away    anywhere else: the call hangs up
//   unsure  another room whose community isn't known yet (it's still
//           loading): wait a moment, then treat it as away
//
// The community a room belongs to comes from the room's own presence message
// (api lib/roomState.ts lobbyId): null is a room on no community, undefined is
// a room this page hasn't heard about yet.
import { lobbyInPath } from "./lobbyPath";

export type CallPlace = "here" | "nearby" | "away" | "unsure";

/** A room id as the page and the voice server both write it. */
export function callRoomId(id: string | null | undefined): string {
  let s = String(id || "");
  try {
    s = decodeURIComponent(s);
  } catch {
    /* a broken escape: as it stands */
  }
  return s.startsWith("room:") ? s.slice(5) : s;
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** A community's admin call (app/lobby/[id]/admin) lives on the admin page,
 *  not at /room/: "@admin-<lobby>". */
const ADMIN_CALL = /^@admin-(.+)$/;

export function callPlace(
  pathname: string,
  callRoom: string,
  lobbyOf: (room: string) => string | null | undefined,
): CallPlace {
  const room = callRoomId(callRoom);
  const admin = ADMIN_CALL.exec(room)?.[1] || "";
  if (admin) {
    const at = lobbyInPath(pathname);
    if (at && same(at, admin) && /^\/lobby\/[^/]+\/admin(?:\/|$)/.test(pathname)) return "here";
  }
  const home = admin || lobbyOf(room) || "";
  const r = /^\/room\/([^/?#]+)/.exec(pathname || "");
  if (r) {
    const there = callRoomId(r[1]);
    if (there === room) return "here";
    if (!home) return "away";
    const theirs = lobbyOf(there);
    if (theirs === undefined) return "unsure";
    return theirs && same(theirs, home) ? "nearby" : "away";
  }
  const lobby = lobbyInPath(pathname);
  return home && lobby && same(lobby, home) ? "nearby" : "away";
}

/** How long a page must stand before the call acts on it: a room reloading,
 *  or a quick hop through an address, mustn't drop anyone. */
export const STEP_MS = 1500;
/** How long a room that hasn't said where it belongs gets. */
export const UNSURE_MS = 8000;
