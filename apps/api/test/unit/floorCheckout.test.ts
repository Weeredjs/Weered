import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// A paid floor, from checkout to building and out again (2026-12-22), against a
// made-up Stripe. The first firm to close the tab after paying would have been
// billed for a floor it never got.
const stripe = {
  sessions: {} as Record<string, any>,
  subs: {} as Record<string, any>,
  charges: [] as any[],
  invoices: {} as Record<string, any>,
  disputes: [] as any[],
  asked: [] as string[],
  down: false,
};
vi.mock("../../src/lib/fetchWithTimeout", () => ({
  fetchWithTimeout: async (url: string, init: any) => {
    const path = url.replace("https://api.stripe.com/v1", "").split("?")[0];
    stripe.asked.push(`${init?.method || "GET"} ${path}`);
    if (stripe.down) throw new Error("no answer");
    const q = new URLSearchParams(init?.body || "");
    const [, kind, id, verb] = path.replace("/checkout/", "/").split("/");
    let body: any = {};
    if (kind === "subscriptions") {
      if (q.has("cancel_at_period_end"))
        stripe.subs[id].cancel_at_period_end = q.get("cancel_at_period_end") === "true";
      body = stripe.subs[id];
    } else if (kind === "charges") body = { object: "list", data: stripe.charges };
    else if (kind === "disputes") body = { object: "list", data: stripe.disputes };
    else if (kind === "invoices") body = stripe.invoices[id];
    else if (kind === "invoice_payments") {
      const pi = new URL(url).searchParams.get("payment[payment_intent]");
      body = { object: "list", data: [{ invoice: String(pi).replace("pi_", "in_") }] };
    } else if (verb === "expire") {
      const s = stripe.sessions[id];
      if (s.status === "open") s.status = "expired";
      else body = { error: { type: "invalid_request_error" } };
      body = body.error ? body : s;
    } else body = stripe.sessions[id];
    return { ok: true, json: async () => body };
  },
}));
const lobbies = new Map<string, any>();
let failCreate = false;
vi.mock("../../src/lib/prisma", () => {
  const nothing = new Proxy({}, { get: () => async () => null });
  const lobby = {
    findUnique: async ({ where }: any) => lobbies.get(where.id) || null,
    findFirst: async () => null,
    create: async ({ data }: any) => {
      if (failCreate) throw new Error("db hiccup");
      lobbies.set(data.id, data);
      return data;
    },
  };
  return {
    prisma: new Proxy({}, { get: (_t, k) => (k === "lobby" ? lobby : nothing) }),
  };
});
vi.mock("../../src/lib/lobbyAccess", () => ({
  lobbyIdFree: async (id: string) => !lobbies.has(id),
}));
const told: string[] = [];
vi.mock("../../src/lib/floorOnboarding", () => ({
  floorOpened: async () => {},
  tellUs: async (subject: string) => void told.push(subject),
}));
const noted: any[] = [];
vi.mock("../../src/lib/notifications", () => ({
  createNotification: async (n: any) => void noted.push(n),
}));

let dir = "";
let co: typeof import("../../src/lib/floorCheckout");
let ten: typeof import("../../src/lib/officeTenants");
let billing: typeof import("../../src/lib/officeFloorBilling");
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "checkout-"));
  process.env.OFFICE_FLOORS_FILE = join(dir, "floors.json");
  process.env.SBT_STRIPE_SECRET_KEY = "sk_test_made_up";
  ten = await import("../../src/lib/officeTenants");
  co = await import("../../src/lib/floorCheckout");
  billing = await import("../../src/lib/officeFloorBilling");
}, 60_000);
afterAll(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  delete process.env.OFFICE_FLOORS_FILE;
  delete process.env.SBT_STRIPE_SECRET_KEY;
});

const pend = (session: string, over: object = {}) => ({
  session,
  id: "northwind",
  name: "Northwind",
  tier: "brokerage" as const,
  plan: "month" as const,
  userId: "owner",
  at: new Date().toISOString(),
  ...over,
});
const paidSession = (over: object = {}) => ({
  id: "cs_1",
  status: "complete",
  payment_status: "paid",
  customer: "cus_1",
  subscription: "sub_1",
  metadata: { replyall_floor: "northwind" },
  ...over,
});
beforeEach(() => {
  Object.assign(stripe, {
    sessions: {},
    subs: {},
    charges: [],
    invoices: {},
    disputes: [],
    asked: [],
    down: false,
  });
  lobbies.clear();
  told.length = 0;
  noted.length = 0;
  failCreate = false;
  ten.writeTenants({ floors: [], codes: [], pending: [] });
});
const floor = () => ten.readTenants().floors[0];

describe("a paid checkout", () => {
  it("opens its floor when nobody comes back from Stripe", async () => {
    stripe.sessions.cs_1 = paidSession();
    ten.writeTenants({ floors: [], codes: [], pending: [pend("cs_1")] });
    expect(await co.settleCheckouts()).toBe(1);
    expect(lobbies.get("northwind")).toMatchObject({ ownerId: "owner" });
    expect(floor()).toMatchObject({ id: "northwind", status: "active", subscription: "sub_1" });
    expect(ten.readTenants().pending).toEqual([]);
  });

  it("opens one floor when the browser and the check arrive together", async () => {
    stripe.sessions.cs_1 = paidSession();
    ten.writeTenants({ floors: [], codes: [], pending: [pend("cs_1")] });
    const got = await Promise.all([co.finishCheckout("cs_1"), co.settleCheckouts()]);
    expect(got[0]).toEqual({ floor: "northwind" });
    expect(ten.readTenants().floors).toHaveLength(1);
    expect(await co.finishCheckout("cs_1")).toEqual({ floor: "northwind" });
  });

  it("still opens hours after the address stopped being held", async () => {
    stripe.sessions.cs_1 = paidSession();
    const at = new Date(Date.now() - 20 * 3600_000).toISOString();
    ten.writeTenants({ floors: [], codes: [], pending: [pend("cs_1", { at })] });
    expect(ten.heldByCheckout("northwind")).toBe(false);
    expect(await co.settleCheckouts()).toBe(1);
  });

  it("tells us, once, when the address went to someone else", async () => {
    stripe.sessions.cs_1 = paidSession();
    lobbies.set("northwind", { id: "northwind" });
    ten.writeTenants({ floors: [], codes: [], pending: [pend("cs_1")] });
    expect(await co.finishCheckout("cs_1")).toEqual({ error: "address" });
    await co.settleCheckouts();
    expect(told).toEqual(["Paid for a floor and didn't get it: Northwind"]);
    expect(ten.readTenants().pending[0].stuck).toBe("address");
  });

  it("is tried again after a hiccup, before it's anyone's problem", async () => {
    stripe.sessions.cs_1 = paidSession();
    ten.writeTenants({ floors: [], codes: [], pending: [pend("cs_1")] });
    failCreate = true;
    expect(await co.finishCheckout("cs_1")).toEqual({ error: "opening" });
    expect(told).toEqual([]);
    failCreate = false;
    expect(await co.settleCheckouts()).toBe(1);
  });

  it("that isn't paid opens nothing; one that ran out is let go", async () => {
    stripe.sessions.cs_1 = paidSession({ status: "open", payment_status: "unpaid" });
    stripe.sessions.cs_2 = paidSession({ status: "expired" });
    ten.writeTenants({ floors: [], codes: [], pending: [pend("cs_1"), pend("cs_2")] });
    expect(await co.settleCheckouts()).toBe(0);
    expect(ten.readTenants().pending.map((p) => p.session)).toEqual(["cs_1"]);
    expect(ten.readTenants().floors).toEqual([]);
  });
});

describe("pressing back at checkout", () => {
  it("doesn't hold the buyer off their own address, only others", () => {
    ten.writeTenants({ floors: [], codes: [], pending: [pend("cs_1")] });
    expect(ten.heldByCheckout("northwind")).toBe(true);
    expect(ten.heldByCheckout("northwind", Date.now(), "owner")).toBe(false);
    expect(ten.heldByCheckout("northwind", Date.now(), "rival")).toBe(true);
  });

  it("ends the old checkout before another starts, and finishes one that was paid", async () => {
    stripe.sessions.cs_1 = paidSession({ status: "open", payment_status: "unpaid" });
    ten.writeTenants({ floors: [], codes: [], pending: [pend("cs_1")] });
    expect(await co.dropOwnCheckouts("owner")).toBeNull();
    expect(stripe.sessions.cs_1.status).toBe("expired");
    expect(ten.readTenants().pending).toEqual([]);
    stripe.sessions.cs_2 = paidSession({ id: "cs_2" });
    ten.writeTenants({ floors: [], codes: [], pending: [pend("cs_2")] });
    expect(await co.dropOwnCheckouts("owner")).toBe("northwind");
  });
});

const tenant = (over: object = {}) => ({
  id: "northwind",
  name: "Northwind",
  tier: "brokerage" as const,
  plan: "month" as const,
  ownerId: "owner",
  status: "active" as const,
  subscription: "sub_1",
  at: "2026-12-01T00:00:00Z",
  ...over,
});

describe("closing a floor", () => {
  it("takes it out of the building and stops its renewal", async () => {
    stripe.subs.sub_1 = { id: "sub_1", status: "active", cancel_at_period_end: false };
    ten.writeTenants({ floors: [tenant()], codes: [], pending: [] });
    await co.closeFloor("northwind");
    expect(ten.activeTenantFloors()).toEqual([]);
    expect(stripe.subs.sub_1.cancel_at_period_end).toBe(true);
    expect(floor().stopBilling).toBeUndefined();
    // Restored: back in the building, and the card doesn't start again by itself.
    co.uncloseFloor("northwind");
    expect(ten.activeTenantFloors()).toHaveLength(1);
    expect(stripe.subs.sub_1.cancel_at_period_end).toBe(true);
  });

  it("keeps asking until Stripe has confirmed it", async () => {
    stripe.subs.sub_1 = { id: "sub_1", status: "active", cancel_at_period_end: false };
    ten.writeTenants({ floors: [tenant()], codes: [], pending: [] });
    stripe.down = true;
    await co.closeFloor("northwind");
    expect(floor().stopBilling).toBe(true);
    stripe.down = false;
    await co.settleCheckouts();
    expect(stripe.subs.sub_1.cancel_at_period_end).toBe(true);
    expect(floor().stopBilling).toBeUndefined();
  });

  it("asks nothing of a founding floor", async () => {
    ten.writeTenants({
      floors: [tenant({ plan: "founding", subscription: undefined })],
      codes: [],
      pending: [],
    });
    await co.closeFloor("northwind");
    expect(stripe.asked).toEqual([]);
  });
});

describe("a floor whose payment ended", () => {
  it("lapses with word to its owner and us, and comes back when it's paid again", async () => {
    lobbies.set("northwind", { id: "northwind", ownerId: "owner" });
    stripe.subs.sub_1 = { id: "sub_1", status: "unpaid" };
    ten.writeTenants({ floors: [tenant()], codes: [], pending: [] });
    await billing.checkFloorSubscriptions();
    expect(floor().status).toBe("lapsed");
    expect(noted[0]).toMatchObject({ userId: "owner", actionUrl: "/firm" });
    expect(told).toHaveLength(1);
    stripe.subs.sub_1.status = "active";
    await billing.checkFloorSubscriptions();
    expect(floor().status).toBe("active");
    expect(floor().lapsedAt).toBeUndefined();
  });

  it("reopens on a new checkout, on the same lobby", async () => {
    lobbies.set("northwind", { id: "northwind", ownerId: "owner" });
    stripe.sessions.cs_9 = paidSession({
      id: "cs_9",
      subscription: "sub_2",
      metadata: { replyall_floor: "northwind", reopen: "1" },
    });
    ten.writeTenants({
      floors: [tenant({ status: "lapsed", lapsedAt: "2026-12-20" })],
      codes: [],
      pending: [pend("cs_9", { plan: "year" })],
    });
    expect(await co.finishCheckout("cs_9")).toEqual({ floor: "northwind" });
    expect(floor()).toMatchObject({ status: "active", subscription: "sub_2", plan: "year" });
    expect(ten.readTenants().floors).toHaveLength(1);
  });
});

// Stripe's notices on that account go to Fathom, so the floors' own check asks
// whether the money went back (2026-12-22).
describe("a floor whose money went back", () => {
  /** A payment for sub_1, newest first. The new shape names no invoice. */
  const pay = (n: number, over: object = {}, sub = "sub_1") => {
    stripe.invoices[`in_${n}`] = {
      object: "invoice",
      parent: { subscription_details: { subscription: sub } },
    };
    return { id: `ch_${n}`, status: "succeeded", payment_intent: `pi_${n}`, ...over };
  };
  beforeEach(() => {
    lobbies.set("northwind", { id: "northwind", ownerId: "owner" });
    stripe.subs.sub_1 = { id: "sub_1", object: "subscription", status: "active" };
    ten.writeTenants({ floors: [tenant({ customer: "cus_1" })], codes: [], pending: [] });
  });

  it("closes, stops billing, and isn't taken for paid again", async () => {
    stripe.charges = [pay(2, { refunded: true }), pay(1)];
    await billing.checkFloorSubscriptions();
    expect(floor()).toMatchObject({ status: "lapsed", lapsedBecause: "refunded" });
    expect(told).toHaveLength(1);
    await co.stopClosedFloors();
    expect(stripe.subs.sub_1.cancel_at_period_end).toBe(true);
    await billing.checkFloorSubscriptions();
    expect(floor().status).toBe("lapsed");
  });

  it("stays for an older refund, someone else's refund, part of one, or a won dispute", async () => {
    for (const charges of [
      [pay(3), pay(2, { refunded: true })],
      [pay(5, { refunded: true }, "sub_other"), pay(4)],
      [pay(6, { refunded: false, amount_refunded: 500 })],
    ]) {
      stripe.charges = charges;
      await billing.checkFloorSubscriptions();
      expect(floor().status).toBe("active");
    }
    stripe.charges = [pay(7, { disputed: true })];
    stripe.disputes = [{ status: "won" }];
    await billing.checkFloorSubscriptions();
    expect(floor().status).toBe("active");
    stripe.disputes = [{ status: "needs_response" }];
    await billing.checkFloorSubscriptions();
    expect(floor()).toMatchObject({ status: "lapsed", lapsedBecause: "disputed" });
  });

  it("changes nothing when Stripe can't say what a payment was for", async () => {
    stripe.charges = [pay(2, { refunded: true }), pay(1, { refunded: true })];
    delete stripe.invoices.in_2;
    await billing.checkFloorSubscriptions();
    expect(floor().status).toBe("active");
  });
});

describe("a store that can't be read", () => {
  it("is never written over, and the last good read stands", async () => {
    const { writeJsonFile } = await import("../../src/lib/jsonStore");
    const f = join(dir, "broken.json");
    writeFileSync(f, '{"floors":[{"id":"a"},]}');
    expect(() => writeJsonFile(f, { floors: [] })).toThrow("store_unreadable");
    expect(readFileSync(f, "utf8")).toContain('"id":"a"');
    writeFileSync(f, "");
    writeJsonFile(f, { floors: [1] });
    expect(readFileSync(f, "utf8")).toBe('{"floors":[1]}');
  });
});
