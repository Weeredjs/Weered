import { prisma } from "./prisma";
import { fetchWithTimeout } from "./fetchWithTimeout";
import { log, swallow } from "./logger";
import { stopRenewalsOf } from "./floorCheckout";

/**
 * Someone out of a lobby stops paying for its tier.
 *
 * Leaving used to mark the tier "canceled" in our database and nothing more, so
 * Stripe went on billing a member who had no record of paying (fan-out audit,
 * 2026-11-13). Kicks and bans did not touch the tier at all. Now Stripe is told
 * to end the subscription at the close of the period already paid for; its
 * webhook then ends the tier here the usual way.
 */
const LIVE = ["active", "trialing", "past_due"];

export async function endLobbyTier(
  lobbyId: string,
  userId: string,
  stripePost: (path: string, body: Record<string, string>) => Promise<any> = defaultStripePost,
): Promise<number> {
  const subs = await prisma.lobbyTierSub
    .findMany({
      where: { lobbyId, userId, status: { in: LIVE } },
      select: { id: true, stripeSubId: true },
    })
    .catch(() => [] as Array<{ id: string; stripeSubId: string | null }>);
  let ended = 0;
  for (const s of subs) {
    if (!s.stripeSubId) continue;
    try {
      const r = await stripePost(`/subscriptions/${encodeURIComponent(s.stripeSubId)}`, {
        cancel_at_period_end: "true",
      });
      if (r?.error) {
        log.error("[lobbyTierEnd]", s.id, String(r.error?.code || r.error?.type || "error"));
        continue;
      }
      await prisma.lobbyTierSub
        .update({ where: { id: s.id }, data: { cancelAtPeriodEnd: true } })
        .catch(swallow);
      ended++;
    } catch (e) {
      swallow(e);
    }
  }
  return ended;
}

/**
 * A deleted account stops paying for everything: its own plan and every
 * lobby tier, each at the close of the period already paid for (hardening
 * 2026-12-11: deleting an account left Stripe billing it). Never throws.
 */
export async function endAllBillingFor(
  userId: string,
  stripePost: (path: string, body: Record<string, string>) => Promise<any> = defaultStripePost,
): Promise<void> {
  try {
    const own = await prisma.subscription
      .findUnique({ where: { userId }, select: { id: true, stripeSubId: true, status: true } })
      .catch(() => null);
    if (own?.stripeSubId && LIVE.includes(String(own.status))) {
      const r = await stripePost(`/subscriptions/${encodeURIComponent(own.stripeSubId)}`, {
        cancel_at_period_end: "true",
      }).catch(() => null);
      if (r && !r.error)
        await prisma.subscription
          .update({ where: { id: own.id }, data: { cancelAtPeriodEnd: true } })
          .catch(swallow);
      else log.error("[endAllBillingFor] plan", own.id, String(r?.error?.code || "error"));
    }
    const tiers = await prisma.lobbyTierSub
      .findMany({ where: { userId, status: { in: LIVE } }, select: { lobbyId: true } })
      .catch(() => [] as Array<{ lobbyId: string }>);
    for (const lobbyId of new Set(tiers.map((t) => t.lobbyId)))
      await endLobbyTier(lobbyId, userId, stripePost);
    // And any firm's floor they own on Reply All, billed by Scotia Blue's Stripe.
    await stopRenewalsOf(userId);
  } catch (e) {
    swallow(e);
  }
}

async function defaultStripePost(path: string, body: Record<string, string>) {
  const key = process.env.STRIPE_SECRET_KEY || "";
  if (!key) return { error: { code: "stripe_not_configured" } };
  const res = await fetchWithTimeout(`https://api.stripe.com/v1${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(body).toString(),
  });
  return res.json();
}
