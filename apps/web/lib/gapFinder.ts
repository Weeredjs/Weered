// The gap finder (James 2026-12-15): what a group could add, sized from its
// census and the plan's terms. Counts and dollars only, never who: a census was
// given to run the group plan, so nobody is picked out of it here. It runs in
// the browser beside the census room, and nothing is sent anywhere.
//
// Life and disability can't be waived: someone who waived health and dental for
// a spouse's plan still carries both, so everyone on the census counts for them.
import { AGE_BANDS, type Member } from "./census";

export type PlanTerms = {
  lifeBasis: "multiple" | "flat";
  /** Times salary, or a flat amount for everyone. */
  lifeMultiple: number | null;
  lifeFlat: number | null;
  /** The most life the plan pays, and the most it gives without health questions. */
  lifeMax: number | null;
  lifeNem: number | null;
  lifeReduceAge: number | null;
  ltd: boolean;
  ltdPercent: number | null;
  /** Both a month. */
  ltdMax: number | null;
  ltdNem: number | null;
  ltdEndAge: number | null;
  dependentLife: boolean;
  optionalLife: boolean;
  criticalIllness: boolean;
};

export const START_TERMS: PlanTerms = {
  lifeBasis: "multiple",
  lifeMultiple: 2,
  lifeFlat: null,
  lifeMax: null,
  lifeNem: null,
  lifeReduceAge: 65,
  ltd: true,
  ltdPercent: 66.67,
  ltdMax: null,
  ltdNem: null,
  ltdEndAge: 65,
  dependentLife: true,
  optionalLife: false,
  criticalIllness: false,
};

export type Gap = {
  id: string;
  title: string;
  /** Members this opening touches. */
  n: number;
  /** What it adds up to, when it has a size. */
  amount?: number;
  per?: "volume" | "month";
  note: string;
};

export type GapResult = {
  gaps: Gap[];
  /** Life above the plan's maximum, by age: what a quote is run on. */
  bands: { label: string; n: number; amount: number }[];
  /** What couldn't be counted, and why. */
  notes: string[];
};

const has = (n: number | null): n is number => n != null && Number.isFinite(n) && n > 0;
/** Life is written in thousands, rounded up. */
const thousand = (n: number) => Math.ceil(n / 1000 - 1e-9) * 1000;
const people = (n: number) => `${n} ${n === 1 ? "member" : "members"}`;

/** A salary the plan's schedule can use: an hourly wage in the column isn't one. */
const annual = (m: Member) => (m.salary != null && m.salary >= 300 ? m.salary : null);

export function findGaps(members: Member[], t: PlanTerms): GapResult {
  const gaps: Gap[] = [];
  const notes: string[] = [];
  const add = (g: Gap) => {
    if (g.n > 0) gaps.push(g);
  };
  const sum = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0));

  // Life: what the schedule gives each person, against where the plan stops.
  const reduced = (m: Member) => has(t.lifeReduceAge) && m.age != null && m.age >= t.lifeReduceAge;
  const scheduled = members
    .filter((m) => !reduced(m))
    .map((m) => {
      if (t.lifeBasis === "flat") return { m, life: has(t.lifeFlat) ? t.lifeFlat : null };
      const pay = annual(m);
      return {
        m,
        life: pay != null && has(t.lifeMultiple) ? thousand(pay * t.lifeMultiple) : null,
      };
    })
    .filter((x): x is { m: Member; life: number } => x.life != null);
  const overMax = has(t.lifeMax) ? scheduled.filter((x) => x.life > t.lifeMax!) : [];
  add({
    id: "life-max",
    title: "Life stops at the plan maximum",
    n: overMax.length,
    amount: sum(overMax.map((x) => x.life - t.lifeMax!)),
    per: "volume",
    note: "The schedule gives them more life than the plan pays.",
  });
  if (has(t.lifeNem)) {
    const cap = (life: number) => (has(t.lifeMax) ? Math.min(life, t.lifeMax) : life);
    const overNem = scheduled.filter((x) => cap(x.life) > t.lifeNem!);
    add({
      id: "life-nem",
      title: "Life above the non-evidence maximum",
      n: overNem.length,
      amount: sum(overNem.map((x) => cap(x.life) - t.lifeNem!)),
      per: "volume",
      note: "Theirs only if they were approved. Worth checking who never answered the health questions.",
    });
  }

  // Disability, the same way. Anyone past its end age has none to top up.
  if (t.ltd && has(t.ltdPercent)) {
    const paid = members
      .filter((m) => !(has(t.ltdEndAge) && m.age != null && m.age >= t.ltdEndAge))
      .map((m) => annual(m))
      .filter((p): p is number => p != null)
      .map((p) => (p / 12) * (t.ltdPercent! / 100));
    const overLtd = has(t.ltdMax) ? paid.filter((b) => b > t.ltdMax!) : [];
    add({
      id: "ltd-max",
      title: "LTD stops at the monthly maximum",
      n: overLtd.length,
      amount: sum(overLtd.map((b) => b - t.ltdMax!)),
      per: "month",
      note: `Their pay calls for more than the plan pays at ${t.ltdPercent}%.`,
    });
    if (has(t.ltdNem)) {
      const cap = (b: number) => (has(t.ltdMax) ? Math.min(b, t.ltdMax) : b);
      const overNem = paid.filter((b) => cap(b) > t.ltdNem!);
      add({
        id: "ltd-nem",
        title: "LTD above the non-evidence maximum",
        n: overNem.length,
        amount: sum(overNem.map((b) => cap(b) - t.ltdNem!)),
        per: "month",
        note: "Theirs only if they were approved.",
      });
    }
  }

  // Who reaches an age where cover drops. Someone aged one under it on the
  // effective date gets there within the year; two under, within two.
  const reaches = (age: number, years: number) =>
    members.filter((m) => m.age != null && m.age < age && m.age >= age - years).length;
  const ageGap = (id: string, age: number, what: string) => {
    const soon = reaches(age, 1);
    const later = reaches(age, 2);
    add({
      id,
      title: `${what} at ${age}`,
      n: later,
      note:
        later === soon
          ? "All within 12 months of the effective date."
          : `${soon || "None"} within 12 months, ${later} within 24.`,
    });
  };
  if (has(t.lifeReduceAge)) ageGap("life-age", t.lifeReduceAge, "Life reduces");
  if (t.ltd && has(t.ltdEndAge)) ageGap("ltd-age", t.ltdEndAge, "LTD ends");

  // Lines the plan doesn't have.
  const withFamily = members.filter((m) => m.coverage === "couple" || m.coverage === "family");
  if (!t.dependentLife)
    add({
      id: "dep-life",
      title: "No dependent life",
      n: withFamily.length,
      note: "Members with a spouse or children on the plan, and no life on them.",
    });
  if (!t.optionalLife)
    add({
      id: "opt-life",
      title: "No optional life",
      n: members.length,
      note: "Nobody can buy more life through the plan.",
    });
  if (!t.criticalIllness)
    add({
      id: "ci",
      title: "No critical illness",
      n: members.length,
      note: "The plan pays nothing on a diagnosis.",
    });
  if (!t.ltd)
    add({
      id: "no-ltd",
      title: "No long-term disability",
      n: members.length,
      note: "Nobody's income is covered if they can't work.",
    });

  const noPay = members.filter((m) => annual(m) == null).length;
  if (noPay && (t.lifeBasis === "multiple" || t.ltd))
    notes.push(
      `${people(noPay)} left out of the ${t.lifeBasis === "multiple" ? (t.ltd ? "life and LTD" : "life") : "LTD"} counts: no annual salary.`,
    );
  const noAge = members.filter((m) => m.age == null).length;
  if (noAge) notes.push(`${people(noAge)} left out of the age counts: no birth date or age.`);
  const waived = members.filter((m) => m.coverage === "waived").length;
  if (waived)
    notes.push(
      `${people(waived)} waived health and dental. They still count for life and disability${t.dependentLife ? "" : ", and may have a family the census doesn't show"}.`,
    );
  if (t.lifeBasis === "multiple" && has(t.lifeMultiple) && !has(t.lifeMax) && !has(t.lifeNem))
    notes.push("Add the life maximum to size the life above it.");
  if (t.ltd && !has(t.ltdMax))
    notes.push("Add the LTD monthly maximum to size the income above it.");

  return {
    gaps,
    bands: AGE_BANDS.map((b) => {
      const inBand = overMax.filter((x) => x.m.age != null && x.m.age >= b.lo && x.m.age <= b.hi);
      return {
        label: b.label,
        n: inBand.length,
        amount: sum(inBand.map((x) => x.life - t.lifeMax!)),
      };
    }).filter((b) => b.n > 0),
    notes,
  };
}

/** The result as text to paste: counts and dollars, the same as on the page. */
export function gapText(r: GapResult, effective: string): string {
  const money = (n: number) =>
    n.toLocaleString("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });
  return [
    `What this group could add, as of ${effective}`,
    "",
    ...r.gaps.map(
      (g) =>
        `- ${g.title}: ${people(g.n)}${
          g.amount ? `, ${money(g.amount)}${g.per === "month" ? " a month" : " of life"}` : ""
        }. ${g.note}`,
    ),
    ...(r.notes.length ? ["", ...r.notes] : []),
  ].join("\n");
}
