import { describe, expect, it } from "vitest";
import { experienceLine, planTotal } from "../lib/renewalMath";

// Fathom Build's worked example (renewal-check-spec.md, 2026-12-06), to the
// tenth of a percent: health +19.9%, dental +4.0%, the plan +9.7%.
describe("a renewal, line by line", () => {
  const health = experienceLine({
    premium: 120000,
    claims: 96000,
    pooled: 0,
    ibnr: 5,
    trend: 10,
    months: 16,
    target: 75,
    credibility: 60,
    manual: 9,
  })!;
  const dental = experienceLine({
    premium: 60000,
    claims: 42000,
    pooled: 0,
    ibnr: 2.5,
    trend: 6,
    months: 16,
    target: 75,
    credibility: 60,
    manual: 5,
  })!;

  it("works an experience line the carriers' way", () => {
    expect(Math.round(health.incurred)).toBe(100800);
    expect(Math.round(health.trended)).toBe(114459);
    expect(health.lossRatio).toBeCloseTo(0.954, 3);
    expect(health.experience).toBeCloseTo(0.272, 3);
    expect(health.change).toBeCloseTo(0.199, 3);
    expect(Math.round(dental.trended)).toBe(46528);
    expect(dental.change).toBeCloseTo(0.04, 3);
  });

  it("takes pooled claims out before the reserve", () => {
    const p = experienceLine({
      premium: 120000,
      claims: 96000,
      pooled: 20000,
      ibnr: 5,
      trend: 10,
      months: 16,
      target: 75,
      credibility: 100,
      manual: 0,
    })!;
    expect(Math.round(p.incurred)).toBe(79800);
  });

  it("weights the plan by premium", () => {
    const t = planTotal([
      { premium: 120000, change: health.change },
      { premium: 60000, change: dental.change },
      { premium: 30000, change: 0 },
      { premium: 40000, change: -0.05 },
    ]);
    expect(t.before).toBe(250000);
    expect(Math.round(t.after)).toBe(274310);
    expect(t.change).toBeCloseTo(0.097, 3);
  });
});
