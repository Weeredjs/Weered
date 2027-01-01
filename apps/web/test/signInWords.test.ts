import { describe, expect, it } from "vitest";
import { whyNot } from "../lib/signInWords";

// What the sign-in pages say when the API turns someone down: words, never the
// API's own code.
describe("a refusal from the sign-in routes, in words", () => {
  it("puts each code into words", () => {
    for (const [status, error] of [
      [400, "captcha_required"],
      [403, "registration_closed"],
      [429, "rate_limited"],
      [429, "something_new"],
      [500, "internal_error"],
      [400, ""],
    ] as const) {
      const said = whyNot(status, { error });
      expect(said, error).toMatch(/^[A-Z].* .*\.$/);
      expect(said).not.toContain("_");
    }
  });

  it("gives the API's own sentence where it has one", () => {
    const message = "Too many tries for this name. Wait a few minutes, or reset your password.";
    expect(whyNot(429, { error: "too_many_tries", message })).toBe(message);
    expect(whyNot(403, { error: "banned", message: "Your account has been suspended." })).toBe(
      "Your account has been suspended.",
    );
    expect(whyNot(403, { error: "This username is reserved and cannot be used." })).toBe(
      "This username is reserved and cannot be used.",
    );
  });

  it("never repeats what broke on our side", () => {
    for (const j of [null, undefined, { error: "db down now", message: "connect ECONNREFUSED" }])
      expect(whyNot(502, j)).toBe("Something went wrong on our side. Try again in a moment.");
  });

  it("says how long a place with too many tries has to wait", () => {
    const after = (retryAfterSec: unknown) => whyNot(429, { error: "rate_limited", retryAfterSec });
    expect(after(40)).toMatch(/in a minute\.$/);
    expect(after(1500)).toMatch(/in about 25 minutes\.$/);
    expect(after(3600)).toMatch(/in an hour\.$/);
    expect(after(undefined)).toMatch(/in a while\.$/);
  });

  it("speaks Reply All's words there", () => {
    expect(whyNot(409, { error: "Username already exists" }, true)).toMatch(/last name/);
    expect(whyNot(401, { error: "Invalid credentials" }, true)).toMatch(/email address works/);
    expect(whyNot(400, { error: "captcha_required" }, true)).toMatch(/LinkedIn or Google/);
    expect(whyNot(429, { error: "captcha_required", reason: "too_many" }, true)).toMatch(/hour/);
  });
});
