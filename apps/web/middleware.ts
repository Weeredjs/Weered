// A lobby on its own domain (2026-10-29). Caddy issues the certificate on
// demand for a lobby's live customDomain and proxies it here; the root sends the
// visitor to that lobby, on the same host, and /api + /ws are same-origin
// through Caddy. That lobby and its rooms are all such a host serves: signing in
// and the rest of Weered are on weered.ca, because a session can't be kept on a
// name its owner controls (red team 2026-11-01, finding 4; API lib/siteHost.ts).
//
// Weered's own hosts, the ECEB office hosts and dev never reach the lookup,
// except <label>.weered.ca: someone's place, a lobby's own weered.ca address
// or a paying member's name (api lib/weeredHosts.ts).
import { NextResponse, type NextRequest } from "next/server";
import { visitorHop } from "./lib/firmPage";
import { FIRM_PAGE, NET_PAGE, WEERED_ONLY, searchable } from "./lib/netPages";

const OWN_HOST =
  /(^|\.)(weered\.ca|eastcoastemployeebenefits\.com|scotiablue\.com|replyall\.group)$|^(localhost|127\.0\.0\.1)$|\.localhost$/i;
const PLACE_HOST = /^(?!www\.)[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])?\.weered\.ca$/i;
const API_INTERNAL = process.env.WEERED_API_INTERNAL || "http://127.0.0.1:4000";
const TTL_MS = 60_000;
const cache = new Map<string, { id: string | null; at: number }>();

/** The lobby behind a host: its id, null when there is none, undefined when the
 *  API can't say (down or failing). Only the API's 404 means "none". */
async function lobbyFor(host: string, from: string): Promise<string | null | undefined> {
  const hit = cache.get(host);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.id;
  let id: string | null = null;
  try {
    const r = await fetch(`${API_INTERNAL}/domains/resolve?host=${encodeURIComponent(host)}`, {
      cache: "no-store",
      // Asked as the visitor, within their own allowance (lib/serverApi.ts).
      ...(from ? { headers: { "x-forwarded-for": from } } : {}),
    });
    if (r.ok) id = ((await r.json()) as any)?.lobbyId || null;
    else if (r.status !== 404) return hit ? hit.id : undefined;
  } catch {
    return hit ? hit.id : undefined;
  }
  cache.set(host, { id, at: Date.now() });
  return id;
}

/** The ECEB office's own hosts (components/useOfficeSkin.ts). */
const OFFICE_HOST = /^(office|meet)\.eastcoastemployeebenefits\.com$/i;

// One office. The old Weered room for it is no page on any of our addresses:
// the host pass (api /office/host-pass) sends office staff to the office and
// anyone else to its door. replyall.group and a place's own address still
// opened the old room until 2026-12-28.
const OLD_OFFICE = /^\/room\/mtg-eceb/;
const toOffice = (host: string) =>
  NextResponse.redirect(new URL("/api/office/host-pass", `https://${host}`), 307);

/** Reply All, the network's own name, and a firm's subdomain under it. */
const NETWORK_HOST = /^(www\.)?replyall\.group$/i;
const NETWORK_FIRM = /^(?!www\.)([a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?)\.replyall\.group$/i;
/** Reply All's own pages (app/net), served at these paths on the office's hosts. */
/** Members' pages on Reply All: a floor and everything under it, a room. */
const MEMBERS_ONLY = /^\/(?:(lobby|room)\/[^/]+|office\/?$)/;
/** A floor's booking page, open to anyone (components/office/FloorBook.tsx). */
const BOOK_PAGE = /^\/lobby\/[^/]+\/book\/?$/;
/** A site's robots.txt or sitemap, which Reply All answers with its own. */
const SEO_FILE = /^\/(robots\.txt|sitemap\.xml)$/;

/** Every page on Reply All's name but its public ones tells search engines to
 *  leave it out. robots.txt used to keep them from looking at all, so the old
 *  Weered pages they already listed could never be seen to be gone. */
export async function middleware(req: NextRequest) {
  const res = await route(req);
  // Files (the icon, robots.txt, the sitemap) aren't pages: the icon is meant
  // to show beside the results.
  // Nor is /net/...: in production a page rewritten there comes through here a
  // second time under that path, and was marked noindex itself (2026-12-17).
  const path = req.nextUrl.pathname;
  if (
    NETWORK_HOST.test(hostOf(req)) &&
    !path.includes(".") &&
    !path.startsWith("/net/") &&
    !searchable(path)
  )
    res.headers.set("X-Robots-Tag", "noindex");
  return res;
}

const hostOf = (req: NextRequest) =>
  (req.headers.get("x-forwarded-host") || req.headers.get("host") || "")
    .split(",")[0]
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, "");

async function route(req: NextRequest) {
  // This app has no server actions (test/middleware.test.ts keeps it so). A
  // request that names one is a scanner trying the holes Next's server actions
  // have had: about 200 a week were reaching the code that looks one up, and
  // filling the error log (2026-11-12). They're told there's nothing here.
  if (req.headers.has("next-action")) return new NextResponse(null, { status: 404 });
  const host = hostOf(req);
  // The icon browsers and Google ask for by name: Reply All's was Weered's W.
  if (req.nextUrl.pathname === "/favicon.ico") {
    if (!NETWORK_HOST.test(host) && !NETWORK_FIRM.test(host)) return NextResponse.next();
    const to = req.nextUrl.clone();
    to.pathname = "/brand/replyall/favicon.ico";
    to.protocol = "http:";
    return NextResponse.rewrite(to);
  }
  // Reply All's own About, Features, Pricing, Contact and policies (2026-12-01),
  // on its name and on the ECEB office's host, which is the same network: the
  // address stays /terms, the page is Reply All's. Elsewhere app/net is nobody's
  // address, so it goes to replyall.group.
  // Reply All's robots.txt and sitemap (2026-12-05): its own public pages
  // only; a firm's subdomain says keep out. Everyone else's are left alone.
  const seoFile = req.nextUrl.pathname.match(SEO_FILE);
  if (seoFile) {
    const isFirm = NETWORK_FIRM.test(host) && !host.startsWith("www.");
    if (!NETWORK_HOST.test(host) && !isFirm) return NextResponse.next();
    const to = req.nextUrl.clone();
    to.pathname = seoFile[1] === "robots.txt" ? "/replyall-robots" : "/replyall-sitemap";
    to.search = isFirm ? "?firm=1" : "";
    to.protocol = "http:";
    return NextResponse.rewrite(to);
  }
  const office = NETWORK_HOST.test(host) || OFFICE_HOST.test(host);
  const netPage = req.nextUrl.pathname.match(NET_PAGE);
  if (office && netPage && !host.startsWith("www.")) {
    // Inside this app: behind Caddy the request reads https://localhost:3000
    // (the forwarded protocol), but Next listens on plain http, and a rewrite to
    // any other origin is proxied, which failed on TLS and answered 500.
    const to = req.nextUrl.clone();
    to.pathname = `/net/${netPage[1]}`;
    to.protocol = "http:";
    return NextResponse.rewrite(to);
  }
  // A firm's public page (app/net/firms/[id]). Someone signed in who came by the
  // firm's own address (?door=1, below) wants their floor, as before.
  const firmPage = req.nextUrl.pathname.match(FIRM_PAGE);
  if (office && firmPage && !host.startsWith("www.")) {
    if (req.nextUrl.searchParams.has("door") && req.cookies.get("weered_token")?.value)
      return NextResponse.redirect(new URL(`/lobby/${firmPage[1]}`, `https://${host}`), 307);
    const to = req.nextUrl.clone();
    to.pathname = `/net/firms/${firmPage[1]}`;
    to.protocol = "http:";
    return NextResponse.rewrite(to);
  }
  const inNet = req.nextUrl.pathname.match(
    /^\/net\/(firms\/[A-Za-z0-9_-]{1,64}|[a-z]+(?:\/[a-z]+)?)\/?$/,
  );
  if (inNet && !office)
    return NextResponse.redirect(new URL(`/${inNet[1]}`, "https://replyall.group"), 308);
  // Reply All: the network on the office's code under its own name. Its root is
  // the Commons; www goes to the bare name; a firm's own subdomain
  // (ravelstone.replyall.group) opens that firm's floor there, where a member's
  // session lives. Never the Review Room's door: that stays ECEB's.
  if (NETWORK_HOST.test(host)) {
    const path = req.nextUrl.pathname;
    if (host.startsWith("www."))
      return NextResponse.redirect(
        new URL(path + req.nextUrl.search, "https://replyall.group"),
        308,
      );
    if (OLD_OFFICE.test(path)) return toOffice(host);
    // The front page for anyone not signed in (app/net/home, 2026-12-05);
    // a member goes straight to the Commons.
    if (path === "/" && !req.cookies.get("weered_token")?.value) {
      const to = req.nextUrl.clone();
      to.pathname = "/net/home";
      to.protocol = "http:";
      return NextResponse.rewrite(to);
    }
    const signedIn = !!req.cookies.get("weered_token")?.value;
    if (path === "/home" && !signedIn)
      return NextResponse.redirect(new URL("/", "https://replyall.group"), 307);
    // So is Weered's Town Square, for a member; anyone else has no such page (below).
    if (path === "/" || path === "/home" || (signedIn && path === "/lobby"))
      return NextResponse.redirect(new URL("/lobby/commons", "https://replyall.group"), 307);
    // Weered's own public pages aren't Reply All's: no such page here.
    if (!signedIn && WEERED_ONLY.test(path)) {
      const to = req.nextUrl.clone();
      to.pathname = "/net/none";
      to.search = "";
      to.protocol = "http:";
      return NextResponse.rewrite(to);
    }
    // The whole site's forum is Weered's. A member's is the Commons' (where the
    // menu's own Forum goes), or their floor's.
    if (/^\/forum\/?$/.test(path))
      return NextResponse.redirect(
        new URL("/lobby/commons?view=feed", "https://replyall.group"),
        307,
      );
    // A crew is a firm's Team here, and lives in the Team tab. An alert's link
    // (and an old one) is Weered's crew page: open the tab instead.
    if (/^\/crew(?:\/|$)/.test(path))
      return NextResponse.redirect(
        new URL("/lobby/commons?dock=crew", "https://replyall.group"),
        307,
      );
    // The Review Room's door is ECEB's, never Reply All's, even at
    // replyall.group/foyer. /foyer/welcome is where Google and LinkedIn sign-in
    // land (api officeAuth.ts arrive()): it hands the session to the page, so
    // it stays.
    if ((path === "/foyer" || path.startsWith("/foyer/")) && !path.startsWith("/foyer/welcome"))
      return NextResponse.redirect(new URL("/", "https://replyall.group"), 307);
    // Accounts only: a floor or a room, asked for without a session (a member's
    // or a guest pass's), is the sign-in door from the server, so none of the
    // floor is in the answer. A floor's booking page stays open to anyone.
    if (
      MEMBERS_ONLY.test(path) &&
      !BOOK_PAGE.test(path) &&
      !req.cookies.get("weered_token")?.value
    ) {
      const login = new URL("/login", "https://replyall.group");
      login.searchParams.set("next", path + req.nextUrl.search);
      return NextResponse.redirect(login, 307);
    }
    return NextResponse.next();
  }
  const firm = host.match(NETWORK_FIRM);
  if (firm) {
    // Its booking page keeps its name: northwind.replyall.group/book.
    const book = /^\/book\/?$/.test(req.nextUrl.pathname) ? "/book" : "";
    // Its front door is the firm's public page, when it has one on; that page
    // sends everyone else on to the floor, where they sign in.
    if (req.nextUrl.pathname === "/")
      return NextResponse.redirect(
        new URL(`/firms/${encodeURIComponent(firm[1])}?door=1`, "https://replyall.group"),
        307,
      );
    return NextResponse.redirect(
      new URL(
        `/lobby/${encodeURIComponent(firm[1])}${book}${book ? req.nextUrl.search : ""}`,
        "https://replyall.group",
      ),
      307,
    );
  }
  // The office's address is the one link a client gets, so its root is the
  // Review Room's door, or the office itself for someone signed in there,
  // before any page draws. It showed Weered's front page: the client-side
  // redirect in RootFrame never fired from "/".
  if (OFFICE_HOST.test(host)) {
    const path = req.nextUrl.pathname;
    // Someone signed in here trades their session for a host pass (api
    // /office/host-pass), which sends anyone who isn't office staff to the door.
    if (path === "/" || path === "/home") {
      const to = req.cookies.get("weered_token")?.value ? "/api/office/host-pass" : "/foyer";
      return NextResponse.redirect(new URL(to, `https://${host}`), 307);
    }
    // The public booking page (app/foyer/book; 2026-11-16): the short link
    // prospects get, office.eastcoastemployeebenefits.com/book.
    if (path === "/book" || path === "/calendar")
      return NextResponse.redirect(new URL("/foyer/book", `https://${host}`), 307);
    // A suite's own link (2026-11-29): office.eastcoastemployeebenefits.com/suite/<id>
    // is the door with that firm's suite first (app/foyer, ?suite=).
    const suite = path.match(/^\/suite\/([A-Za-z0-9_-]{1,64})\/?$/);
    if (suite)
      return NextResponse.redirect(new URL(`/foyer?suite=${suite[1]}`, `https://${host}`), 307);
    if (OLD_OFFICE.test(path)) return toOffice(host);
    return NextResponse.next();
  }
  // weered.ca, and a place's own address on it.
  if (
    OLD_OFFICE.test(req.nextUrl.pathname) &&
    (/^(www\.)?weered\.ca$/.test(host) || PLACE_HOST.test(host))
  )
    return toOffice(host);
  if (!host || (OWN_HOST.test(host) && !PLACE_HOST.test(host))) return NextResponse.next();
  const path = req.nextUrl.pathname;
  const place = PLACE_HOST.test(host);
  const id = await lobbyFor(host, visitorHop(req.headers.get("x-forwarded-for")));
  // The API can't say: a place falls through to the app rather than an error
  // page; a club's domain still serves nothing but its lobby.
  if (id === undefined) return place ? NextResponse.next() : toWeered(req);
  // Nothing behind this name: a domain that isn't live, or a <label>.weered.ca
  // that is nobody's place (the *.weered.ca certificate covers every name,
  // 2026-11-01). It goes to weered.ca, whatever the path.
  if (!id) return toWeered(req);
  // A place (<label>.weered.ca) is Weered's own: only its root, and its sign-in
  // (which wears the place's brand), are taken over.
  if (place && path !== "/" && path !== "/login") return NextResponse.next();
  // Sign-in for this lobby wears its brand (app/login ?lobby=): on a place's own
  // subdomain, or on weered.ca for a lobby's own domain, which never hosts a
  // password box.
  if (path === "/login") {
    if (place && req.nextUrl.searchParams.get("lobby")) return NextResponse.next();
    const to = new URL(place ? `https://${host}/login` : "https://weered.ca/login");
    req.nextUrl.searchParams.forEach((v, k) => to.searchParams.set(k, v));
    to.searchParams.set("lobby", id);
    if (!to.searchParams.get("next"))
      to.searchParams.set("next", `/lobby/${encodeURIComponent(id)}`);
    return NextResponse.redirect(to, 307);
  }
  // Redirect, not rewrite: the client app keys its shell and auth logic on the
  // browser path, and at "/" it took a rewritten lobby for the home page (blank
  // screen, bounce to /?next=/). The visitor stays on the club's own domain.
  if (path === "/")
    return NextResponse.redirect(
      new URL(`/lobby/${encodeURIComponent(id)}`, `https://${host}`),
      307,
    );
  const seg = path.split("/");
  let lobby = "";
  try {
    lobby = decodeURIComponent(seg[2] || "");
  } catch {}
  if ((seg[1] === "lobby" && lobby === id) || seg[1] === "room") return NextResponse.next();
  return toWeered(req);
}

/** The same path on weered.ca: sign-in, Home and everything but this lobby. */
function toWeered(req: NextRequest) {
  return NextResponse.redirect(
    new URL(req.nextUrl.pathname + req.nextUrl.search, "https://weered.ca"),
    307,
  );
}

// Every page path (not assets, files, /api or /ws). Weered's own hosts return
// at the first check, so this costs them one regex.
export const config = {
  matcher: ["/((?!_next/|api/|ws|.*\\..*).*)", "/robots.txt", "/sitemap.xml", "/favicon.ico"],
};
