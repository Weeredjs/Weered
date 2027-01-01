// A guest: someone in on a lobby's guest link, with no account (api
// routes/guestJoin.ts). They can look round that lobby, chat and talk, but
// change nothing, so the app shows them the lobby alone: no rails
// (components/ShellGate.tsx) and nothing they'd press only to be refused.
//
// <html data-weered-guest> carries it, set before paint by app/layout.tsx and
// kept current by components/ThemeRestore.tsx. Anything marked data-guest-hide
// stays out of a guest's way, and data-guest-only shows to guests alone
// (styles/55-auth.css).

/** Is this browser's session a guest's? */
export function isGuestSession(): boolean {
  try {
    return !!JSON.parse(localStorage.getItem("weered_user") || "null")?.isGuest;
  } catch {
    return false;
  }
}

/** Mark <html> for a guest, or clear the mark. */
export function markGuest(): void {
  try {
    const d = document.documentElement;
    if (isGuestSession()) d.setAttribute("data-weered-guest", "1");
    else d.removeAttribute("data-weered-guest");
  } catch {}
}

/** Where a guest's lobby id is kept while they're in (set on joining, app/invite). */
export const GUEST_LOBBY_KEY = "weered_guest_lobby";
/** And the one room their pass is for, when it's for one (the office's door). */
const GUEST_ROOM_KEY = "weered_guest_room";
/** And what they booked, when they came in on a booking's link. */
const GUEST_BOOKED_KEY = "weered_guest_booked";

/** What a guest booked (api lib/bookedGuest.ts): who with, and when in words. */
export type GuestBooking = {
  with: string;
  when: string;
  at: string;
  start: string;
  end: string;
  /** Where they meet, when that's one room: the host's own office. */
  room: string | null;
  /** The host has been told they're here; by e-mail, when they aren't on this floor. */
  told?: boolean;
  byMail?: boolean;
};

/** A guest just came in: who they are, and where their pass takes them. */
export function keepGuest(
  user: unknown,
  lobbyId: string,
  more: { roomId?: string; booked?: GuestBooking | null } = {},
): void {
  const put = (key: string, v: string) =>
    v ? localStorage.setItem(key, v) : localStorage.removeItem(key);
  try {
    put("weered_user", JSON.stringify(user));
    put(GUEST_LOBBY_KEY, lobbyId);
    put(GUEST_ROOM_KEY, more.roomId || "");
    put(GUEST_BOOKED_KEY, more.booked ? JSON.stringify({ lobbyId, ...more.booked }) : "");
  } catch {
    // A private window: the session cookie still carries them in.
  }
}

/** What this guest is booked for on this floor; null once it's an hour past. */
export function guestBooking(lobbyId: string, now = Date.now()): GuestBooking | null {
  try {
    const b = isGuestSession() && JSON.parse(localStorage.getItem(GUEST_BOOKED_KEY) || "null");
    return b && b.lobbyId === lobbyId && now < Date.parse(b.end) + 3600_000 ? b : null;
  } catch {
    return null;
  }
}

/** The one room this guest's pass opens; "" for a whole floor's guest, or a member. */
export function guestRoomId(): string {
  try {
    return isGuestSession() ? localStorage.getItem(GUEST_ROOM_KEY) || "" : "";
  } catch {
    return "";
  }
}

/** The lobby this guest is visiting: from the address when they're on its page,
 *  else what was kept when they joined. */
export function guestLobbyId(pathname: string | null | undefined): string {
  const m = String(pathname || "").match(/^\/lobby\/([^/?#]+)/);
  if (m) {
    try {
      return decodeURIComponent(m[1]);
    } catch {
      return m[1];
    }
  }
  try {
    return localStorage.getItem(GUEST_LOBBY_KEY) || "";
  } catch {
    return "";
  }
}
