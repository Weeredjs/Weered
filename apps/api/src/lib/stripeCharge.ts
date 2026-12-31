/**
 * The subscription a charge paid for, by its invoice (both invoice shapes
 * Stripe has used), or null when it names none. That one is left for a person:
 * it used to be put down to "their one live subscription", so refunding
 * something else they had bought ended their plan (hardening 2026-12-22).
 * `get` asks Stripe; Weered's plans and Reply All's floors are two accounts.
 */
export async function subscriptionOfCharge(
  get: (path: string) => Promise<any>,
  charge: any,
): Promise<string | null> {
  const idOf = (v: any): string | null => (typeof v === "string" ? v : v?.id || null);
  let invoice = idOf(charge?.invoice);
  // Stripe's newer versions leave the invoice off the charge: ask by payment.
  const payment = idOf(charge?.payment_intent);
  if (!invoice && payment) {
    const paid = await get(
      `/invoice_payments?limit=1&payment[type]=payment_intent&payment[payment_intent]=${encodeURIComponent(payment)}`,
    );
    invoice = idOf(paid?.data?.[0]?.invoice);
  }
  if (!invoice) return null;
  const inv = await get(`/invoices/${encodeURIComponent(invoice)}`);
  return idOf(inv?.subscription) || idOf(inv?.parent?.subscription_details?.subscription);
}
