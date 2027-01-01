import { describe, it, expect } from "vitest";
import {
  loginFailed,
  loginPaused,
  loginSucceeded,
  LOGIN_FAILS_ALL,
  LOGIN_FAILS_MAX,
} from "../../src/lib/loginGuard";

// Guessing one account's password from many addresses (red team 2026-11-01, finding 25).
describe("password guesses per name", () => {
  const t = Date.now();
  const miss = (name: string, from: string, times: number) => {
    for (let i = 0; i < times; i++) loginFailed(name, from, t);
  };

  it("pauses an address's tries at a name after ten, for the window only", () => {
    miss("victim", "a", LOGIN_FAILS_MAX - 1);
    expect(loginPaused("victim", "a", t)).toBe(false);
    miss("victim", "a", 1);
    expect(loginPaused("victim", "a", t)).toBe(true);
    expect(loginPaused("someone-else", "a", t)).toBe(false);
    expect(loginPaused("victim", "a", t + 16 * 60_000)).toBe(false);
  });

  it("a stranger's wrong tries don't keep the member out", () => {
    miss("member", "stranger", LOGIN_FAILS_MAX);
    expect(loginPaused("member", "stranger", t)).toBe(true);
    expect(loginPaused("member", "home", t)).toBe(false);
  });

  it("thirty from everywhere pause the name for everyone", () => {
    for (let i = 0; i < LOGIN_FAILS_ALL; i++) {
      expect(loginPaused("many", "home", t)).toBe(false);
      miss("many", `address-${i}`, 1);
    }
    expect(loginPaused("many", "home", t)).toBe(true);
  });

  it("clears on a right password", () => {
    miss("me", "a", LOGIN_FAILS_MAX);
    loginSucceeded("me");
    miss("me", "a", LOGIN_FAILS_MAX - 1);
    expect(loginPaused("me", "a", t)).toBe(false);
  });

  it("a name alone has one count (a lobby's password)", () => {
    for (let i = 0; i < LOGIN_FAILS_MAX; i++) loginFailed("lobby:person");
    expect(loginPaused("lobby:person")).toBe(true);
  });
});
