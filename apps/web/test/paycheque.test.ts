import { describe, expect, it } from "vitest";
import { paycheque, premiumTaxPct, type PlanInput } from "../lib/paycheque";

// Reply All's paycheque calculator (2026-12-04): worked by hand, so a change
// to the arithmetic shows here before it reaches a broker.
const base = (over: Partial<PlanInput> = {}): PlanInput => ({
  province: "ON",
  payPeriods: 26,
  salary: 60_000,
  health: 200,
  dental: 100,
  other: null,
  lifeMultiple: 1,
  lifeMax: 100_000,
  lifeRate: 0.2,
  addRate: 0.03,
  ltdPct: 66.7,
  ltdMax: 5_000,
  ltdRate: 3,
  stdPct: null,
  stdMax: null,
  stdRate: null,
  employerPct: { health: 50, dental: 50, other: 0, life: 100, add: 100, ltd: 0, std: 0 },
  marginalPct: 30,
  ...over,
});

describe("what a plan does to a paycheque", () => {
  it("prices an Ontario employee line by line, with the 8% on every premium", () => {
    const r = paycheque(base());
    const by = Object.fromEntries(r.lines.map((l) => [l.id, l]));
    expect(by.health).toMatchObject({
      premium: 200,
      tax: 16,
      total: 216,
      company: 108,
      employee: 108,
    });
    expect(by.dental).toMatchObject({ total: 108, company: 54, employee: 54 });
    expect(by.life).toMatchObject({
      premium: 12,
      tax: 0.96,
      total: 12.96,
      company: 12.96,
      employee: 0,
    });
    expect(by.add).toMatchObject({ premium: 1.8, total: 1.94 });
    // 66.7% of $5,000 a month = $3,335 of benefit, at $3 per $100.
    expect(by.ltd).toMatchObject({ premium: 100.05, tax: 8, total: 108.05, employee: 108.05 });
    expect(r.monthly.employee).toBe(270.05);
    expect(r.perPay.deduction).toBe(124.64);
    // Only the company's share of life is a taxable benefit: $12.96 a month.
    expect(r.perPay.taxableBenefit).toBe(5.98);
    expect(r.perPay.taxOnBenefit).toBe(1.79);
    expect(r.perPay.takeHomeChange).toBe(126.43);
    expect(r.disability.ltd).toBe("tax-free");
    expect(r.disability.std).toBeNull();
  });

  it("taxes only life, AD&D and disability in Manitoba, and nothing in Nova Scotia", () => {
    expect(premiumTaxPct("MB", "health")).toBe(0);
    expect(premiumTaxPct("MB", "life")).toBe(7);
    expect(premiumTaxPct("NS", "life")).toBe(0);
    const mb = paycheque(base({ province: "MB" }));
    expect(mb.lines.find((l) => l.id === "health")?.total).toBe(200);
    expect(mb.lines.find((l) => l.id === "life")?.total).toBe(12.84);
    const ns = paycheque(base({ province: "NS" }));
    expect(ns.monthly.tax).toBe(0);
  });

  it("caps life at its maximum, and leaves out a line with no rate", () => {
    const r = paycheque(base({ salary: 150_000, lifeMultiple: 2, addRate: null }));
    const life = r.lines.find((l) => l.id === "life")!;
    expect(life.premium).toBe(20); // $100,000 maximum, not $300,000
    expect(life.basis).toBe("$100,000 of cover");
    expect(r.lines.some((l) => l.id === "add")).toBe(false);
  });

  it("makes disability benefits taxable once the company pays any of the premium", () => {
    const r = paycheque(
      base({
        stdPct: 66.7,
        stdMax: 1_000,
        stdRate: 0.5,
        employerPct: { health: 50, dental: 50, other: 0, life: 100, add: 100, ltd: 10, std: 100 },
      }),
    );
    expect(r.disability).toEqual({ ltd: "taxable", std: "taxable" });
    // $60,000 / 52 × 66.7% = $769.62 a week, at $0.50 per $10.
    expect(r.lines.find((l) => l.id === "std")?.premium).toBe(38.48);
  });

  it("leaves the tax on the benefit unsaid without a marginal rate", () => {
    const r = paycheque(base({ marginalPct: null }));
    expect(r.perPay.taxOnBenefit).toBeNull();
    expect(r.perPay.takeHomeChange).toBe(r.perPay.deduction);
  });
});
