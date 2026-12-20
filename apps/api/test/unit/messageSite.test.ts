import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { onSite, reachesSocket, siteOf, socketSite } from "../../src/lib/messageSite";

// A conversation stays on the site it was had on (2026-12-20): Weered's
// messages never show on Reply All, nor Reply All's on Weered.
describe("which site a message belongs on", () => {
  it("reads Reply All from the page, else the host", () => {
    expect(siteOf({ headers: { origin: "https://replyall.group" } })).toBe("ra");
    expect(siteOf({ headers: { referer: "https://atlasyork.replyall.group/lobby/x" } })).toBe("ra");
    expect(siteOf({ headers: { origin: "https://office.eastcoastemployeebenefits.com" } })).toBe(
      "ra",
    );
    // A same-site GET carries no Origin; the host it came in on decides.
    expect(siteOf({ headers: { host: "replyall.group" } })).toBe("ra");
    expect(siteOf({ headers: { host: "www.replyall.group:443" } })).toBe("ra");
    expect(siteOf({ headers: { "x-forwarded-host": "meet.eastcoastemployeebenefits.com" } })).toBe(
      "ra",
    );
  });

  it("everything else is Weered", () => {
    expect(siteOf({ headers: { origin: "https://weered.ca", host: "api.weered.ca" } })).toBe(
      "weered",
    );
    expect(siteOf({ headers: { host: "ws.weered.ca" } })).toBe("weered");
    expect(siteOf({ headers: {} })).toBe("weered");
    expect(siteOf(null)).toBe("weered");
    expect(siteOf({ headers: { host: "replyall.group.evil.example" } })).toBe("weered");
    expect(siteOf({ headers: { origin: "https://notreplyall.group" } })).toBe("weered");
  });

  it("lists this site's rows and the older ones with none", () => {
    expect(onSite("ra")).toEqual({ OR: [{ site: null }, { site: "ra" }] });
  });

  it("sends a live frame only to that site's tabs", () => {
    const ra = { site: "ra" };
    const weered = { site: "weered" };
    expect(socketSite({})).toBe("weered");
    expect(reachesSocket("weered", ra)).toBe(false);
    expect(reachesSocket("ra", ra)).toBe(true);
    expect(reachesSocket("ra", weered)).toBe(false);
    expect(reachesSocket(null, ra)).toBe(true);
    expect(reachesSocket(undefined, weered)).toBe(true);
  });

  // Every place a direct message is written says which site it was sent on.
  it("every DM write records its site", () => {
    const files = [
      "src/routes/dm.ts",
      "src/sockets/messaging.ts",
      "src/lib/operatorDm.ts",
      "src/lib/notifications.ts",
      "src/routes/invites.ts",
    ];
    for (const f of files) {
      const src = readFileSync(join(__dirname, "../..", f), "utf8");
      const writes = src.match(/directMessage\.create\(\{[\s\S]*?\}\)/g) || [];
      for (const w of writes) expect(w, `${f}: ${w.slice(0, 80)}`).toMatch(/\bsite\b/);
    }
  });
});
