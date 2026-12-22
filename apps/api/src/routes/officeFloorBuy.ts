// Opening a firm's own floor on Reply All (James 2026-12-04): "the lobby
// builder but with the $100 gate at the end with a warning it isn't free at
// the beginning". $100 a month or $1,000 a year, paid to Scotia Blue's Stripe
// (SBT_STRIPE_SECRET_KEY, the same account Fathom bills through); a founding
// firm's code (lib/officeTenants.ts) opens one free.
//
//   GET  /office/floors/address   is this address free for a floor?
//   POST /office/floors/open      a code opens the floor now; otherwise a checkout
//   GET  /office/floors/finish    back from Stripe: the payment is checked with
//                                 Stripe itself, then the floor opens. It opens
//                                 without them too (lib/floorCheckout.ts)
//   GET  /office/floors/closed    the caller's lapsed floors
//   POST /office/floors/:id/reopen  its owner: a lapsed floor, paid for again
//   GET  /office/floors/:id/plan  its owner: what it costs, and until when
//   POST /office/floors/:id/plan  its owner: cancel at the end of what's paid, or keep it
//
// Every price is sent inside the checkout, so nothing is set up in Stripe's
// dashboard; nothing is charged unless the firm completes the checkout.
import { INDUSTRIES, industryOf } from "../lib/industries";
import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma";
import { log } from "../lib/logger";
import {
  CHECKOUT_MINUTES,
  dropOwnCheckouts,
  finishCheckout,
  floorPayments,
  floorStripe,
  openFloor,
} from "../lib/floorCheckout";
import { lobbyAddressProblem, lobbyWordsProblem } from "../lib/lobbyFields";
import { lobbyIdFree } from "../lib/lobbyAccess";
import { isNameReserved } from "../lib/lobbyAuth";
import { officeFloors, type FloorTier } from "../lib/officeFloors";
import {
  FLOOR_PRICES,
  giveBackCode,
  heldByCheckout,
  readTenants,
  takeCode,
  writeTenants,
  type TenantFloor,
} from "../lib/officeTenants";

type Opts = {
  authFromHeader: (h?: string) => { id: string; name?: string } | null;
};

const TIERS: FloorTier[] = ["brokerage", "mga", "carrier", ""];
/** The hosts a firm comes back to after paying; anything else goes to Reply All's own. */
const NETWORK = /^((www\.)?replyall\.group|(office|meet)\.eastcoastemployeebenefits\.com)$/i;

export function floorOrigin(host: unknown): string {
  const h = String(host || "")
    .split(",")[0]
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, "");
  return NETWORK.test(h) ? `https://${h.replace(/^www\./, "")}` : "https://replyall.group";
}

/** Why an address can't be a new floor, or null when it can. */
export async function floorAddressProblem(id: string, buyer = ""): Promise<string | null> {
  const bad = lobbyAddressProblem(id, false);
  // Weered's own words for its lobbies; here the network's name is Reply All.
  if (bad)
    return (bad.message || "That address can't be used.").replace(/\bWeered\b/g, "Reply All");
  if (id.startsWith("u-")) return "Addresses starting with u- are for members' places.";
  if (officeFloors().some((f) => f.id === id)) return "That floor is already in the building.";
  if (heldByCheckout(id, Date.now(), buyer))
    return "Someone is opening a floor at that address right now.";
  if (await isNameReserved(id, "LOBBY")) return "That address is reserved.";
  if (!(await lobbyIdFree(id))) return "That address is taken. Try another.";
  return null;
}

export default async function officeFloorBuyRoutes(app: FastifyInstance, opts: Opts) {
  /** Scotia Blue's checkout for a floor. It runs out before the hour its
   *  address is held for (lib/floorCheckout.ts). */
  function checkout(
    req: any,
    f: {
      id: string;
      name: string;
      plan: "month" | "year";
      userId: string;
      email?: string | null;
      reopen?: boolean;
    },
  ) {
    const origin = floorOrigin(req.headers["x-forwarded-host"] || req.headers.host);
    return floorStripe("POST", "/checkout/sessions", {
      mode: "subscription",
      expires_at: String(Math.floor(Date.now() / 1000) + CHECKOUT_MINUTES * 60),
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": "cad",
      "line_items[0][price_data][unit_amount]": String(FLOOR_PRICES[f.plan]),
      "line_items[0][price_data][recurring][interval]": f.plan,
      "line_items[0][price_data][product_data][name]": "Reply All · a firm's floor",
      "line_items[0][price_data][product_data][description]": `${f.name} (${f.id}.replyall.group)`,
      ...(f.email ? { customer_email: f.email } : {}),
      "metadata[replyall_floor]": f.id,
      "metadata[user]": f.userId,
      ...(f.reopen ? { "metadata[reopen]": "1" } : {}),
      "subscription_data[metadata][replyall_floor]": f.id,
      success_url: `${origin}/api/office/floors/finish?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/${f.reopen ? `lobby/${encodeURIComponent(f.id)}` : "firm"}?cancelled=1`,
    });
  }

  // The trades a floor can be (lib/industries.ts), for the sign-up page.
  app.get("/office/industries", async (_req, reply) => {
    reply.header("Cache-Control", "public, max-age=300");
    return reply.send({
      ok: true,
      industries: INDUSTRIES.map((i) => ({ id: i.id, label: i.label, fathom: i.fathom })),
    });
  });

  app.get(
    "/office/floors/address",
    { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const id = String((req.query as any)?.id || "")
        .trim()
        .toLowerCase();
      if (!id) return reply.send({ ok: true, free: false, message: "Pick an address." });
      const u = opts.authFromHeader((req.headers as any).authorization);
      const problem = await floorAddressProblem(id, u?.id);
      return reply.send({ ok: true, free: !problem, message: problem || "" });
    },
  );

  app.post(
    "/office/floors/open",
    { config: { rateLimit: { max: 10, timeWindow: "10 minutes" } } },
    async (req, reply) => {
      const u = opts.authFromHeader((req.headers as any).authorization);
      if (!u)
        return reply.code(401).send({ ok: false, error: "sign_in", message: "Sign in first." });
      const b = ((req as any).body || {}) as Record<string, unknown>;
      const id = String(b.id || "")
        .trim()
        .toLowerCase();
      const name = String(b.name || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 60);
      // Its trade (lib/industries.ts): a floor of any trade but group benefits has no tier.
      const industry = industryOf(b.industry).id;
      const tier = (
        industry === "benefits" && TIERS.includes(b.tier as FloorTier) ? b.tier : ""
      ) as FloorTier;
      // "Get one" pressed on another floor: that floor brought them (its owner's
      // referral, James 2026-12-06).
      const refId = String(b.ref || "").toLowerCase();
      const referredBy =
        refId &&
        refId !== String(b.id || "").toLowerCase() &&
        officeFloors().some((x) => x.id === refId)
          ? refId
          : undefined;
      const plan = b.plan === "year" ? "year" : "month";
      if (!name)
        return reply.code(400).send({ ok: false, error: "name", message: "Name your floor." });
      const words = lobbyWordsProblem({ name });
      if (words) return reply.code(400).send({ ok: false, ...words });
      const problem = await floorAddressProblem(id, u.id);
      if (problem) return reply.code(409).send({ ok: false, error: "address", message: problem });
      const user = await prisma.user.findUnique({
        where: { id: u.id },
        select: { name: true, email: true },
      });
      const ownerName = user?.name || u.name || "";

      // A founding firm's code: the floor opens now, free.
      if (b.code) {
        const code = takeCode(b.code, u.id, id);
        if (!code)
          return reply.code(400).send({
            ok: false,
            error: "code",
            message: "That code isn't one we have, or it's been used.",
          });
        try {
          await openFloor(
            {
              id,
              name,
              tier,
              plan: "founding",
              ownerId: u.id,
              code: code.code,
              industry,
              referredBy,
            },
            ownerName,
          );
        } catch (e) {
          giveBackCode(code.code);
          throw e;
        }
        log.info("[floor] founding", id, "by", u.id);
        return reply.send({ ok: true, opened: id });
      }

      // Otherwise Scotia Blue's checkout.
      if (!floorPayments())
        return reply.code(503).send({
          ok: false,
          error: "payments_off",
          message: "Paid floors aren't open yet. Ask us for a founding code.",
        });
      // They pressed back and are trying again: the earlier checkout goes. If
      // it was paid after all, that floor opens rather than selling them another.
      const already = await dropOwnCheckouts(u.id);
      if (already) return reply.send({ ok: true, opened: already });
      const session = await checkout(req, { id, name, plan, userId: u.id, email: user?.email });
      if (!session?.id || !session?.url)
        return reply.code(502).send({
          ok: false,
          error: "checkout",
          message: "The checkout didn't open. Try again in a minute.",
        });
      const store = readTenants();
      store.pending.push({
        session: session.id,
        id,
        name,
        tier,
        plan,
        userId: u.id,
        industry,
        ...(referredBy ? { referredBy } : {}),
        at: new Date().toISOString(),
      });
      writeTenants(store);
      return reply.send({ ok: true, url: session.url });
    },
  );

  // The caller's floors that closed when their payment ended (/firm offers them back).
  app.get("/office/floors/closed", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const u = opts.authFromHeader((req.headers as any).authorization);
    const lapsed = readTenants().floors.filter((f) => f.status === "lapsed" && !f.closedAt);
    if (!u || (u as any).guest || !lapsed.length) return reply.send({ ok: true, floors: [] });
    const mine = await prisma.lobby.findMany({
      where: { id: { in: lapsed.map((f) => f.id) }, ownerId: u.id, deletedAt: null },
      select: { id: true, name: true },
    });
    return reply.send({ ok: true, floors: mine });
  });

  // A lapsed floor, paid for again by whoever owns its lobby now. Its rooms and
  // people are as they left them.
  app.post(
    "/office/floors/:id/reopen",
    { config: { rateLimit: { max: 10, timeWindow: "10 minutes" } } },
    async (req, reply) => {
      const t = await ownedFloor(req, "lapsed");
      const u = opts.authFromHeader((req.headers as any).authorization);
      if (!t || !u) return reply.code(404).send({ ok: false, error: "not_found" });
      if (!floorPayments()) return reply.code(503).send({ ok: false, error: "payments_off" });
      const plan = (req.body as any)?.plan === "year" ? "year" : "month";
      const already = await dropOwnCheckouts(u.id);
      if (already) return reply.send({ ok: true, opened: already });
      const user = await prisma.user.findUnique({ where: { id: u.id }, select: { email: true } });
      const session = await checkout(req, {
        id: t.id,
        name: t.name,
        plan,
        userId: u.id,
        email: user?.email,
        reopen: true,
      });
      if (!session?.id || !session?.url) return reply.code(502).send(NOT_READ);
      const store = readTenants();
      store.pending.push({
        session: session.id,
        id: t.id,
        name: t.name,
        tier: t.tier,
        plan,
        userId: u.id,
        at: new Date().toISOString(),
      });
      writeTenants(store);
      return reply.send({ ok: true, url: session.url });
    },
  );

  // What a floor costs and the way out of it, its owner's alone (James
  // 2026-12-15). Cancelling is Stripe's own "at period end": the floor stays
  // open for what's been paid, and lib/officeFloorBilling.ts closes it after.
  const NOT_READ = {
    ok: false,
    error: "stripe",
    message: "We couldn't reach the payment service. Nothing has changed. Try again in a minute.",
  };
  async function ownedFloor(
    req: any,
    status: TenantFloor["status"] = "active",
  ): Promise<TenantFloor | null> {
    const u = opts.authFromHeader((req.headers as any).authorization);
    const id = String((req.params as any)?.id || "").slice(0, 64);
    if (!u || (u as any).guest || !id) return null;
    const t = readTenants().floors.find((x) => x.id === id && x.status === status && !x.closedAt);
    if (!t) return null;
    const lobby = await prisma.lobby.findUnique({ where: { id }, select: { ownerId: true } });
    // Its owner; or whoever's card it's on, when the floor has changed hands:
    // they went on paying with no way to stop it.
    return lobby?.ownerId === u.id || (t.subscription && t.ownerId === u.id) ? t : null;
  }
  const planView = (t: TenantFloor, sub: any) => {
    const end = Number(sub?.current_period_end || sub?.items?.data?.[0]?.current_period_end || 0);
    const iso = end ? new Date(end * 1000).toISOString() : null;
    const ending = !!sub?.cancel_at_period_end;
    return { ok: true, plan: t.plan, renewsAt: ending ? null : iso, endsAt: ending ? iso : null };
  };
  const subOf = (t: TenantFloor) => `/subscriptions/${encodeURIComponent(t.subscription || "")}`;

  app.get("/office/floors/:id/plan", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const t = await ownedFloor(req);
    if (!t) return reply.code(404).send({ ok: false, error: "not_found" });
    if (t.plan === "founding" || !t.subscription)
      return reply.send({ ok: true, plan: "founding", freeUntil: t.freeUntil || null });
    const sub = await floorStripe("GET", subOf(t)).catch(() => null);
    return sub?.id ? reply.send(planView(t, sub)) : reply.code(502).send(NOT_READ);
  });

  app.post(
    "/office/floors/:id/plan",
    { config: { rateLimit: { max: 10, timeWindow: "10 minutes" } } },
    async (req, reply) => {
      const t = await ownedFloor(req);
      if (!t) return reply.code(404).send({ ok: false, error: "not_found" });
      const cancel = (req.body as any)?.cancel;
      if (typeof cancel !== "boolean" || t.plan === "founding" || !t.subscription)
        return reply.code(400).send({
          ok: false,
          error: "nothing_to_change",
          message: "There's nothing to cancel on this floor.",
        });
      const sub = await floorStripe("POST", subOf(t), {
        cancel_at_period_end: String(cancel),
      }).catch(() => null);
      if (!sub?.id || !!sub.cancel_at_period_end !== cancel) return reply.code(502).send(NOT_READ);
      log.info("[floor]", cancel ? "cancelled" : "kept", t.id);
      return reply.send(planView(t, sub));
    },
  );

  app.get("/office/floors/finish", async (req, reply) => {
    const sid = String((req.query as any)?.session_id || "");
    const origin = floorOrigin((req.headers as any)["x-forwarded-host"] || req.headers.host);
    if (!/^cs_[A-Za-z0-9_]{10,200}$/.test(sid) || !floorPayments())
      return reply.redirect(`${origin}/firm?error=checkout`, 303);
    const r = await finishCheckout(sid).catch((e) => {
      log.error("[floor] finish", sid, e);
      return { error: "payment" as const };
    });
    if ("floor" in r)
      return reply.redirect(`${origin}/lobby/${encodeURIComponent(r.floor)}?opened=1`, 303);
    return reply.redirect(`${origin}/firm?error=${r.error}`, 303);
  });
}
