// Which site a message belongs on (a tester, 2026-12-20: her Weered
// conversations, the Operator's among them, showed in Reply All's messages).
// One account signs in on both sites, but a conversation stays on the site it
// was had on: each lists only its own direct messages, group threads and the
// bell items about them, and its live frames reach only that site's tabs.
// Anything from before this has no site (nothing recorded where it was sent)
// and shows on both.
import { isOfficeHost, isOfficeRequest } from "./officeMember";

export type Site = "weered" | "ra";

/** A firm's floor under Reply All (atlasyork.replyall.group). */
const RA_FIRM = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?\.replyall\.group$/i;

type HasHeaders = { headers?: Record<string, unknown> } | null | undefined;

/** The site a request or a socket's opening request came from: Reply All for
 *  replyall.group, a firm's floor under it and the office's own hosts (by the
 *  page's Origin or Referer, else the host it came in on); Weered otherwise. */
export function siteOf(req: HasHeaders): Site {
  const headers = req?.headers;
  if (!headers) return "weered";
  if (isOfficeRequest({ headers })) return "ra";
  const host = String(headers["x-forwarded-host"] || headers.host || "")
    .split(",")[0]
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, "");
  return isOfficeHost(host) || RA_FIRM.test(host) ? "ra" : "weered";
}

/** Where a tapped alert about a message goes: the page members of that site land
 *  on, with the conversation open (the site's lib/dockLink.ts). It was "/home"
 *  for all of them, so you still had to go and find it (2026-12-22). */
export function alertPage(
  site: string | null | undefined,
  to: { dm: string } | { dock: "dms" | "crew" },
): string {
  const q = new URLSearchParams(to).toString();
  return `${site === "ra" ? "/lobby/commons" : "/home"}?${q}`;
}

/** The site a socket was opened from (set when it connects). */
export function socketSite(sock: unknown): Site {
  return (sock as { site?: Site } | null)?.site === "ra" ? "ra" : "weered";
}

/** A where-clause piece: this site's rows and the older ones with no site. */
export function onSite(site: Site) {
  return { OR: [{ site: null }, { site }] };
}

/** Whether a live frame about something of `site` goes to this socket: one
 *  with no site (older) goes everywhere. */
export function reachesSocket(site: string | null | undefined, sock: unknown): boolean {
  return !site || socketSite(sock) === site;
}
