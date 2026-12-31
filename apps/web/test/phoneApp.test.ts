import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import {
  askApp,
  inApp,
  openAppLink,
  readReturn,
  signInOutside,
  takeSignInSecret,
} from "../lib/phoneApp";
import {
  alertsAllowed,
  dropPush,
  pushState,
  turnOffPush,
  turnOnPush,
  turnedOffHere,
} from "../lib/pushHere";

// Weered's phone app, from the page's side (lib/phoneApp.ts, lib/pushHere.ts).
const TOKEN = "ExponentPushToken[abc]";
let kept: Map<string, string>;
let phone: { permission: string; token: string | null };
let asked: [string, any][];
let calls: [string, string, any][];

beforeEach(() => {
  kept = new Map();
  asked = [];
  calls = [];
  phone = { permission: "ask", token: TOKEN };
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  });
  vi.stubGlobal("window", {
    weeredApp: {
      version: "0.3.0",
      ask: async (type: string, data: any) => {
        asked.push([type, data]);
        if (type === "alerts:on") {
          if (phone.permission === "ask") phone.permission = "granted";
          return {
            permission: phone.permission,
            token: phone.permission === "granted" ? phone.token : null,
          };
        }
        return type === "alerts:state" ? { permission: phone.permission } : { ok: true };
      },
    },
  });
  vi.stubGlobal("fetch", async (url: string, init: any) => {
    calls.push([init.method, url.replace(/^https?:\/\/[^/]+/, ""), JSON.parse(init.body)]);
    return new Response("{}");
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("alerts in the phone app", () => {
  it("go to the phone, are kept by the server, and stop there", async () => {
    expect(await pushState()).toBe("off");
    expect(await turnOnPush()).toBe(true);
    expect(calls).toEqual([["POST", "/push/expo-register", { token: TOKEN, platform: "android" }]]);
    expect(await pushState()).toBe("on");
    expect(await alertsAllowed()).toBe(true);
    await dropPush();
    expect(calls[1][0]).toBe("DELETE");
    expect(calls[1][2].token).toBe(TOKEN);
    expect(await pushState()).toBe("off");
  });

  it("aren't on when the phone says no, or the server doesn't keep them", async () => {
    phone.permission = "denied";
    expect(await turnOnPush()).toBe(false);
    expect(await pushState()).toBe("blocked");
    expect(calls).toEqual([]);
    phone.permission = "granted";
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 401 }));
    expect(await turnOnPush()).toBe(false);
    expect(await pushState()).toBe("off");
  });

  it("never ask by themselves, and stay off once turned off", async () => {
    expect(await turnOnPush(true)).toBe(false);
    expect(asked.some(([t]) => t === "alerts:on")).toBe(false);
    await turnOnPush();
    expect(await turnOnPush(true)).toBe(true);
    await turnOffPush();
    expect(turnedOffHere()).toBe(true);
    expect(await turnOnPush(true)).toBe(false);
  });
});

describe("signing in from the phone app", () => {
  it("sends only the secret's hash out, and gives the secret back once", async () => {
    expect(await signInOutside("https://api.weered.ca", "google")).toBe(true);
    const url = new URL(asked[0][1].url);
    expect(asked[0][0]).toBe("browser");
    expect(url.pathname).toBe("/auth/google");
    const secret = takeSignInSecret();
    expect(url.searchParams.get("app")).toBe(
      createHash("sha256").update(secret).digest("base64url"),
    );
    expect(url.href).not.toContain(secret);
    expect(takeSignInSecret()).toBe("");
  });

  it("forgets the secret after a quarter of an hour", async () => {
    await signInOutside("https://api.weered.ca", "discord");
    expect(takeSignInSecret(Date.now() + 16 * 60_000)).toBe("");
  });

  it("reads what came back, and opens Weered's app and no other", () => {
    const code = "a".repeat(43);
    expect(readReturn(`#code=${code}`)).toEqual({ code });
    expect(readReturn("#error=oauth_state")).toEqual({ error: "oauth_state", appeal: "" });
    for (const no of ["", "#", "#code=x", "#code=<script>aaaaaaaaaaaaaaaaaaaa", "#error=A%20b"])
      expect(readReturn(no), no).toBeNull();
    expect(openAppLink({ code })).toBe(
      `intent://signed-in?code=${code}#Intent;scheme=weered;package=ca.weered.app;end`,
    );
  });
});

describe("in a browser", () => {
  it("there is no app, and nothing waits for one", async () => {
    vi.stubGlobal("window", {});
    expect(inApp()).toBe(false);
    expect(await askApp("call", { on: true })).toBeNull();
  });

  it("an app that never answers isn't waited on for good", async () => {
    vi.stubGlobal("window", { weeredApp: { version: "1", ask: () => new Promise(() => {}) } });
    expect(await askApp("alerts:state", {}, 20)).toBeNull();
  });
});
