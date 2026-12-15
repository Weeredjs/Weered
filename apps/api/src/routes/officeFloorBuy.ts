// Opening a firm's own floor on Reply All (James 2026-12-04): "the lobby
// builder but with the $100 gate at the end with a warning it isn't free at
// the beginning". $100 a month or $1,000 a year, paid to Scotia Blue's Stripe
// (SBT_STRIPE_SECRET_KEY, the same account Fathom bills through); a founding
// firm's code (lib/officeTenants.ts) opens one free.
//
//   GET  /office/floors/address   is this address free for a floor?
//   POST /office/floors/open      a code opens the floor now; otherwise a checkout
//   GET  /office/floors/finish    back from Stripe: the payment is checked with
//                                 Stripe itself, then the floor opens
//   GET  /office/floors/:id/plan  its owner: what it costs, and until when
//   POST /office/floors/:id/plan  its owner: cancel at the end of what's paid, or keep it
//
// Every price is sent inside the checkout, so nothing is set up in Stripe's
// dashboard; nothing is charged unless the firm completes the checkout.
import { INDUSTRIES, industryOf } from "../lib/industries";
import type { FastifyInstance } from "fastify";
import { floorOpened } from "../lib/floorOnboarding";
import { prisma } from "../lib/prisma";
import { fetchWithTimeout } from "../lib/fetchWithTimeout";
import { log, swallow } from "../lib/logger";
import { lobbyAddressProblem, lobbyWordsProblem } from "../lib/lobbyFields";
import { lobbyIdFree } from "../lib/lobbyAccess";
import { isNameReserved } from "../lib/lobbyAuth";
import { officeFloors, type FloorTier } from "../lib/officeFloors";
import {
  FLOOR_PRICES,
  freeCode,
  heldByCheckout,
  readTenants,
  writeTenants,
  type TenantFloor,
} from "../lib/officeTenants";

type Opts = {
  authFromHeader: (h?: string) => { id: string; name?: string } | null;
  shortRoomId: (n: number) => string;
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
export async function floorAddressProblem(id: string): Promise<string | null> {
  const bad = lobbyAddressProblem(id, false);
  // Weered's own words for its lobbies; here the network's name is Reply All.
  if (bad)
    return (bad.message || "That address can't be used.").replace(/\bWeered\b/g, "Reply All");
  if (id.startsWith("u-")) return "Addresses starting with u- are for members' places.";
  if (officeFloors().some((f) => f.id === id)) return "That floor is already in the building.";
  if (heldByCheckout(id)) return "Someone is opening a floor at that address right now.";
  if (await isNameReserved(id, "LOBBY")) return "That address is reserved.";
  if (!(await lobbyIdFree(id))) return "That address is taken. Try another.";
  return null;
}

export default async function officeFloorBuyRoutes(app: FastifyInstance, opts: Opts) {
  const SK = () => process.env.SBT_STRIPE_SECRET_KEY || "";

  async function stripe(method: string, path: string, body?: Record<string, string>) {
    const res = await fetchWithTimeout(
      `https://api.stripe.com/v1${path}`,
      {
        method,
        headers: {
          Authorization: `Bearer ${SK()}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        ...(body ? { body: new URLSearchParams(body).toString() } : {}),
      },
      15_000,
    );
    const j: any = await res.json().catch(() => ({}));
    if (j?.error) log.error("[floor stripe]", path, j.error?.message || j.error?.type);
    return j;
  }

  /** The firm's floor itself: a lobby they own, with a front room and a boardroom. */
  async function openFloor(f: Omit<TenantFloor, "status" | "at">, ownerName: string) {
    await prisma.lobby.create({
      data: {
        id: f.id,
        name: f.name,
        description: `${f.name} on Reply All.`,
        verified: true,
        ownerId: f.ownerId,
        // A firm's floor is the network's, not one of Weered's public lobbies.
        unlisted: true,
      } as any,
    });
    await prisma.lobbyMember
      .create({
        data: { lobbyId: f.id, userId: f.ownerId, name: ownerName, roleLevel: 5, role: "OWNER" },
      })
      .catch(swallow);
    // A floor of another trade starts with its rooms and its desk of links
    // (lib/industries.ts); group benefits' starts as it always has.
    const ind = industryOf(f.industry);
    const other = ind.id !== "benefits";
    const roomIds: string[] = [];
    for (const [name, description] of [
      ["Front Room", "Open to visitors."],
      ["Boardroom", "Meetings and presentations."],
      ...(other ? ind.rooms : []),
    ]) {
      const rid = opts.shortRoomId(6);
      const made = await prisma.room
        .create({
          data: {
            id: rid,
            name,
            description,
            locked: false,
            ownerId: f.ownerId,
            lobbyId: f.id,
          } as any,
        })
        .catch(swallow);
      if (made) roomIds.push(rid);
    }
    if (other && ind.links.length) {
      const tpl = await prisma.lobby
        .findUnique({ where: { id: "corrievale" }, select: { layout: true } })
        .catch(() => null);
      if (tpl?.layout) {
        const layout = JSON.parse(JSON.stringify(tpl.layout));
        layout.roomOrder = roomIds;
        layout.blocks = [
          {
            id: "bhome1",
            size: "full",
            type: "welcome",
            props: {
              title: f.name,
              body: `${f.name}'s floor on Reply All.`,
              cta: "Come in",
              align: "left",
              ctaTab: "rooms",
            },
          },
          {
            id: "bhome2",
            size: "m",
            type: "links",
            props: { title: "Your desk", items: ind.links.map(([label, url]) => ({ url, label })) },
          },
        ];
        await prisma.lobby.update({ where: { id: f.id }, data: { layout } }).catch(swallow);
      }
    }
    const store = readTenants();
    // A founding code's floor is free for its first year (James 2026-12-06).
    const freeUntil =
      f.plan === "founding" ? new Date(Date.now() + 365 * 86400_000).toISOString() : undefined;
    store.floors.push({
      ...f,
      ...(other ? { fathom: false } : {}),
      status: "active",
      at: new Date().toISOString(),
      ...(freeUntil ? { freeUntil } : {}),
    });
    writeTenants(store);
    // James hears of it now; the owner's welcome once its words are approved
    // (lib/floorOnboarding.ts).
    void floorOpened({
      id: f.id,
      name: f.name,
      ownerId: f.ownerId,
      plan: f.plan,
      industry: f.industry,
      referredBy: f.referredBy,
    }).catch(swallow);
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
      const problem = await floorAddressProblem(id);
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
      const problem = await floorAddressProblem(id);
      if (problem) return reply.code(409).send({ ok: false, error: "address", message: problem });
      const user = await prisma.user.findUnique({
        where: { id: u.id },
        select: { name: true, email: true },
      });
      const ownerName = user?.name || u.name || "";

      // A founding firm's code: the floor opens now, free.
      if (b.code) {
        const code = freeCode(b.code);
        if (!code)
          return reply.code(400).send({
            ok: false,
            error: "code",
            message: "That code isn't one we have, or it's been used.",
          });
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
        const store = readTenants();
        const c = store.codes.find((x) => x.code === code.code);
        if (c) Object.assign(c, { usedBy: u.id, floor: id, usedAt: new Date().toISOString() });
        writeTenants(store);
        log.info("[floor] founding", id, "by", u.id);
        return reply.send({ ok: true, opened: id });
      }

      // Otherwise Scotia Blue's checkout.
      if (!SK())
        return reply.code(503).send({
          ok: false,
          error: "payments_off",
          message: "Paid floors aren't open yet. Ask us for a founding code.",
        });
      const origin = floorOrigin((req.headers as any)["x-forwarded-host"] || req.headers.host);
      const session = await stripe("POST", "/checkout/sessions", {
        mode: "subscription",
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": "cad",
        "line_items[0][price_data][unit_amount]": String(FLOOR_PRICES[plan]),
        "line_items[0][price_data][recurring][interval]": plan,
        "line_items[0][price_data][product_data][name]": "Reply All · a firm's floor",
        "line_items[0][price_data][product_data][description]": `${name} (${id}.replyall.group)`,
        ...(user?.email ? { customer_email: user.email } : {}),
        "metadata[replyall_floor]": id,
        "metadata[user]": u.id,
        "subscription_data[metadata][replyall_floor]": id,
        success_url: `${origin}/api/office/floors/finish?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/firm?cancelled=1`,
      });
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

  // What a floor costs and the way out of it, its owner's alone (James
  // 2026-12-15). Cancelling is Stripe's own "at period end": the floor stays
  // open for what's been paid, and lib/officeFloorBilling.ts closes it after.
  const NOT_READ = {
    ok: false,
    error: "stripe",
    message: "We couldn't reach the payment service. Nothing has changed. Try again in a minute.",
  };
  async function ownedFloor(req: any): Promise<TenantFloor | null> {
    const u = opts.authFromHeader((req.headers as any).authorization);
    const id = String((req.params as any)?.id || "").slice(0, 64);
    if (!u || (u as any).guest || !id) return null;
    const lobby = await prisma.lobby.findUnique({ where: { id }, select: { ownerId: true } });
    if (lobby?.ownerId !== u.id) return null;
    return readTenants().floors.find((x) => x.id === id && x.status === "active") || null;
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
    const sub = await stripe("GET", subOf(t)).catch(() => null);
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
      const sub = await stripe("POST", subOf(t), {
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
    const back = (q: string) => reply.redirect(`${origin}/firm?${q}`, 303);
    if (!/^cs_[A-Za-z0-9_]{10,200}$/.test(sid) || !SK()) return back("error=checkout");
    // Already opened (a second visit to the same link): straight to the floor.
    const done = readTenants().floors.find((f) => f.subscription && f.code === `session:${sid}`);
    if (done) return reply.redirect(`${origin}/lobby/${encodeURIComponent(done.id)}?opened=1`, 303);
    const pending = readTenants().pending.find((p) => p.session === sid);
    const s = await stripe("GET", `/checkout/sessions/${encodeURIComponent(sid)}`);
    const paid =
      s?.status === "complete" &&
      (s?.payment_status === "paid" || s?.payment_status === "no_payment_required");
    if (!pending || !paid || s?.metadata?.replyall_floor !== pending.id) {
      log.warn("[floor] finish refused", sid, s?.status, s?.payment_status);
      return back("error=payment");
    }
    if (!officeFloors().some((f) => f.id === pending.id) && (await lobbyIdFree(pending.id))) {
      const owner = await prisma.user.findUnique({
        where: { id: pending.userId },
        select: { name: true },
      });
      await openFloor(
        {
          id: pending.id,
          name: pending.name,
          tier: pending.tier,
          plan: pending.plan,
          ownerId: pending.userId,
          customer: String(s.customer || ""),
          subscription: String(s.subscription || ""),
          code: `session:${sid}`,
          industry: pending.industry,
          referredBy: pending.referredBy,
        },
        owner?.name || "",
      );
      log.info("[floor] paid", pending.id, pending.plan, "by", pending.userId);
    }
    const store = readTenants();
    store.pending = store.pending.filter((p) => p.session !== sid);
    writeTenants(store);
    return reply.redirect(`${origin}/lobby/${encodeURIComponent(pending.id)}?opened=1`, 303);
  });
}
