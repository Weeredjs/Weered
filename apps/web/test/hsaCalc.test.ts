import { describe, expect, it } from "vitest";
import { hsaVsPay } from "../lib/hsaCalc";

// Reply All's HSA calculator (2026-12-04), worked by hand on $3,000 of care,
// a 10% administrator's fee and a 35% marginal rate.
describe("an HSA against paying the care out of pay", () => {
  it("charges Nova Scotia's 14% HST on the fee and nothing on the claims", () => {
    const r = hsaVsPay({ province: "NS", claims: 3000, feePct: 10, marginalPct: 35 });
    expect(r).toMatchObject({
      fee: 300,
      feeTax: 42,
      claimsSalesTax: 0,
      premiumTax: 0,
      hsaCost: 3342,
    });
    expect(r.feeTaxLabel).toBe("14% HST");
    expect(r.payNeeded).toBe(4615.38);
    expect(r.payTax).toBe(1615.38);
    expect(r.saving).toBe(1273.38);
    expect(r.hsaPerDollar).toBe(1.114);
    expect(r.payPerDollar).toBe(1.538);
  });

  it("adds Ontario's 8% on the claims and 2% premium tax on claims and fee", () => {
    const r = hsaVsPay({ province: "ON", claims: 3000, feePct: 10, marginalPct: 35 });
    expect(r).toMatchObject({
      fee: 300,
      feeTax: 39,
      claimsSalesTax: 240,
      premiumTax: 66,
      hsaCost: 3645,
    });
    expect(r.saving).toBe(970.38);
  });

  it("charges GST alone in Alberta, and flags British Columbia's PST to confirm", () => {
    expect(hsaVsPay({ province: "AB", claims: 3000, feePct: 10, marginalPct: 35 }).hsaCost).toBe(
      3315,
    );
    expect(
      hsaVsPay({ province: "AB", claims: 3000, feePct: 10, marginalPct: 35 }).pstToConfirm,
    ).toBe(false);
    expect(
      hsaVsPay({ province: "BC", claims: 3000, feePct: 10, marginalPct: 35 }).pstToConfirm,
    ).toBe(true);
  });

  it("says nothing is saved when there's no tax on pay to save", () => {
    const r = hsaVsPay({ province: "NS", claims: 1000, feePct: 10, marginalPct: 0 });
    expect(r.payNeeded).toBe(1000);
    expect(r.saving).toBe(-114);
  });
});
