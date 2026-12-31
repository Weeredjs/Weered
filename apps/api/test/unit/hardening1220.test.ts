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
      /isStaffRole\(roleHere\(await getGlobalRole\(u\.id\), u\.id, lobbyId\)\)\)\s*\n\s*return reply\.code\(403\)/,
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

describe("the lows (2026-12-20)", () => {
  it("a draft event is hidden from anyone who can't see drafts", () => {
    const s = src("src/routes/events.ts");
    expect(s).toMatch(/if \(event\.status !== "PUBLISHED"\)/);
  });
  it("only the office closes, clears, renames or deletes from its rooms", async () => {
    const { officeKeeps } = await import("../../src/lib/officeKeeps");
    process.env.OFFICE_HOST_USER_IDS = "host-1";
    expect(officeKeeps("mtg-eceb-office", "staff-9", "STAFF")).toBe(true);
    expect(officeKeeps("mtg-eceb-office", "host-1", "USER")).toBe(false);
    expect(officeKeeps("mtg-eceb-office", "god-1", "GOD")).toBe(false);
    expect(officeKeeps("some-room", "staff-9", "STAFF")).toBe(false);
    expect((src("src/routes/staff.ts").match(/floorKeeps\(/g) || []).length).toBe(5);
    expect(src("src/index.ts")).toMatch(/isModOrOwner: cGate \? \(\) => false : isModOrOwner/);
  });
  it("a founding code is taken before its floor is made", () => {
    const s = src("src/routes/officeFloorBuy.ts");
    expect(s).toMatch(/const code = takeCode\(b\.code, u\.id, id\)/);
    expect(s).toMatch(/giveBackCode\(code\.code\)/);
  });
  it("friends aren't told about private or Reply All rooms", async () => {
    const { roomKeptFromFriends } = await import("../../src/lib/roomState");
    expect(roomKeptFromFriends("abc", { locked: true })).toBe(true);
    expect(roomKeptFromFriends("abc", { minLevel: 3 })).toBe(true);
    expect(roomKeptFromFriends("mtg-eceb-office", {})).toBe(true);
    expect(roomKeptFromFriends("abc", { locked: false, lobbyId: null })).toBe(false);
  });
  it("a deleted account leaves every firm's list", async () => {
    const { mkdtempSync, writeFileSync, readFileSync: rf } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { forgetPerson } = await import("../../src/lib/floorAffiliation");
    const file = join(mkdtempSync(join(tmpdir(), "aff-")), "aff.json");
    writeFileSync(
      file,
      JSON.stringify({
        floors: {
          f1: {
            domains: [],
            people: {
              u1: { status: "approved", via: "owner", name: "A", email: "a@x.ca", at: "" },
              u2: { status: "approved", via: "owner", name: "B", at: "" },
            },
          },
        },
      }),
    );
    expect(forgetPerson("u1", file)).toBe(true);
    const after = JSON.parse(rf(file, "utf8"));
    expect(after.floors.f1.people.u1).toBeUndefined();
    expect(after.floors.f1.people.u2).toBeDefined();
  });
  it("a message can be reported only by someone who could see it", () => {
    const s = src("src/routes/social.ts");
    expect(s).toMatch(/dm\.fromId === u\.id \|\| dm\.toId === u\.id/);
    expect(s).toMatch(/mayReadRoom\(m\.roomId, u\.id\)/);
    expect(s).toMatch(/crewId_userId: \{ crewId: cm\.crewId, userId: u\.id \}/);
  });
  it("a banned member's change in the lobby is refused", async () => {
    const { lobbyBanGate } = await import("../../src/lib/lobbyBanGate");
    const gate = lobbyBanGate(() => ({ id: "u1" }));
    const sent: any[] = [];
    const reply = { code: () => ({ send: (b: any) => sent.push(b) }) };
    await gate({ method: "GET", params: { lobbyId: "L" }, headers: {} }, reply);
    await gate({ method: "POST", params: {}, body: {}, headers: {} }, reply);
    expect(sent.length).toBe(0);
    for (const f of ["lfg", "tournaments", "challenges", "events", "lobbyExtras", "chess"])
      expect(src(`src/routes/${f}.ts`)).toMatch(/app\.addHook\(\s*"preHandler",\s*lobbyBanGate/);
  });
  it("a socket's frames are counted and weighed before they are read", () => {
    const s = src("src/index.ts");
    const read = s.indexOf("const msg = safeJson(raw);");
    expect(read).toBeGreaterThan(0);
    for (const first of ['withinBudget(ws, "all", 200, 10_000)', "frameFits(ws, "]) {
      expect(s.indexOf(first), first).toBeGreaterThan(0);
      expect(s.indexOf(first), first).toBeLessThan(read);
    }
    expect(src("src/sockets/tradingWs.ts")).toMatch(
      /if \(!text\.includes\('"trading:'\)\) return;/,
    );
  });
  it("outside-key proxies are limited, checked and cached", () => {
    expect(src("src/routes/trading.ts")).toMatch(/\^\[A-Z0-9\]\{2,20\}\$/);
    expect((src("src/routes/league.ts").match(/rateLimit/g) || []).length).toBeGreaterThanOrEqual(
      3,
    );
    expect((src("src/routes/pubg.ts").match(/rateLimit/g) || []).length).toBeGreaterThanOrEqual(3);
    expect((src("src/routes/startgg.ts").match(/rateLimit/g) || []).length).toBeGreaterThanOrEqual(
      2,
    );
    expect(src("src/routes/news.ts")).toMatch(/fetchSafe\(/);
  });
  it("office stores are written whole", () => {
    for (const f of ["src/routes/office.ts", "src/lib/officeBoard.ts"])
      expect(src(f)).not.toMatch(/writeFileSync\(/);
  });
  it("lobby pictures have a daily count", async () => {
    const { takeUpload } = await import("../../src/lib/diskRoom");
    let ok = 0;
    for (let i = 0; i < 25; i++) if (takeUpload("u-pic", "symbol", 20)) ok++;
    expect(ok).toBe(20);
  });
});
