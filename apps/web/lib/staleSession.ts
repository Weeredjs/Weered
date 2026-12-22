"use client";

import { forgetHere } from "./pushHere";

// A browser that remembers a sign-in the API no longer honours: the 7-day
// session ran out, the password was reset, the account was deleted, a guest
// pass ended. The site kept saying "Hey, name" over an empty chat, and Sign in
// bounced back to /home, so Sign out was the only way back in (2026-11-03).
// Now one refused check forgets it and opens Sign in with the name filled in
// (the login page keeps "weered:returning").

/** Is the session cookie still good? null when the API can't say (offline,
 *  a lobby's own domain, where no session is ever read). */
export async function sessionAlive(api: string): Promise<boolean | null> {
  try {
    const r = await fetch(`${api}/auth/ws-ticket`, { credentials: "include" });
    if (r.ok) return true;
    return r.status === 401 ? false : null;
  } catch {
    return null;
  }
}

// True from the moment an ended session is forgotten until Sign in has loaded.
// Nothing else sends the page anywhere in between. RequireAuth, finding no
// remembered sign-in, used to send it to the front page, and on a slow start
// that won: the person landed on the front page with no word of why (the
// end-to-end test of this failed its first try in 7 runs of 12, 2026-11-12).
let ending = false;
export const sessionEnding = (): boolean => ending;

/** Forget the remembered sign-in, then Sign in (unless already there). */
export function forgetSession() {
  let guest = false;
  if (location.pathname !== "/login") ending = true;
  try {
    guest = !!JSON.parse(localStorage.getItem("weered_user") || "null")?.isGuest;
    localStorage.removeItem("weered_token");
    forgetHere();
    document.documentElement.removeAttribute("data-weered-authed");
    document.documentElement.removeAttribute("data-weered-guest");
  } catch {}
  if (location.pathname === "/login") return;
  // A guest whose last visit ended, back on a link: the page itself lets them
  // in by name. It sent them to an account form (hardening 2026-12-22).
  if (guest && /^\/(invite|claim|handover)\//.test(location.pathname)) {
    ending = false;
    return;
  }
  const why = guest ? "guest_ended" : "session_ended";
  // The office's own host has its own door (app/foyer), which says why. Reply
  // All's own name has none of its own yet: there it's the sign-in page.
  if (
    document.documentElement.hasAttribute("data-pro-host") &&
    !/replyall\.group$/.test(location.hostname)
  ) {
    if (!location.pathname.startsWith("/foyer")) location.replace(`/foyer?signin=${why}`);
    return;
  }
  const next = encodeURIComponent(location.pathname + location.search);
  location.replace(`/login?error=${why}&next=${next}`);
}

/**
 * Checks now, and again whenever an API call is refused (RightRail's
 * "weered:session-expired"); a refused session is forgotten after `onEnded`.
 * And when another tab signs out, or signs in as someone else, this one starts
 * again: it went on receiving the last person's messages, and sending as them.
 * Returns the cleanup.
 */
export function watchSession(api: string, onEnded: () => void): () => void {
  let done = false;
  const check = () => {
    if (done) return;
    void sessionAlive(api).then((alive) => {
      if (alive !== false || done) return;
      done = true;
      onEnded();
      forgetSession();
    });
  };
  const idHere = () => {
    try {
      return String(JSON.parse(localStorage.getItem("weered_user") || "null")?.id || "");
    } catch {
      return "";
    }
  };
  const who = idHere();
  const elsewhere = (e: StorageEvent) => {
    if (done || (e.key !== null && e.key !== "weered_user")) return;
    const now = idHere();
    if (!who || now === who) return;
    done = true;
    onEnded();
    location.reload();
  };
  check();
  window.addEventListener("storage", elsewhere);
  window.addEventListener("weered:session-expired", check);
  return () => {
    done = true;
    window.removeEventListener("storage", elsewhere);
    window.removeEventListener("weered:session-expired", check);
  };
}
