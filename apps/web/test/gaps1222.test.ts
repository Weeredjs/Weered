import { afterEach, describe, expect, it, vi } from "vitest";

const said: string[] = [];
vi.mock("../lib/toast", () => ({ weeredToast: { error: (m: string) => said.push(m) } }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "10.0.0.1, 203.0.113.9" }),
}));
import { askApi } from "../lib/serverApi";
import { CHAT_MAX, asFrame, fits } from "../lib/messageLimits";
import { mayPin } from "../components/chat/PinsBar";

// Hardening 2026-12-22: what this server asks the API for, and what one
// message takes.
afterEach(() => {
  vi.unstubAllGlobals();
  said.length = 0;
});

describe("the API, asked by this server", () => {
  const answering = (status: number | "down", body: any = {}) => {
    const asked: any[] = [];
    vi.stubGlobal("fetch", async (url: string, init: any) => {
      asked.push([url, init]);
      if (status === "down") throw new Error("refused");
      return new Response(JSON.stringify(body), { status });
    });
    return asked;
  };

  it("is asked as the visitor our own proxy saw", async () => {
    const asked = answering(200, { ok: true });
    expect(await askApi("/x")).toEqual({ got: { ok: true } });
    expect(asked[0][1].headers).toEqual({ "x-forwarded-for": "203.0.113.9" });
  });

  it("is never taken to mean there's no such page because it was busy", async () => {
    for (const busy of [429, 500, 502, 503, "down"] as const) {
      answering(busy);
      expect(await askApi("/x"), String(busy)).toBe("unsaid");
    }
    for (const no of [404, 403, 410]) {
      answering(no);
      expect(await askApi("/x"), String(no)).toBe("none");
    }
  });
});

describe("one message", () => {
  it("is measured before it's sent, and says how long it is", () => {
    expect(fits("a".repeat(CHAT_MAX), CHAT_MAX)).toBe(true);
    expect(said).toEqual([]);
    expect(fits("a".repeat(CHAT_MAX + 1), CHAT_MAX)).toBe(false);
    expect(said[0]).toContain("4,001");
  });

  it("never goes to the socket at a size that would close it", () => {
    expect(asFrame({ type: "chat:send", body: "hi" })).toBe('{"type":"chat:send","body":"hi"}');
    expect(asFrame({ body: "a".repeat(300_000) })).toBe(null);
    expect(said).toHaveLength(1);
  });
});

describe("who can take a pin off", () => {
  it("is staff, the room's owner and its moderators", () => {
    const meta = { ownerId: "o", mods: ["m"] };
    for (const [me, may] of [
      [{ id: "o" }, true],
      [{ id: "m" }, true],
      [{ id: "s", globalRole: "STAFF" }, true],
      [{ id: "x" }, false],
      [null, false],
    ] as const)
      expect(mayPin(me, meta)).toBe(may);
    expect(mayPin({}, {})).toBe(false);
  });
});
