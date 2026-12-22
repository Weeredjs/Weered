// A paid firm floor that stops being paid for leaves the building
// (lib/officeTenants.ts). Every few hours each paid floor's subscription is
// asked of Scotia Blue's Stripe: cancelled, unpaid or expired, and the floor
// is marked lapsed (its lobby stays; it's simply no longer one of Reply All's
// floors). "past_due" is left alone: Stripe is still trying the card. A
// founding floor is never touched. A Stripe that can't be reached changes
// nothing. A lapsed floor whose subscription is being paid again comes back,
// and its owner can also pay for it afresh (lib/floorCheckout.ts reopen).
// A floor whose latest payment went back (a full refund, or a bank dispute that
// isn't won) closes too, and stops billing. Asked for here because Stripe's
// notices on that account go to Fathom, not to this site (2026-12-22).
import { fetchWithTimeout } from "./fetchWithTimeout";
import { log, swallow } from "./logger";
import { readTenants, writeTenants, type TenantFloor } from "./officeTenants";
import { subscriptionOfCharge } from "./stripeCharge";
import { tellJames } from "./floorOnboarding";
import { createNotification } from "./notifications";
import { prisma } from "./prisma";

const ENDED = new Set(["canceled", "unpaid", "incomplete_expired"]);

/** Whether a subscription in this Stripe state still holds its floor. */
export function subscriptionHolds(status: unknown): boolean {
  return !ENDED.has(String(status || ""));
}

const MONEY_BACK = new Set(["refunded", "disputed"]);

/** Whether the money for this floor's latest payment went back. Throws when
 *  Stripe can't say, which changes nothing. An older payment refunded as a
 *  kindness, with a newer one standing, doesn't count. */
async function moneyBack(
  f: TenantFloor,
  get: (path: string) => Promise<any>,
): Promise<"refunded" | "disputed" | null> {
  if (!f.customer) return null;
  const charges = await get(`/charges?limit=10&customer=${encodeURIComponent(f.customer)}`);
  const paid = (charges.data || []).filter((c: any) => c?.status === "succeeded");
  if (!paid.some((c: any) => c.refunded === true || c.disputed === true)) return null;
  for (const c of paid) {
    if ((await subscriptionOfCharge(get, c)) !== f.subscription) continue;
    if (c.refunded === true) return "refunded";
    if (c.disputed !== true) return null;
    const d = await get(`/disputes?limit=1&charge=${encodeURIComponent(c.id)}`);
    return ["won", "warning_closed"].includes(d.data?.[0]?.status) ? null : "disputed";
  }
  return null;
}

export async function checkFloorSubscriptions(): Promise<number> {
  const sk = process.env.SBT_STRIPE_SECRET_KEY || "";
  if (!sk) return 0;
  // Ask Stripe about a snapshot, then apply what lapsed to a FRESH read with
  // no await before the write: a floor bought or claimed while Stripe answers
  // is not overwritten by the stale copy.
  const lapsed = new Map<string, string>();
  const paidAgain = new Set<string>();
  const get = async (path: string) => {
    const res = await fetchWithTimeout(
      `https://api.stripe.com/v1${path}`,
      { headers: { Authorization: `Bearer ${sk}` } },
      15_000,
    );
    const j: any = res.ok ? await res.json() : null;
    if (!j?.object) throw new Error("stripe_unreadable");
    return j;
  };
  for (const f of readTenants().floors) {
    if (f.plan === "founding" || !f.subscription || f.closedAt) continue;
    try {
      const res = await fetchWithTimeout(
        `https://api.stripe.com/v1/subscriptions/${encodeURIComponent(f.subscription)}`,
        { headers: { Authorization: `Bearer ${sk}` } },
        15_000,
      );
      if (!res.ok) continue;
      const sub: any = await res.json().catch(() => null);
      if (!sub?.status) continue;
      if (f.status === "active" && !subscriptionHolds(sub.status))
        lapsed.set(f.id + " " + f.subscription, String(sub.status));
      else if (f.status === "active") {
        const back = await moneyBack(f, get);
        if (back) lapsed.set(f.id + " " + f.subscription, back);
      }
      // One whose money went back runs out its paid time in Stripe as "active":
      // that isn't being paid again. A new checkout is (lib/floorCheckout.ts).
      if (
        f.status === "lapsed" &&
        !MONEY_BACK.has(f.lapsedBecause || "") &&
        ["active", "trialing"].includes(sub.status)
      )
        paidAgain.add(f.id + " " + f.subscription);
    } catch {
      // Unreachable: try again next time.
    }
  }
  if (!lapsed.size && !paidAgain.size) return 0;
  const store = readTenants();
  let changed = 0;
  const gone: { id: string; name: string; why: string }[] = [];
  for (const f of store.floors) {
    if (f.status === "lapsed" && paidAgain.has(f.id + " " + f.subscription)) {
      f.status = "active";
      delete f.lapsedAt;
      delete f.lapsedBecause;
      changed++;
      log.info("[floor] paid again", f.id);
      continue;
    }
    const why = lapsed.get(f.id + " " + f.subscription);
    // Still the same subscription and still active: it lapsed.
    if (!why || f.status !== "active") continue;
    f.status = "lapsed";
    f.lapsedAt = new Date().toISOString();
    f.lapsedBecause = why;
    // Its subscription is still running: stop it (stopClosedFloors asks until
    // Stripe says so).
    if (MONEY_BACK.has(why)) f.stopBilling = true;
    changed++;
    gone.push({ id: f.id, name: f.name, why });
    log.info("[floor] lapsed", f.id, why);
  }
  if (changed) writeTenants(store);
  for (const f of gone) await tellLapsed(f).catch(swallow);
  return changed;
}

/** Its owner and James hear that it closed: it used to just go. */
async function tellLapsed(f: { id: string; name: string; why: string }) {
  const lobby = await prisma.lobby.findUnique({ where: { id: f.id }, select: { ownerId: true } });
  if (lobby?.ownerId)
    await createNotification({
      userId: lobby.ownerId,
      type: "SYSTEM",
      title: `${f.name} has closed`,
      body: "Its payment ended. Your rooms and people are as you left them, and you can reopen it.",
      actionUrl: "/firm",
    }).catch(swallow);
  await tellJames(
    `Floor closed, payment ended: ${f.name}`,
    `${f.name} (${f.id}) is out of the building: ${
      f.why === "refunded"
        ? "its last payment was refunded"
        : f.why === "disputed"
          ? "its last payment is disputed with the bank"
          : "its Stripe subscription ended"
    }. Its owner can reopen it from the "Open a floor" page.`,
  );
}
