// Reply All's own public pages (app/net), at the short addresses its hosts
// serve them on. One list for everything that asks: the middleware that serves
// them, the frame that steps aside for them (components/RootFrame.tsx) and the
// sitemap. There were two; a tool added to one only was framed as a page of the
// app in the browser, and lost its own look (2026-12-15).
export const NET_TOOLS = ["renewal", "quote", "appeal", "paycheque", "hsa"] as const;

const PAGES = [
  "about",
  "features",
  "pricing",
  "contact",
  "terms",
  "privacy",
  "guidelines",
  "firm",
  "help/floor",
  "tools",
  ...NET_TOOLS.map((t) => `tools/${t}`),
  "verify-email",
  "forgot-password",
  "reset-password",
];

/** A firm's public page, its floor in the first group (app/net/firms/[id]). */
export const FIRM_PAGE = /^\/firms\/([A-Za-z0-9_-]{1,64})\/?$/;

/** One of those pages, its name in the first group. */
export const NET_PAGE = new RegExp(`^/(${PAGES.join("|")})/?$`);

/** An account's own pages (an email link, a lost password): served, and nobody's
 *  search result. */
const FROM_MAIL = /^\/(verify-email|forgot-password|reset-password)\/?$/;

/** A page of Reply All's that search engines may list. Everything else on its
 *  name is answered "noindex" (middleware.ts). */
export const searchable = (path: string) =>
  path === "/" || FIRM_PAGE.test(path) || (NET_PAGE.test(path) && !FROM_MAIL.test(path));

/** Weered's own public pages. The two share one app, so Reply All answered
 *  these too, and Google listed a few under its name (2026-12-17: an anime
 *  lobby, the forum, MLB). To someone with no session there they don't exist. */
export const WEERED_ONLY =
  /^\/(?:about\/lobby|alternativas|alternatives|apply|ban-court|blog|compare|desktop|explore|forum|gamerlaunch|lfg|map|media-policy|mods|newworld|play|premium|private|requests|safety|store|subscribe|tournaments|why-not-discord|windrose)(?:\/|$)|^\/lobby\/?$/;
