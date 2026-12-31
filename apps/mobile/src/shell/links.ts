// Where an address goes, for the phone app: into the app's own window, to the
// phone's browser, or nowhere. No React Native in here, so the site's tests
// check it (apps/web/test/phoneLinks.test.ts).

export const SITE = "https://weered.ca";
export const START_PATH = "/home";

/** Weered's own site. Reply All, a firm's own domain and the rest open in the
 *  phone's browser, where the address bar says whose they are. */
export function isOurs(url: string): boolean {
  const u = parse(url);
  return !!u && u.protocol === "https:" && /^(www\.)?weered\.ca$/.test(u.hostname);
}

/** Our API: a file kept behind the sign-in, or the way out to link an account. */
export function isApi(url: string): boolean {
  const u = parse(url);
  return !!u && u.protocol === "https:" && u.hostname === "api.weered.ca";
}

/** A page of ours the app's window can show: not a file, and not the API's. */
export function staysInside(url: string): boolean {
  return isOurs(url) && !looksLikeFile(url);
}

function looksLikeFile(url: string): boolean {
  const path = parse(url)?.pathname || "";
  return /\.(zip|pdf|apk|exe|msi|csv|xlsx?|docx?|png|jpe?g|gif|webp|avif|mp4|webm|mp3|wav|txt|json|ics)$/i.test(
    path,
  );
}

/** Links that open another app on purpose. Anything else that isn't a web page
 *  goes nowhere: a page, or an ad inside one, can't start apps on the phone. */
export function opensAnotherApp(url: string): boolean {
  return /^(mailto|tel|sms|geo|market|steam|discord|spotify|twitch|whatsapp):/i.test(url);
}

/**
 * The page for a link that opened the app, or null when it isn't one of ours.
 *   https://weered.ca/lobby/x     a link tapped anywhere on the phone
 *   weered://lobby/x              the same, from the desktop app's kind of link
 *   weered://signed-in?code=...   back from signing in in the browser
 */
export function pageForLink(url: string): string | null {
  if (/^https?:/i.test(url)) {
    const u = parse(url);
    return u && isOurs(url) ? u.pathname + u.search + u.hash : null;
  }
  const m = /^weered:\/*([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(url);
  if (!m) return null;
  const path = m[1].replace(/\/+$/, "");
  // The code goes after the #, so it's in no server's log.
  if (path === "signed-in") return `/auth/app#${(m[2] || "").slice(1)}`;
  if (!path) return START_PATH;
  // Always a path on the site: "//evil.com" would be another site's address.
  return `/${path}${m[2] || ""}${m[3] || ""}`;
}

/** A path, or an address of ours, as the full address. Anything else is Home. */
export function toSite(pathOrUrl: string): string {
  if (isOurs(pathOrUrl)) return pathOrUrl;
  if (/^\/(?![/\\])/.test(pathOrUrl)) return SITE + pathOrUrl;
  return SITE + START_PATH;
}

function parse(url: string): URL | null {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}
