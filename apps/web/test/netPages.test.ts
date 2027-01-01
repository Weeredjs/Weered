import { describe, expect, it } from "vitest";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { FIRM_PAGE, NET_PAGE, NET_TOOLS, WEERED_ONLY, searchable } from "../lib/netPages";

// Reply All's public pages are served from one list. A tool built and left off
// it was a 404 the first time, and lost its look the second (2026-12-15).
const NET = join(__dirname, "../app/net");

describe("Reply All's public pages", () => {
  it("lists every tool that's built, and nothing that isn't", () => {
    const built = readdirSync(join(NET, "tools"), { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(join(NET, "tools", d.name, "page.tsx")))
      .map((d) => d.name);
    expect([...NET_TOOLS].sort()).toEqual(built.sort());
  });

  it("serves every page in app/net but the front one, which is at /", () => {
    const pages = readdirSync(NET, { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(join(NET, d.name, "page.tsx")))
      .map((d) => d.name)
      .filter((n) => n !== "home");
    for (const p of pages) expect(NET_PAGE.test(`/${p}`), p).toBe(true);
    expect(NET_PAGE.exec("/tools/renewal/")?.[1]).toBe("tools/renewal");
    for (const p of ["/", "/lobby/commons", "/tools/other", "/aboutus", "/x/about"])
      expect(NET_PAGE.test(p), p).toBe(false);
  });

  it("lets search engines list its public pages and nothing else", () => {
    for (const p of ["/", "/about", "/tools", "/tools/hsa", "/help/floor", "/firms/ravelstone"])
      expect(searchable(p), p).toBe(true);
    for (const p of ["/login", "/lobby/commons", "/room/x1", "/verify-email", "/reset-password"])
      expect(searchable(p), p).toBe(false);
    expect(searchable("/forgot-password")).toBe(false);
  });

  it("knows Weered's own pages from its own, and from a floor or a room", () => {
    for (const p of ["/forum", "/forum/abc", "/lobby", "/about/lobby/dnd", "/alternatives/discord"])
      expect(WEERED_ONLY.test(p), p).toBe(true);
    for (const p of ["/", "/about", "/lobby/commons", "/room/x1", "/login", "/firms/a", "/privacy"])
      expect(WEERED_ONLY.test(p), p).toBe(false);
  });

  it("keeps a firm's page apart from the page that opens a floor", () => {
    expect(FIRM_PAGE.exec("/firms/shape-benefits/")?.[1]).toBe("shape-benefits");
    for (const p of ["/firm", "/firms", "/firms/", "/firms/a/b", "/firms/a.b", "/x/firms/a"])
      expect(FIRM_PAGE.test(p), p).toBe(false);
    expect(NET_PAGE.test("/firms/shape-benefits")).toBe(false);
  });
});
