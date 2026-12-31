import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify from "fastify";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// A firm cancels its own floor (2026-12-15). Stripe is asked to end it when
// what's paid runs out; only the floor's owner can ask.
const asked: { url: string; method: string; body: string }[] = [];
let sub: Record<string, unknown> = {};
let down = false;
vi.mock("../../src/lib/fetchWithTimeout", () => ({
  fetchWithTimeout: async (url: string, init: any) => {
    asked.push({ url, method: init.method, body: String(init.body || "") });
    if (down) throw new Error("no answer");
    const q = new URLSearchParams(init.body || "");
    if (q.has("cancel_at_period_end"))
      sub = { ...sub, cancel_at_period_end: q.get("cancel_at_period_end") === "true" };
    return { ok: true, json: async () => sub };
  },
}));
vi.mock("../../src/lib/prisma", () => ({
  prisma: { lobby: { findUnique: async () => ({ ownerId: "owner" }) } },
}));

const END = Date.parse("2027-01-15T00:00:00Z") / 1000;
const floor = (p: object) => ({
  id: "northwind",
  name: "Northwind",
  tier: "brokerage",
  plan: "month",
  ownerId: "owner",
  status: "active",
  subscription: "sub_1",
  at: "2026-12-15T00:00:00Z",
  ...p,
});

describe("a firm's own plan", () => {
  let dir = "";
  let routes: typeof import("../../src/routes/officeFloorBuy").default;
  let writeTenants: typeof import("../../src/lib/officeTenants").writeTenants;
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "plan-"));
    process.env.OFFICE_FLOORS_FILE = join(dir, "floors.json");
    process.env.SBT_STRIPE_SECRET_KEY = "sk_test_made_up";
    routes = (await import("../../src/routes/officeFloorBuy")).default;
    ({ writeTenants } = await import("../../src/lib/officeTenants"));
  }, 60_000);
  beforeEach(() => {
    asked.length = 0;
    down = false;
    sub = {
      id: "sub_1",
      cancel_at_period_end: false,
      items: { data: [{ current_period_end: END }] },
    };
  });
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    delete process.env.OFFICE_FLOORS_FILE;
    delete process.env.SBT_STRIPE_SECRET_KEY;
  });
  const app = async (f: object, who: string | null) => {
    writeTenants({ floors: [f as any], codes: [], pending: [] });
    const a = Fastify();
    await a.register(routes, {
      authFromHeader: () => (who ? { id: who } : null),
      shortRoomId: () => "x",
    });
    return (method: "GET" | "POST", payload?: object) =>
      a.inject({ method, url: "/office/floors/northwind/plan", payload });
  };

  it("cancels at the end of what's paid, and can be kept again", async () => {
    const go = await app(floor({}), "owner");
    expect((await go("GET")).json()).toEqual({
      ok: true,
      plan: "month",
      renewsAt: "2027-01-15T00:00:00.000Z",
      endsAt: null,
    });
    const off = (await go("POST", { cancel: true })).json();
    expect(off).toMatchObject({ endsAt: "2027-01-15T00:00:00.000Z", renewsAt: null });
    expect(asked.at(-1)).toMatchObject({
      url: "https://api.stripe.com/v1/subscriptions/sub_1",
      method: "POST",
      body: "cancel_at_period_end=true",
    });
    expect((await go("POST", { cancel: false })).json()).toMatchObject({ endsAt: null });
  });

  it("is the owner's alone", async () => {
    for (const who of ["someone", null]) {
      const go = await app(floor({}), who);
      expect((await go("GET")).statusCode).toBe(404);
      expect((await go("POST", { cancel: true })).statusCode).toBe(404);
    }
    expect(asked).toHaveLength(0);
  });

  it("has nothing to cancel on a founding floor", async () => {
    const go = await app(
      floor({ plan: "founding", subscription: undefined, freeUntil: "2027-12-07T00:00:00Z" }),
      "owner",
    );
    expect((await go("GET")).json()).toMatchObject({
      plan: "founding",
      freeUntil: "2027-12-07T00:00:00Z",
    });
    expect((await go("POST", { cancel: true })).statusCode).toBe(400);
    expect(asked).toHaveLength(0);
  });

  it("says nothing has changed when Stripe doesn't answer", async () => {
    down = true;
    const go = await app(floor({}), "owner");
    const r = await go("POST", { cancel: true });
    expect(r.statusCode).toBe(502);
    expect(r.json().message).toContain("Nothing has changed");
  });

  it("refuses anything but a plain yes or no", async () => {
    const go = await app(floor({}), "owner");
    expect((await go("POST", { cancel: "true" })).statusCode).toBe(400);
    expect((await go("POST", {})).statusCode).toBe(400);
    expect(asked).toHaveLength(0);
  });
});
