// A member of the office (James 2026-11-30: "We will also need LinkIn Sign on
// Oauth and Gmail"): someone who signs in at the office's own host with the
// account they already have, where a visitor only gives a name. The account is
// an ordinary one, marked as made at the office (signupSource "office"), which
// keeps it out of Weered's own people search: a broker's name and picture are
// for the office, not for the gaming side (James, same day: "That is fine").
//
// If the office is one day its own product, this file and routes/officeAuth.ts
// are the seam: nothing here reaches into Weered's sign-in.

import { hostOfRequest } from "./siteHost";

/** The office's own hosts (web middleware.ts has the same two). */
// Reply All (replyall.group) is the same office, under the network's own name.
const OFFICE_HOST = /^((office|meet)\.eastcoastemployeebenefits\.com|(www\.)?replyall\.group)$/i;

export function isOfficeHost(host: string | null | undefined): boolean {
  return OFFICE_HOST.test(String(host || ""));
}

/** A firm's floor under Reply All (atlasyork.replyall.group). */
const NETWORK_FIRM = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?\.replyall\.group$/i;

/** Whether a browser request came from the office or Reply All (its Origin,
 *  else its Referer): its account mail is Reply All's, never Weered's (James
 *  2026-12-06: a broker never sees "Weered"). */
export function isOfficeRequest(req: { headers: Record<string, unknown> }): boolean {
  for (const k of ["origin", "referer"]) {
    const v = String(req.headers[k] || "");
    if (!v) continue;
    try {
      const h = new URL(v).hostname.toLowerCase();
      return isOfficeHost(h) || NETWORK_FIRM.test(h);
    } catch {
      /* not a URL: try the next */
    }
  }
  return false;
}

/** How an account made at the office is marked. */
export const OFFICE_SOURCE = "office";

/** Which people a list that names strangers may show on the site the request
 *  came to. Someone who joined at the office is found from the office, not
 *  from Weered: the people search said so and the header search and the
 *  leaderboard did not (hardening 2026-12-22). No source at all counts as "not
 *  the office", said outright: "not equal" alone leaves out every such account. */
export function peopleOfThisSite(req: any): any[] {
  return isOfficeHost(hostOfRequest(req))
    ? []
    : [{ OR: [{ signupSource: null }, { signupSource: { not: OFFICE_SOURCE } }] }];
}

/** A handle for a new member, from their name: letters, digits and
 *  underscores, with a short tail so two people of one name never collide and
 *  no reserved word is ever the whole of it. \`tail\` is four hex characters. */
export function officeHandle(name: string, tail: string): string {
  const base = String(name || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24)
    .replace(/_+$/, "");
  const end = String(tail || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 6);
  return `${base || "member"}_${end || "0000"}`;
}

/** Where sign-in may send someone afterwards: a path on the office's own
 *  host, to a floor or a room of it. Anything else is the fallback. */
export function safeNext(raw: unknown, fallback: string): string {
  const v = String(raw || "");
  // A floor, a room, or a floor's hand-over link (back to the claim after a
  // first sign-in with Google or LinkedIn).
  return /^\/(lobby|room)\/[A-Za-z0-9_-]{1,64}$|^\/claim\/[A-Za-z0-9_-]{20,40}$/.test(v)
    ? v
    : fallback;
}

/** One line of a member's card: plain text, one line, a sensible length. */
export function cardLine(raw: unknown, max: number): string | null {
  if (typeof raw !== "string") return null;
  const v = raw
    .replace(/[\u0000-\u001f\u007f<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return v ? v.slice(0, max) : null;
}

/** A member's LinkedIn page, as they typed it: their own profile there and
 *  nothing else. Null for anything that isn't one. */
export function linkedinPage(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim();
  const m =
    /^(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/([A-Za-z0-9\-_%.]{2,100})\/?(?:\?.*)?$/i.exec(
      v,
    );
  return m ? `https://www.linkedin.com/in/${m[1]}` : null;
}
