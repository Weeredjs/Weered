import type { SubTier } from "@prisma/client";
import { prisma } from "./prisma";

/** Subscription statuses Stripe is still billing (or retrying) for. */
export const STRIPE_LIVE_STATUSES = ["active", "trialing", "past_due"];

/**
 * Is this member's tier one Stripe is billing for? Staff must not change it by
 * hand: Stripe's next update sets the tier back from the plan (billing.ts
 * webhook), so the change would quietly come undone. Change it in Stripe.
 */
export async function paidThroughStripe(userId: string): Promise<boolean> {
  const s = await prisma.subscription.findUnique({
    where: { userId },
    select: { stripeSubId: true, status: true },
  });
  return !!(s?.stripeSubId && STRIPE_LIVE_STATUSES.includes(s.status));
}

/**
 * A plan set by staff, or that comes with a handed-over lobby (never on top of
 * a live Stripe one: ask paidThroughStripe first). A cancelled subscription's
 * id goes with it: left in place, the row read as a live Stripe plan, which
 * staff couldn't change and its owner couldn't buy past (hardening 2026-12-22).
 */
export async function setPlanByHand(userId: string, tier: SubTier): Promise<void> {
  const plan = { tier, status: tier === "FREE" ? "inactive" : "active" };
  await prisma.subscription.upsert({
    where: { userId },
    update: {
      ...plan,
      stripeSubId: null,
      stripePriceId: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
    },
    create: { userId, ...plan },
  });
}
