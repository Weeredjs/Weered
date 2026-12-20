import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { patternIsSlow, regexAllowance } from "../../src/lib/timedRegex";
import { AI_SITE_DAILY, takeAiBudget } from "../../src/lib/aiBudget";

const src = (f: string) => readFileSync(join(__dirname, "../..", f), "utf8");

// Hardening pass 2026-12-20.
describe("member patterns can't hold the thread", () => {
  it("refuses a pattern with a repeat inside a repeat", () => {
    expect(patternIsSlow("(a+)+$", "i")).toBe(true);
    expect(patternIsSlow("(x|x)*y", "i")).toBe(true);
  });
  it("lets ordinary patterns through", () => {
    expect(patternIsSlow("\\bspam\\b", "i")).toBe(false);
    expect(patternIsSlow("free (money|crypto)", "i")).toBe(false);
    expect(patternIsSlow("^https?://", "")).toBe(false);
  });
  it("shares one allowance across every pattern on a post", () => {
    const a = regexAllowance(60, 20);
    expect(a.next()).toBe(20);
    a.spend(20);
    a.spend(20);
    expect(a.next()).toBe(20);
    a.spend(25);
    expect(a.next()).toBe(0);
  });
  it("a rule turned off for time can't simply be switched back on", () => {
    const s = src("src/routes/forum-mod.ts");
    expect(s).toMatch(/if \(old\.slow\)/);
    expect(s).toMatch(/slow: true/);
  });
});

describe("AI allowances", () => {
  it("stop the whole site at its daily total, whoever asks", () => {
    let ok = 0;
    for (let i = 0; i < AI_SITE_DAILY.appeal + 5; i++) if (takeAiBudget(`u-${i}`, "appeal")) ok++;
    expect(ok).toBe(AI_SITE_DAILY.appeal);
  });
  it("guests can't spend AI search or quiz", () => {
    const s = src("src/routes/ai.ts");
    expect((s.match(/isLobbyGuest\(u\)/g) || []).length).toBeGreaterThanOrEqual(2);
  });
});

describe("staff powers", () => {
  it("a claim is staff-only and for a lobby with no owner", () => {
    const route = src("src/routes/lobbies.ts");
    expect(route).toMatch(
      /isStaffRole\(await getGlobalRole\(u\.id\)\)\)\s*\n\s*return reply\.code\(403\)/,
    );
    const lib = src("src/lib/lobbyClaim.ts");
    expect(lib).toMatch(/where: \{ id: lobbyId, ownerId: null \}/);
    expect(lib).toMatch(/logLobbyAudit/);
  });
});

describe("paid hosts end with the plan", () => {
  it("a custom domain is served only while the owner's plan covers it", () => {
    const s = src("src/routes/lobbyDesign.ts");
    const fn = s.slice(s.indexOf("async function lobbyForHost"), s.indexOf("export default"));
    expect(fn).toMatch(/canOwnDomain\(owner\?\.tier\)/);
  });
});

describe("pictures and alerts", () => {
  it("Arsenal pictures go through the site's picture checks", () => {
    expect(src("src/routes/arsenal.ts")).toMatch(/screenUpload\(buf/);
  });
  it("message alerts carry their site", () => {
    expect(src("src/sockets/messaging.ts")).toMatch(/tag: `dm:\$\{fromId\}`,\s*\},\s*site,/);
    expect(src("src/routes/dm.ts")).toMatch(/tag: `dm:\$\{viewer\.id\}`,\s*\},\s*site,/);
    expect(src("src/lib/notifications.ts")).toMatch(/site === "ra" \? Promise\.resolve\(\)/);
  });
  it("banned members are stopped before chat, voice, Q&A, recording and close", () => {
    const s = src("src/index.ts");
    const gate = s.indexOf('/^(chat|voice|qa|rec):/.test(msg.type) || msg.type === "room:close"');
    expect(gate).toBeGreaterThan(0);
    expect(gate).toBeLessThan(s.indexOf("await handleChat(ws, msg"));
  });
});
