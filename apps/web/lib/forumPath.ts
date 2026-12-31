import { isProHost } from "./officeFloors";

// Where a thread, and the forum around it, open. On Weered a thread has a page
// of its own and /forum is every lobby's posts together. On Reply All there is
// no such page to go to: the forum is a floor's, or the Commons', and a link to
// Weered's put its gaming posts in front of insurance people (2026-12-29).
const COMMONS = "commons";
const floor = (lobbyId?: string | null) =>
  `/lobby/${encodeURIComponent(lobbyId || COMMONS)}?view=feed`;

export function threadPath(id: string, lobbyId?: string | null): string {
  return isProHost() && lobbyId
    ? `${floor(lobbyId)}&post=${encodeURIComponent(id)}`
    : `/forum/${encodeURIComponent(id)}`;
}

export function forumPath(lobbyId?: string | null): string {
  return isProHost() ? floor(lobbyId) : "/forum";
}

/** A lobby's reported posts and comments. Without the lobby it is everyone's,
 *  which only Weered's own staff may open. */
export function reportsPath(lobbyId?: string | null): string {
  return `/forum/mod-queue${lobbyId ? `?lobbyId=${encodeURIComponent(lobbyId)}` : ""}`;
}
