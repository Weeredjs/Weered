// What a group benefits plan does to one employee's paycheque (Reply All's
// first tool, 2026-12-04; the same rules as Fathom's "What your employees
// pay", lib/pricing/employeeCost.ts there). From the plan's rates and the
// share the company pays: each line's monthly premium, the province's tax on
// premiums, who pays what, what comes off each paycheque, and the company's
// share of group life, which the employee is taxed on.
//
//   Health, dental and anything flat (an EAP, virtual care): a monthly premium
//   for the employee's tier, as the rate sheet prints it.
//   Life and AD&D: a multiple of salary to a maximum, at a rate per $1,000.
//   LTD: a share of monthly earnings to a maximum, at a rate per $100 of
//   monthly benefit. STD: a share of weekly earnings to a maximum, at a rate
//   per $10 of weekly benefit (monthly).
//
// Taxes on premiums (Fathom's sourced table, lib/model/factors.ts there):
// Ontario 8% on every group premium; Manitoba 7% on life, AD&D, disability and
// critical illness only; none elsewhere. Quebec isn't covered: its rules
// differ (health and dental paid by the company are taxable there).
//
// Taxable benefit (outside Quebec): the company's share of group term life,
// with the tax on it. Health, dental, AD&D and disability premiums the company
// pays are not taxable to the employee; disability benefits are, when the
// company pays any part of that premium.

export type Province =
  | "NL"
  | "PE"
  | "NS"
  | "NB"
  | "ON"
  | "MB"
  | "SK"
  | "AB"
  | "BC"
  | "YT"
  | "NT"
  | "NU";

export const PROVINCES: { id: Province; name: string }[] = [
  { id: "NL", name: "Newfoundland and Labrador" },
  { id: "PE", name: "Prince Edward Island" },
  { id: "NS", name: "Nova Scotia" },
  { id: "NB", name: "New Brunswick" },
  { id: "ON", name: "Ontario" },
  { id: "MB", name: "Manitoba" },
  { id: "SK", name: "Saskatchewan" },
  { id: "AB", name: "Alberta" },
  { id: "BC", name: "British Columbia" },
  { id: "YT", name: "Yukon" },
  { id: "NT", name: "Northwest Territories" },
  { id: "NU", name: "Nunavut" },
];

export const PAY_SCHEDULES = [
  { periods: 52, label: "Weekly (52)" },
  { periods: 26, label: "Every two weeks (26)" },
  { periods: 24, label: "Twice a month (24)" },
  { periods: 12, label: "Monthly (12)" },
] as const;

export type LineId = "health" | "dental" | "other" | "life" | "add" | "ltd" | "std";

export const LINE_LABEL: Record<LineId, string> = {
  health: "Health",
  dental: "Dental",
  other: "Other flat lines (EAP, virtual care)",
  life: "Life",
  add: "AD&D",
  ltd: "Long term disability",
  std: "Short term disability",
};

/** The lines a province taxes, and at what rate (%). */
const PREMIUM_TAX: Partial<Record<Province, { pct: number; lines: LineId[] }>> = {
  ON: { pct: 8, lines: ["health", "dental", "other", "life", "add", "ltd", "std"] },
  MB: { pct: 7, lines: ["life", "add", "ltd", "std"] },
};

export function premiumTaxPct(province: Province, line: LineId): number {
  const t = PREMIUM_TAX[province];
  return t && t.lines.includes(line) ? t.pct : 0;
}

/** Everything the calculator reads. A null rate: that line isn't on the plan. */
export type PlanInput = {
  province: Province;
  payPeriods: number;
  salary: number;
  health: number | null;
  dental: number | null;
  other: number | null;
  lifeMultiple: number | null;
  lifeMax: number | null;
  lifeRate: number | null;
  addRate: number | null;
  ltdPct: number | null;
  ltdMax: number | null;
  ltdRate: number | null;
  stdPct: number | null;
  stdMax: number | null;
  stdRate: number | null;
  /** The company's share of each line, 0 to 100. */
  employerPct: Record<LineId, number>;
  /** The employee's marginal tax rate (%), when they want the tax on the taxable benefit. */
  marginalPct: number | null;
};

export type Line = {
  id: LineId;
  label: string;
  /** What it insures, in words: "$65,000 of life", "$3,611/month". */
  basis: string;
  premium: number;
  taxPct: number;
  tax: number;
  total: number;
  employerPct: number;
  company: number;
  employee: number;
};

export type PaychequeResult = {
  lines: Line[];
  monthly: { premium: number; tax: number; total: number; company: number; employee: number };
  perPay: {
    deduction: number;
    taxableBenefit: number;
    taxOnBenefit: number | null;
    takeHomeChange: number;
  };
  yearly: { deduction: number; taxableBenefit: number; company: number };
  disability: { ltd: "taxable" | "tax-free" | null; std: "taxable" | "tax-free" | null };
};

const cents = (n: number) => Math.round(n * 100) / 100;
const pos = (n: number | null): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
const money0 = (n: number) => `$${Math.round(n).toLocaleString("en-CA")}`;

export function paycheque(p: PlanInput): PaychequeResult {
  const salary = Math.max(0, p.salary || 0);
  const raw: { id: LineId; premium: number; basis: string }[] = [];

  if (pos(p.health)) raw.push({ id: "health", premium: p.health, basis: "the tier's rate" });
  if (pos(p.dental)) raw.push({ id: "dental", premium: p.dental, basis: "the tier's rate" });
  if (pos(p.other)) raw.push({ id: "other", premium: p.other, basis: "per employee" });

  // Life and AD&D insure the same amount here: a multiple of salary, capped.
  const lifeVolume =
    pos(p.lifeMultiple) && salary > 0
      ? Math.min(p.lifeMultiple * salary, pos(p.lifeMax) ? p.lifeMax : Infinity)
      : 0;
  if (lifeVolume > 0 && pos(p.lifeRate))
    raw.push({
      id: "life",
      premium: (lifeVolume / 1000) * p.lifeRate,
      basis: `${money0(lifeVolume)} of cover`,
    });
  if (lifeVolume > 0 && pos(p.addRate))
    raw.push({
      id: "add",
      premium: (lifeVolume / 1000) * p.addRate,
      basis: `${money0(lifeVolume)} of cover`,
    });

  if (pos(p.ltdPct) && pos(p.ltdRate) && salary > 0) {
    const benefit = Math.min(((p.ltdPct / 100) * salary) / 12, pos(p.ltdMax) ? p.ltdMax : Infinity);
    raw.push({
      id: "ltd",
      premium: (benefit / 100) * p.ltdRate,
      basis: `${money0(benefit)} a month`,
    });
  }
  if (pos(p.stdPct) && pos(p.stdRate) && salary > 0) {
    const benefit = Math.min(((p.stdPct / 100) * salary) / 52, pos(p.stdMax) ? p.stdMax : Infinity);
    raw.push({
      id: "std",
      premium: (benefit / 10) * p.stdRate,
      basis: `${money0(benefit)} a week`,
    });
  }

  const lines: Line[] = raw.map((r) => {
    const taxPct = premiumTaxPct(p.province, r.id);
    const premium = cents(r.premium);
    const tax = cents((premium * taxPct) / 100);
    const total = cents(premium + tax);
    const employerPct = Math.min(100, Math.max(0, p.employerPct[r.id] ?? 0));
    const company = cents((total * employerPct) / 100);
    return {
      id: r.id,
      label: LINE_LABEL[r.id],
      basis: r.basis,
      premium,
      taxPct,
      tax,
      total,
      employerPct,
      company,
      employee: cents(total - company),
    };
  });

  const sum = (k: "premium" | "tax" | "total" | "company" | "employee") =>
    cents(lines.reduce((a, l) => a + l[k], 0));
  const monthly = {
    premium: sum("premium"),
    tax: sum("tax"),
    total: sum("total"),
    company: sum("company"),
    employee: sum("employee"),
  };

  const periods = p.payPeriods > 0 ? p.payPeriods : 26;
  const perPayOf = (m: number) => cents((m * 12) / periods);
  const lifeCompany = lines.find((l) => l.id === "life")?.company || 0;
  const deduction = perPayOf(monthly.employee);
  const taxableBenefit = perPayOf(lifeCompany);
  const taxOnBenefit =
    typeof p.marginalPct === "number" && p.marginalPct > 0
      ? cents((taxableBenefit * Math.min(p.marginalPct, 100)) / 100)
      : null;

  const disabilityTax = (id: "ltd" | "std") => {
    const l = lines.find((x) => x.id === id);
    if (!l) return null;
    return l.employerPct > 0 ? "taxable" : "tax-free";
  };

  return {
    lines,
    monthly,
    perPay: {
      deduction,
      taxableBenefit,
      taxOnBenefit,
      takeHomeChange: cents(deduction + (taxOnBenefit || 0)),
    },
    yearly: {
      deduction: cents(monthly.employee * 12),
      taxableBenefit: cents(lifeCompany * 12),
      company: cents(monthly.company * 12),
    },
    disability: { ltd: disabilityTax("ltd"), std: disabilityTax("std") },
  };
}
