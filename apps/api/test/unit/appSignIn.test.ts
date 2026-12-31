import { describe, it, expect } from "vitest";
import { createHash, randomBytes } from "node:crypto";
import { appChallenge, backToApp, codeForApp, redeemAppCode } from "../../src/lib/appSignIn";

// The phone app's one-time sign-in code (lib/appSignIn.ts).
const secret = () => randomBytes(32).toString("base64url");
const hash = (v: string) => createHash("sha256").update(v).digest("base64url");
const who = { userId: "u1", isNew: false };

describe("signing in to the phone app", () => {
  it("gives the account to the app that started it, once", () => {
    const mine = secret();
    const code = codeForApp(who, hash(mine));
    expect(redeemAppCode(code, mine)).toEqual(who);
    expect(redeemAppCode(code, mine)).toBeNull();
  });

  it("is no use to anyone else who sees the code, and one wrong try spends it", () => {
    const mine = secret();
    const code = codeForApp(who, hash(mine));
    expect(redeemAppCode(code, secret())).toBeNull();
    expect(redeemAppCode(code, mine)).toBeNull();
  });

  it("runs out after two minutes", () => {
    const mine = secret();
    const at = 1_000_000;
    const late = codeForApp(who, hash(mine), at);
    expect(redeemAppCode(late, mine, at + 121_000)).toBeNull();
    const soon = codeForApp(who, hash(mine), at);
    expect(redeemAppCode(soon, mine, at + 119_000)).toEqual(who);
  });

  it("refuses anything that isn't a code or a secret", () => {
    for (const bad of [undefined, null, 5, {}, [], "", "x".repeat(5000)])
      expect(redeemAppCode(bad, bad)).toBeNull();
  });

  it("only takes a real hash for the app's", () => {
    expect(appChallenge(hash("x"))).toBe(hash("x"));
    for (const bad of [undefined, "", "short", hash("x") + "a", hash("x").slice(1) + "/", ["a"]])
      expect(appChallenge(bad)).toBeNull();
  });

  it("carries things back after the #, never in the part servers log", () => {
    const u = new URL(backToApp("https://weered.ca", { error: "a b", appeal: "x&y" }));
    expect(u.search).toBe("");
    expect(u.pathname).toBe("/auth/app");
    const p = new URLSearchParams(u.hash.slice(1));
    expect([p.get("error"), p.get("appeal")]).toEqual(["a b", "x&y"]);
  });
});
