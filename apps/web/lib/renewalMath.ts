// The renewal tools on the office's landing floor (James 2026-11-30: "moving
// tools"). The arithmetic every experience-rated group renewal prints, in its
// plainest form, so a broker can check a headline number in a few seconds:
//
//   experience = claims x (1 + trend) / (premium x target loss ratio) - 1
//   blended    = credibility x experience + (1 - credibility) x manual
//
// It is a check of the headline, not a rating: pooling, reserves, benefit by
// benefit splits and plan changes are left out, and the tool says so.

export type RenewalIn = {
  /** Paid premium for the experience period, dollars. */
  premium: number;
  /** Paid claims for the same period, dollars. */
  claims: number;
  /** Trend, percent. */
  trend: number;
  /** Target loss ratio, percent. */
  target: number;
  /** Credibility, percent. */
  credibility: number;
  /** What the carrier's manual rates call for, percent change. */
  manual: number;
};

export type RenewalOut = {
  /** Claims over premium, as a fraction. */
  lossRatio: number;
  /** The change the group's own claims call for, as a fraction. */
  experience: number;
  /** Points of the answer that come from the group's claims. */
  fromClaims: number;
  /** Points of the answer that come from the manual rate. */
  fromManual: number;
  /** The blended change, as a fraction. */
  blended: number;
};

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** The check, or null while the figures can't give one (no premium, no target). */
export function renewalCheck(i: RenewalIn): RenewalOut | null {
  const premium = num(i.premium);
  const claims = Math.max(0, num(i.claims));
  const target = num(i.target) / 100;
  if (premium <= 0 || target <= 0) return null;
  const z = clamp(num(i.credibility) / 100, 0, 1);
  const experience = (claims * (1 + num(i.trend) / 100)) / (premium * target) - 1;
  const fromClaims = z * experience;
  const fromManual = (1 - z) * (num(i.manual) / 100);
  return {
    lossRatio: claims / premium,
    experience,
    fromClaims,
    fromManual,
    blended: fromClaims + fromManual,
  };
}

export type DollarsIn = {
  /** Monthly premium today, dollars. */
  monthly: number;
  /** The change, percent. */
  change: number;
  /** The employer's share of the premium, percent. */
  employerShare: number;
  /** People on the plan. */
  members: number;
};

export type DollarsOut = {
  monthlyChange: number;
  annualChange: number;
  newMonthly: number;
  employerMonthly: number;
  membersMonthly: number;
  /** Per person on the plan, per month; null with nobody on it. */
  perMember: number | null;
};

/** What a percentage is in dollars. */
export function inDollars(i: DollarsIn): DollarsOut {
  const monthly = Math.max(0, num(i.monthly));
  const monthlyChange = monthly * (num(i.change) / 100);
  const share = clamp(num(i.employerShare) / 100, 0, 1);
  const members = Math.floor(num(i.members));
  return {
    monthlyChange,
    annualChange: monthlyChange * 12,
    newMonthly: monthly + monthlyChange,
    employerMonthly: monthlyChange * share,
    membersMonthly: monthlyChange * (1 - share),
    perMember: members > 0 ? monthlyChange / members : null,
  };
}

/** "+12.9%" / "-3.0%": a fraction as a signed percentage. */
export function signedPct(fraction: number, digits = 1): string {
  // Halves round away from zero, as printed renewals do (12.85 is 12.9, and
  // binary arithmetic would otherwise make it 12.8).
  const scale = 10 ** digits;
  const v = fraction * 100;
  const r = (Math.sign(v) * Math.round(Math.abs(v) * scale + 1e-9)) / scale;
  return `${r > 0 ? "+" : r < 0 ? "−" : ""}${Math.abs(r).toFixed(digits)}%`;
}

/** "$1,234" / "−$1,234": whole dollars. */
export function dollars(n: number): string {
  const r = Math.round(n);
  return `${r < 0 ? "−" : ""}$${Math.abs(r).toLocaleString("en-CA")}`;
}
