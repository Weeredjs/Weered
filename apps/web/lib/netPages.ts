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
  "reset-password",
];

/** One of those pages, its name in the first group. */
export const NET_PAGE = new RegExp(`^/(${PAGES.join("|")})/?$`);
