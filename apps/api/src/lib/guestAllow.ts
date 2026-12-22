// Guest deny-by-default (index.ts): a guest token works ONLY on these HTTP
// routes; every other one answers 403 guest_forbidden. Each route listed here
// re-checks the guest and its scope itself.
export const GUEST_ALLOWED_PATHS = new Set([
  "/auth/ws-ticket",
  "/auth/logout",
  "/voice/token",
  // Read-only: returns ONLY what the host explicitly presented to this guest's
  // office scope (route re-checks guest + scope). See routes/office.ts.
  "/office/plan/presented",
  // The office's note board (2026-11-12): a visitor reads the wall and their own
  // notes, and leaves James a note only he sees (routes/office.ts, lib/officeBoard.ts).
  // The end-to-end run on prod found visitors stopped here with an empty board.
  "/office/board",
  // Follow-up bookings (2026-11-16): a visitor sees open times and books one
  // (routes/officeBooking.ts re-checks the guest's office scope).
  "/office/booking/slots",
  "/office/booking",
  // The Commons (2026-11-29): someone already a guest (of the office, or of
  // the Commons from an earlier visit) can still walk in; it mints a fresh
  // Commons guest and needs nothing of the old one (routes/guestJoin.ts).
  "/office/commons",
  // The building (2026-11-29): a guest on one floor reads the directory and
  // walks to another, as a fresh guest of that floor (routes/guestJoin.ts).
  "/office/directory",
  "/office/enter",
  // One office (2026-12-19): a visitor back at the ECEB address with a pass
  // still running gets a fresh one for James's office (routes/office.ts).
  "/office/door",
  // The wire (2026-11-30): the trade press headlines on the landing floor
  // (lib/officeWire.ts). Public reading, the same for everyone.
  "/office/wire",
  // Signing in at the office (2026-11-30, routes/officeAuth.ts): a visitor
  // with a name only may become a member. None of these act as the guest; the
  // sign-in that finishes replaces the guest's session with the member's.
  "/office/signin",
  // Who is on a floor wears a card (title, firm): a visitor reads them too.
  "/office/people",
  "/auth/linkedin",
  "/auth/linkedin/callback",
  "/auth/office/google",
  "/auth/office/google/callback",
  // A Fathom case shown in a floor's room (routes/fathomLink.ts): a visitor
  // (the client) reads what's open and gets the client deck the host chose;
  // the route re-checks that they're in that room.
  "/fathom/room",
  "/fathom/room/view",
  // Signing in or up the ordinary way, with a visitor's pass still running:
  // none of these act as the guest (hardening 2026-12-22: refused, so a client
  // who had walked in once couldn't sign in until the pass ran out).
  "/auth/login",
  "/auth/register",
  // Another guest link, opened with a pass still running (routes/guestJoin.ts,
  // routes/auth.ts): it answered "that didn't work" until the first ran out.
  "/auth/guest-lobby",
  "/auth/guest",
  "/auth/verify-email",
  "/auth/forgot-password",
  "/auth/reset-password",
  // Where Google sends the office's members back (and Weered's own, on its own
  // host, where no guest of the office ever is).
  "/auth/google/callback",
]);

/** A visitor takes down a note of their own (the route checks it's theirs). */
const OWN_NOTE = /^\/office\/board\/[A-Za-z0-9_-]{1,64}$/;

/**
 * On a firm's floor, what a guest may send: a request for a call (routes/
 * floorCalls.ts, which checks their pass is for that floor), and a booking or
 * the cancelling of one by its own key (routes/floorCalendar.ts, open to anyone
 * without a session too). A client on a pass was refused both bookings until
 * 2026-12-15.
 */
const FLOOR_SEND = /^\/floors\/(?:calendar\/cancel|[A-Za-z0-9_-]{1,64}\/(?:calls|calendar\/book))$/;

/**
 * A host pass (the office's advisor link: scripts/host-link.sh, GET
 * /office/host-pass) is as narrow as a guest's. It works on the office's own
 * routes and on the three that let it into a room and out again; every other
 * route answers 403 host_forbidden. The pass names no account ("eceb-host"),
 * so on any other route it was a signed-in caller that nobody is, with no ban
 * or sign-out check behind it (hardening pass, 2026-11-13).
 */
export function hostMayCall(path: string): boolean {
  return (
    path === "/auth/ws-ticket" ||
    path === "/auth/logout" ||
    path === "/voice/token" ||
    path.startsWith("/office/")
  );
}

export function guestMayCall(method: string, path: string, lobbyGuestRead: boolean): boolean {
  if (GUEST_ALLOWED_PATHS.has(path)) return true;
  if (String(method).toUpperCase() === "DELETE" && OWN_NOTE.test(path)) return true;
  if (String(method).toUpperCase() === "POST" && FLOOR_SEND.test(path)) return true;
  return lobbyGuestRead;
}
