// A paid firm floor that stops being paid for leaves the building
// (lib/officeTenants.ts). Every few hours each paid floor's subscription is
// asked of Scotia Blue's Stripe: cancelled, unpaid or expired, and the floor
// is marked lapsed (its lobby stays; it's simply no longer one of Reply All's
// floors). "past_due" is left alone: Stripe is still trying the card. A
// founding floor is never touched. A Stripe that can't be reached changes
// nothing.
import { fetchWithTimeout } from "./fetchWithTimeout";
import { log } from "./logger";
import { readTenants, writeTenants } from "./officeTenants";

const ENDED = new Set(["canceled", "unpaid", "incomplete_expired"]);

/** Whether a subscription in this Stripe state still holds its floor. */
export function subscriptionHolds(status: unknown): boolean {
  return !ENDED.has(String(status || ""));
}

export async function checkFloorSubscriptions(): Promise<number> {
  const sk = process.env.SBT_STRIPE_SECRET_KEY || "";
  if (!sk) return 0;
  // Ask Stripe about a snapshot, then apply what lapsed to a FRESH read with
  // no await before the write: a floor bought or claimed while Stripe answers
  // is not overwritten by the stale copy.
  const lapsed = new Map<string, string>();
  for (const f of readTenants().floors) {
    if (f.status !== "active" || f.plan === "founding" || !f.subscription) continue;
    try {
      const res = await fetchWithTimeout(
        `https://api.stripe.com/v1/subscriptions/${encodeURIComponent(f.subscription)}`,
        { headers: { Authorization: `Bearer ${sk}` } },
        15_000,
      );
      if (!res.ok) continue;
      const sub: any = await res.json().catch(() => null);
      if (sub && !subscriptionHolds(sub.status))
        lapsed.set(f.id + " " + f.subscription, String(sub.status));
    } catch {
      // Unreachable: try again next time.
    }
  }
  if (!lapsed.size) return 0;
  const store = readTenants();
  let changed = 0;
  for (const f of store.floors) {
    const why = lapsed.get(f.id + " " + f.subscription);
    // Still the same subscription and still active: it lapsed.
    if (!why || f.status !== "active") continue;
    f.status = "lapsed";
    (f as any).lapsedAt = new Date().toISOString();
    (f as any).lapsedBecause = why;
    changed++;
    log.info("[floor] lapsed", f.id, why);
  }
  if (changed) writeTenants(store);
  return changed;
}
