import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { guestMayCall, guestMaySend, hostMayCall } from "../../src/lib/guestAllow";

// Guest deny-by-default (index.ts). The office board joined the list on
// 2026-11-12, after an end-to-end run on prod found visitors stopped at
// guest_forbidden with an empty board.
describe("what a guest token may call", () => {
  it("reaches the meeting's own routes and the office board", () => {
    for (const p of ["/auth/ws-ticket", "/voice/token", "/office/board"])
      expect(guestMayCall("GET", p, false)).toBe(true);
    expect(guestMayCall("POST", "/office/board", false)).toBe(true);
    expect(guestMayCall("DELETE", "/office/board/n_0a1b2c3d4e5f", false)).toBe(true);
  });

  it("is refused everywhere else", () => {
    for (const [m, p] of [
      ["GET", "/office/waiting"],
      ["POST", "/office/set"],
      ["GET", "/office/control"],
      ["GET", "/office/board/n_abc"],
      ["DELETE", "/office/board/../set"],
      ["DELETE", "/office/board/"],
      ["GET", "/profile/me"],
    ] as const)
      expect(guestMayCall(m, p, false)).toBe(false);
  });

  it("may ring, ask for a call, book or RSVP and take it back, and nothing else there", () => {
    for (const p of [
      "/floors/ravelstone/calls",
      "/floors/ravelstone/calendar/book",
      "/floors/calendar/cancel",
      "/events/ev1/rsvp",
      "/events/rsvp/cancel",
      "/lobbies/ravelstone/ring",
    ])
      expect(guestMayCall("POST", p, false), p).toBe(true);
    for (const [m, p] of [
      ["DELETE", "/floors/ravelstone/calls"],
      ["GET", "/lobbies/ravelstone/ring"],
      ["POST", "/lobbies/ravelstone/ring/all"],
      ["POST", "/lobbies/ravelstone/members"],
      ["POST", "/events/ev1/invite"],
      ["POST", "/events/ev1"],
      ["DELETE", "/events/ev1/rsvp"],
      ["POST", "/floors/ravelstone/calls/offer"],
      ["POST", "/floors/ravelstone/calls/abc"],
      ["DELETE", "/floors/ravelstone/calls/abc"],
      ["POST", "/floors/ravelstone/calendar/settings"],
      ["DELETE", "/floors/ravelstone/calendar/booking/abc"],
      ["POST", "/floors/a/b/calls"],
    ] as const)
      expect(guestMayCall(m, p, false), `${m} ${p}`).toBe(false);
  });

  it("lets a lobby's guest read that lobby (GET), as before", () => {
    expect(guestMayCall("GET", "/lobbies/destiny2", true)).toBe(true);
  });
});

describe("what a guest may send over the live connection", () => {
  it("comes and goes, and reads the lists, from anywhere", () => {
    for (const t of ["presence:join", "presence:leave", "presence:idle", "rooms:list"])
      expect(guestMaySend(t, "", null), t).toBe(true);
  });

  it("talks in the room they're in, and asks whether it's being recorded", () => {
    for (const t of ["chat:send", "voice:raise", "qa:ask", "reaction:toggle", "rec:get"]) {
      expect(guestMaySend(t, "r1", "r1"), t).toBe(true);
      expect(guestMaySend(t, "", "r1"), t).toBe(true);
      // another room, or still at the door
      expect(guestMaySend(t, "r2", "r1"), t).toBe(false);
      expect(guestMaySend(t, "r1", null), t).toBe(false);
    }
  });

  it("runs nothing", () => {
    for (const t of ["rec:start", "rec:stop", "room:admit", "room:lock", "module:set", "dm:send"])
      expect(guestMaySend(t, "r1", "r1"), t).toBe(false);
  });
});

// A host pass (the office's advisor link) is fenced the same way: the office's
// own routes, and the ones that let it into a room and out (2026-11-13).
describe("what a host pass may call", () => {
  it("reaches the office and the room", () => {
    for (const p of [
      "/office/set",
      "/office/waiting",
      "/office/board",
      "/office/board/n_0a1b2c3d4e5f",
      "/office/status",
      "/auth/ws-ticket",
      "/auth/logout",
      "/voice/token",
    ])
      expect(hostMayCall(p), p).toBe(true);
  });

  it("is refused everywhere else", () => {
    for (const p of [
      "/profile/me",
      "/lobbies",
      "/lobbies/destiny2/admin/branding",
      "/chat/upload",
      "/forum/posts",
      "/staff/users",
      "/officex",
      "/office",
      "/auth/login",
      "/",
    ])
      expect(hostMayCall(p), p).toBe(false);
  });

  it("covers every address the office pages call", () => {
    // The office pages (apps/web/app/foyer) call the API as `${API}/...`. Each
    // of those is one a host pass may call, or the visitor's own sign-in.
    const foyer = join(__dirname, "..", "..", "..", "web", "app", "foyer");
    const called = new Set<string>();
    for (const name of readdirSync(foyer)) {
      if (!name.endsWith(".tsx")) continue;
      const text = readFileSync(join(foyer, name), "utf8");
      for (const m of text.matchAll(/\$\{API\}(\/[a-zA-Z/_-]+)/g)) called.add(m[1]);
    }
    expect(called.size).toBeGreaterThan(10);
    // Called with no pass at all: a visitor giving a name, and a visitor
    // signing in as a member with LinkedIn or Google (routes/officeAuth.ts).
    const VISITOR_SIGN_IN = new Set(["/auth/guest", "/auth/linkedin", "/auth/office/google"]);
    const shut = [...called].filter((p) => !VISITOR_SIGN_IN.has(p) && !hostMayCall(p));
    expect(shut).toEqual([]);
  });
});
