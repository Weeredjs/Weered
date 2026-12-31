import { describe, expect, it } from "vitest";
import { bearerToken } from "../../src/lib/sessionToken";
import { readCookieToken } from "../../src/lib/authCookie";

// The guest/host fence and every route must read a token the same way, or a
// token the fence can't verify slips past it and a route accepts it
// (hardening 2026-12-11).
describe("one way to read a token", () => {
  it("trims, takes Bearer off, and trims again", () => {
    expect(bearerToken("Bearer abc")).toBe("abc");
    expect(bearerToken("Bearer abc ")).toBe("abc");
    expect(bearerToken("  bearer\tabc\n")).toBe("abc");
    expect(bearerToken("abc ")).toBe("abc");
    expect(bearerToken(undefined)).toBe("");
  });

  it("leaves no encoded whitespace on a cookie's token", () => {
    for (const tail of ["%20", "%0A", "%09", "%C2%A0"]) {
      const req = { headers: { cookie: `a=1; weered_token=abc${tail}; b=2` } };
      expect(readCookieToken(req)).toBe("abc");
    }
  });

  it("treats a cookie it can't decode as no token", () => {
    expect(readCookieToken({ headers: { cookie: "weered_token=%E0%A4%A" } })).toBeNull();
  });
});
