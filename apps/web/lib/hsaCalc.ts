// A health spending account against paying the same care out of pay (Reply
// All's second tool, 2026-12-04). The taxes are Fathom's sourced ones
// (lib/pricing/hsaTax.ts and lib/model/factors.ts there):
//
//   the administrator's fee carries the province's GST/HST: 13% HST Ontario,
//   14% Nova Scotia (since April 2025), 15% New Brunswick, Newfoundland and
//   Labrador and Prince Edward Island, 5% GST elsewhere (British Columbia,
//   Saskatchewan and Manitoba may add provincial sales tax: to confirm);
//   Ontario adds 8% retail sales tax on the claims the account pays, and 2%
//   premium tax on its claims and fees.
//
// Fathom leaves Ontario's 8% out when it sets an account beside insured
// premiums, which carry it too. Here the other side is paying personally,
// which carries none, so it's counted.
//
// Paying personally takes pre-tax pay of claims ÷ (1 − marginal rate) for the
// employee to have the claims left after tax. Both that pay and the account's
// cost are the company's deductible expenses, so the company's own tax rate
// doesn't change which costs less, and isn't asked.
import type { Province } from "./paycheque";

type FeeTax = { label: "GST" | "HST"; pct: number; pstToConfirm?: true };

const FEE_TAX: Record<Province, FeeTax> = {
  NS: { label: "HST", pct: 14 },
  NB: { label: "HST", pct: 15 },
  NL: { label: "HST", pct: 15 },
  PE: { label: "HST", pct: 15 },
  ON: { label: "HST", pct: 13 },
  AB: { label: "GST", pct: 5 },
  NT: { label: "GST", pct: 5 },
  NU: { label: "GST", pct: 5 },
  YT: { label: "GST", pct: 5 },
  BC: { label: "GST", pct: 5, pstToConfirm: true },
  SK: { label: "GST", pct: 5, pstToConfirm: true },
  MB: { label: "GST", pct: 5, pstToConfirm: true },
};

const CLAIMS_TAX: Partial<Record<Province, { salesPct: number; premiumPct: number }>> = {
  ON: { salesPct: 8, premiumPct: 2 },
};

export function feeTax(province: Province): FeeTax {
  return FEE_TAX[province];
}

export type HsaInput = {
  province: Province;
  /** The year's eligible health and dental costs, $. */
  claims: number;
  /** The administrator's fee, % of claims. */
  feePct: number;
  /** The employee's marginal tax rate, %. */
  marginalPct: number;
};

export type HsaResult = {
  claims: number;
  fee: number;
  feeTax: number;
  feeTaxLabel: string;
  claimsSalesTax: number;
  premiumTax: number;
  /** What the company spends through the account. */
  hsaCost: number;
  /** The pre-tax pay it takes to leave the employee the claims after tax. */
  payNeeded: number;
  /** The tax that pay carries. */
  payTax: number;
  saving: number;
  /** Cost per dollar of care, each way. */
  hsaPerDollar: number;
  payPerDollar: number;
  pstToConfirm: boolean;
};

const cents = (n: number) => Math.round(n * 100) / 100;

export function hsaVsPay(i: HsaInput): HsaResult {
  const claims = Math.max(0, i.claims || 0);
  const a = Math.max(0, i.feePct || 0) / 100;
  const ft = FEE_TAX[i.province];
  const ct = CLAIMS_TAX[i.province];
  const fee = cents(claims * a);
  const feeTaxAmt = cents((fee * ft.pct) / 100);
  const claimsSalesTax = cents((claims * (ct?.salesPct ?? 0)) / 100);
  const premiumTax = cents(((claims + fee) * (ct?.premiumPct ?? 0)) / 100);
  const hsaCost = cents(claims + fee + feeTaxAmt + claimsSalesTax + premiumTax);

  const m = Math.min(Math.max(i.marginalPct || 0, 0), 90) / 100;
  const payNeeded = cents(claims / (1 - m));
  const payTax = cents(payNeeded - claims);

  return {
    claims,
    fee,
    feeTax: feeTaxAmt,
    feeTaxLabel: `${ft.pct}% ${ft.label}`,
    claimsSalesTax,
    premiumTax,
    hsaCost,
    payNeeded,
    payTax,
    saving: cents(payNeeded - hsaCost),
    hsaPerDollar: claims > 0 ? Math.round((hsaCost / claims) * 1000) / 1000 : 0,
    payPerDollar: claims > 0 ? Math.round((payNeeded / claims) * 1000) / 1000 : 0,
    pstToConfirm: !!ft.pstToConfirm,
  };
}
