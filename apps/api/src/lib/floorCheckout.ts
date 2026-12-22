// A firm's floor, from its checkout to the building and out again.
//
// The floor used to open only when the buyer's browser came back from Stripe
// within the hour. Close the tab after paying, or pay an hour later (a checkout
// stays open for a day), and the firm was billed for a floor it never got, with
// nobody told. Now:
//
//   - a checkout runs out before the hour its address is held for
//   - every paid checkout is finished here, whether the browser comes back or
//     not: settleCheckouts asks Stripe about the unfinished ones every few minutes
//   - one that can't be finished is kept, and James is told by e-mail
//   - a floor whose lobby is deleted stops renewing, asked again until Stripe
//     confirms it (hardening 2026-12-22)
import { randomBytes } from "node:crypto";
import { prisma } from "./prisma";
import { fetchWithTimeout } from "./fetchWithTimeout";
import { log, swallow } from "./logger";
import { floorOpened, tellJames } from "./floorOnboarding";
import { industryOf } from "./industries";
import { lobbyIdFree } from "./lobbyAccess";
import { officeFloors } from "./officeFloors";
import { readTenants, writeTenants, type FloorPlan, type TenantFloor } from "./officeTenants";

/** Stripe's shortest is 30 minutes; under the hour the address is held for. */
export const CHECKOUT_MINUTES = 35;

export const floorPayments = () => process.env.SBT_STRIPE_SECRET_KEY || "";

export async function floorStripe(method: string, path: string, body?: Record<string, string>) {
  const res = await fetchWithTimeout(
    `https://api.stripe.com/v1${path}`,
    {
      method,
      headers: {
        Authorization: `Bearer ${floorPayments()}`,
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
export async function openFloor(f: Omit<TenantFloor, "status" | "at">, ownerName: string) {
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
    const rid = randomBytes(6).toString("base64url").replace(/[-_]/g, "x").slice(0, 6);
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

/** Where a paid checkout ended up: its floor, or why there isn't one. */
export type Finished = { floor: string } | { error: "payment" | "address" | "opening" };

const busy = new Map<string, Promise<Finished>>();
/** Open (or reopen) the floor a checkout paid for. Safe to ask twice, and at
 *  once: the browser coming back and the few-minute check share one answer. */
export function finishCheckout(session: string): Promise<Finished> {
  let p = busy.get(session);
  if (!p) {
    p = finish(session).finally(() => busy.delete(session));
    busy.set(session, p);
  }
  return p;
}

const dropPending = (session: string) => {
  const store = readTenants();
  store.pending = store.pending.filter((p) => p.session !== session);
  writeTenants(store);
};

async function finish(session: string): Promise<Finished> {
  const mark = `session:${session}`;
  const done = readTenants().floors.find((f) => f.code === mark);
  if (done) return { floor: done.id };
  const pending = readTenants().pending.find((p) => p.session === session);
  const s = await floorStripe("GET", `/checkout/sessions/${encodeURIComponent(session)}`);
  if (s?.status === "expired") {
    if (pending) dropPending(session);
    return { error: "payment" };
  }
  const paid =
    s?.status === "complete" &&
    (s?.payment_status === "paid" || s?.payment_status === "no_payment_required");
  if (!pending || !paid || s?.metadata?.replyall_floor !== pending.id) {
    log.warn("[floor] finish refused", session, s?.status, s?.payment_status);
    return { error: "payment" };
  }
  const paidBy = {
    plan: pending.plan as FloorPlan,
    customer: String(s.customer || ""),
    subscription: String(s.subscription || ""),
    code: mark,
  };

  // Its own floor, lapsed, paid for again.
  if (s.metadata?.reopen === "1") {
    // The old subscription first, if it's still being stopped: the mark is on
    // the floor, and would be read as the new one's.
    await stopClosedFloors().catch(swallow);
    const store = readTenants();
    const f = store.floors.find((x) => x.id === pending.id && x.status === "lapsed");
    if (f) {
      Object.assign(f, paidBy, { status: "active" });
      delete f.lapsedAt;
      delete f.lapsedBecause;
      delete f.freeUntil;
      delete f.stopBilling;
      store.pending = store.pending.filter((p) => p.session !== session);
      writeTenants(store);
      log.info("[floor] reopened", f.id, f.plan);
      return { floor: f.id };
    }
  } else if (
    !officeFloors().some((f) => f.id === pending.id) &&
    (await lobbyIdFree(pending.id).catch(() => false))
  ) {
    try {
      const owner = await prisma.user.findUnique({
        where: { id: pending.userId },
        select: { name: true },
      });
      await openFloor(
        {
          id: pending.id,
          name: pending.name,
          tier: pending.tier,
          ownerId: pending.userId,
          industry: pending.industry,
          referredBy: pending.referredBy,
          ...paidBy,
        },
        owner?.name || "",
      );
      dropPending(session);
      log.info("[floor] paid", pending.id, pending.plan, "by", pending.userId);
      return { floor: pending.id };
    } catch (e) {
      log.error("[floor] paid for and not opened", pending.id, e);
      // A hiccup gets an hour of tries (settleCheckouts) before it's James's.
      const made = await prisma.lobby
        .findUnique({ where: { id: pending.id }, select: { id: true } })
        .catch(() => null);
      if (!made && Date.now() - Date.parse(pending.at) < 60 * 60_000) return { error: "opening" };
    }
  }

  // Paid, and there's no floor to show for it: James hears of it once.
  if (!pending.stuck) {
    const store = readTenants();
    const p = store.pending.find((x) => x.session === session);
    if (p) p.stuck = "address";
    writeTenants(store);
    await tellJames(
      `Paid for a floor and didn't get it: ${pending.name}`,
      `${pending.name} paid for ${pending.id}.replyall.group (${pending.plan}ly) and the floor couldn't be opened at that address. Stripe checkout ${session}. They need a floor at another address, or a refund.`,
    ).catch(swallow);
  }
  return { error: "address" };
}

/** Every few minutes: finish the checkouts nobody came back from. */
export async function settleCheckouts(): Promise<number> {
  if (!floorPayments()) return 0;
  let opened = 0;
  for (const p of readTenants().pending) {
    if (p.stuck) continue;
    const r = await finishCheckout(p.session).catch(() => null);
    if (r && "floor" in r) opened++;
  }
  await stopClosedFloors().catch(swallow);
  return opened;
}

/** Let go of a buyer's earlier checkouts before they start another: they hold
 *  one address at a time. One that turns out to be paid is finished instead. */
export async function dropOwnCheckouts(userId: string): Promise<string | null> {
  for (const p of readTenants().pending.filter((x) => x.userId === userId && !x.stuck)) {
    const r = await floorStripe(
      "POST",
      `/checkout/sessions/${encodeURIComponent(p.session)}/expire`,
      {},
    ).catch(() => null);
    if (r?.status === "expired") dropPending(p.session);
    else {
      const f = await finishCheckout(p.session).catch(() => null);
      if (f && "floor" in f) return f.floor;
    }
  }
  return null;
}

/** The floor's lobby is being deleted: out of the building, and no renewal. */
export async function closeFloor(id: string): Promise<void> {
  const store = readTenants();
  const f = store.floors.find((x) => x.id === id && !x.closedAt);
  if (!f) return;
  f.closedAt = new Date().toISOString();
  if (renews(f)) f.stopBilling = true;
  writeTenants(store);
  await stopClosedFloors();
}

/** It was put back within its 30 days. A renewal already stopped stays stopped
 *  until its owner keeps the floor (FloorPlanCard): nobody's card starts again
 *  by itself. */
export function uncloseFloor(id: string): void {
  const store = readTenants();
  const f = store.floors.find((x) => x.id === id && x.closedAt);
  if (!f) return;
  delete f.closedAt;
  delete f.stopBilling;
  writeTenants(store);
}

/** Its payer has left (their account is deleted) and the floor has a new owner:
 *  the old card stops at the end of what's paid. The floor stays open. */
export async function stopRenewal(id: string): Promise<boolean> {
  const store = readTenants();
  const f = store.floors.find((x) => x.id === id && !x.closedAt);
  if (!f || !renews(f)) return false;
  f.stopBilling = true;
  writeTenants(store);
  await stopClosedFloors();
  return true;
}

/** The same for every floor this person owns (account deleted, or banned). */
export async function stopRenewalsOf(userId: string): Promise<void> {
  const paid = readTenants().floors.filter((f) => !f.closedAt && renews(f));
  if (!paid.length) return;
  const owned = await prisma.lobby.findMany({
    where: { id: { in: paid.map((f) => f.id) }, ownerId: userId },
    select: { id: true },
  });
  for (const l of owned) await stopRenewal(l.id);
}

const renews = (f: TenantFloor) =>
  f.status === "active" && f.plan !== "founding" && !!f.subscription;

/** Ask Stripe not to renew every floor that's marked for it, until it says so. */
export async function stopClosedFloors(): Promise<void> {
  if (!floorPayments()) return;
  for (const f of readTenants().floors.filter((x) => x.stopBilling && x.subscription)) {
    const sub = await floorStripe("POST", `/subscriptions/${encodeURIComponent(f.subscription!)}`, {
      cancel_at_period_end: "true",
    }).catch(() => null);
    // "canceled": it had already ended.
    if (!(sub?.id && (sub.cancel_at_period_end || sub.status === "canceled"))) {
      if (sub?.error?.code !== "resource_missing") continue;
    }
    const store = readTenants();
    const now = store.floors.find((x) => x.id === f.id && x.subscription === f.subscription);
    if (!now?.stopBilling) continue;
    delete now.stopBilling;
    writeTenants(store);
    log.info("[floor] won't renew", f.id);
  }
}
