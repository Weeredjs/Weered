import { describe, expect, it } from "vitest";
import type { Member } from "../lib/census";
import { START_TERMS, findGaps, gapText, type PlanTerms } from "../lib/gapFinder";

// The gap finder (James 2026-12-15): counts and dollars, never who.
const m = (p: Partial<Member>): Member => ({
  row: 1,
  first: "Priya",
  last: "Nair",
  dob: null,
  age: 40,
  sex: "F",
  coverage: "single",
  salary: 60_000,
  occupation: "",
  province: "NS",
  hire: null,
  klass: "",
  ...p,
});
const FULL: PlanTerms = {
  ...START_TERMS,
  lifeMax: 150_000,
  lifeNem: 100_000,
  ltdPercent: 60,
  ltdMax: 4_000,
  ltdNem: 3_000,
  dependentLife: true,
  optionalLife: true,
  criticalIllness: true,
};
const gap = (members: Member[], t: PlanTerms, id: string) =>
  findGaps(members, t).gaps.find((g) => g.id === id);

describe("the gap finder", () => {
  it("sizes life above the plan's maximum and above its non-evidence maximum", () => {
    // 2 x 60,000 = 120,000; 2 x 90,250 = 180,500, written as 181,000.
    const group = [m({}), m({ salary: 90_250 }), m({ salary: 40_000 })];
    expect(gap(group, FULL, "life-max")).toMatchObject({ n: 1, amount: 31_000, per: "volume" });
    // 20,000 over for the first, and 150,000 - 100,000 for the one at the maximum.
    expect(gap(group, FULL, "life-nem")).toMatchObject({ n: 2, amount: 70_000 });
    expect(gap(group, { ...FULL, lifeMax: null }, "life-max")).toBeUndefined();
    expect(
      gap(group, { ...FULL, lifeBasis: "flat", lifeFlat: 50_000 }, "life-max"),
    ).toBeUndefined();
  });

  it("sizes the income LTD doesn't reach, a month", () => {
    // 60% of 100,000 is 5,000 a month; of 60,000, 3,000.
    const group = [m({}), m({ salary: 100_000 })];
    expect(gap(group, FULL, "ltd-max")).toMatchObject({ n: 1, amount: 1_000, per: "month" });
    expect(gap(group, FULL, "ltd-nem")).toMatchObject({ n: 1, amount: 1_000 });
    // Past the age LTD ends, there's none to top up.
    expect(gap([m({ salary: 100_000, age: 66 })], FULL, "ltd-max")).toBeUndefined();
  });

  it("counts someone who waived health and dental for life and LTD: those can't be waived", () => {
    const group = [m({ coverage: "waived", salary: 100_000 })];
    expect(gap(group, FULL, "life-max")).toMatchObject({ n: 1, amount: 50_000 });
    expect(gap(group, FULL, "ltd-max")).toMatchObject({ n: 1 });
    expect(findGaps(group, FULL).notes.join(" ")).toContain("still count for life and disability");
  });

  it("says who reaches an age in the next one and two years, and not who's past it", () => {
    const group = [64, 63, 62, 65, 70].map((age) => m({ age }));
    const g = gap(group, FULL, "ltd-age");
    expect(g).toMatchObject({ n: 2, note: "1 within 12 months, 2 within 24." });
  });

  it("names the lines a plan doesn't have, and only those", () => {
    const group = [m({ coverage: "family" }), m({ coverage: "couple" }), m({})];
    const none = { ...FULL, dependentLife: false, optionalLife: false, criticalIllness: false };
    expect(gap(group, none, "dep-life")!.n).toBe(2);
    expect(gap(group, none, "ci")!.n).toBe(3);
    expect(gap(group, FULL, "ci")).toBeUndefined();
    const noLtd = findGaps(group, { ...FULL, ltd: false }).gaps.map((g) => g.id);
    expect(noLtd).toContain("no-ltd");
    expect(noLtd).not.toContain("ltd-age");
  });

  it("leaves out pay it can't use, and says so", () => {
    const r = findGaps([m({ salary: null }), m({ salary: 24 }), m({ age: null })], FULL);
    expect(r.notes.join(" ")).toContain("2 members left out of the life and LTD counts");
    expect(r.notes.join(" ")).toContain("1 member left out of the age counts");
  });

  it("never carries a name", () => {
    const group = [m({ salary: 200_000 }), m({ salary: 200_000, age: 64, coverage: "waived" })];
    const r = findGaps(group, { ...FULL, criticalIllness: false });
    const all = JSON.stringify(r) + gapText(r, "2027-01-01");
    expect(all).not.toMatch(/Priya|Nair/);
    expect(gapText(r, "2027-01-01")).toContain(
      "Life stops at the plan maximum: 2 members, $500,000",
    );
  });
});
