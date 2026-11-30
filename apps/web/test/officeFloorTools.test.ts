import { describe, it, expect } from "vitest";
import { dollars, inDollars, renewalCheck, signedPct } from "../lib/renewalMath";
import { CARRIERS, findCarriers } from "../lib/officeCarriers";
import { ago, daysToJanuary } from "../lib/officeWire";

// The landing floor's tools (2026-11-30).
describe("the renewal check", () => {
  it("blends what the claims call for with the manual rate, by credibility", () => {
    const r = renewalCheck({
      premium: 240_000,
      claims: 204_000,
      trend: 8,
      target: 80,
      credibility: 60,
      manual: 10,
    })!;
    expect(r.lossRatio).toBeCloseTo(0.85, 6);
    // 204,000 x 1.08 / (240,000 x 0.80) - 1
    expect(r.experience).toBeCloseTo(0.1475, 6);
    expect(r.fromClaims).toBeCloseTo(0.0885, 6);
    expect(r.fromManual).toBeCloseTo(0.04, 6);
    expect(r.blended).toBeCloseTo(0.1285, 6);
  });

  it("is all manual at no credibility and all claims at full", () => {
    const base = { premium: 100_000, claims: 60_000, trend: 0, target: 80, manual: 12 };
    expect(renewalCheck({ ...base, credibility: 0 })!.blended).toBeCloseTo(0.12, 6);
    expect(renewalCheck({ ...base, credibility: 100 })!.blended).toBeCloseTo(-0.25, 6);
    expect(renewalCheck({ ...base, credibility: 250 })!.blended).toBeCloseTo(-0.25, 6);
  });

  it("gives nothing without a premium or a target", () => {
    const base = { claims: 1, trend: 0, credibility: 50, manual: 0 };
    expect(renewalCheck({ ...base, premium: 0, target: 80 })).toBeNull();
    expect(renewalCheck({ ...base, premium: 100, target: 0 })).toBeNull();
  });

  it("puts a percentage in dollars", () => {
    const d = inDollars({ monthly: 20_000, change: 12.9, employerShare: 50, members: 40 });
    expect(d.monthlyChange).toBeCloseTo(2580, 6);
    expect(d.annualChange).toBeCloseTo(30_960, 6);
    expect(d.newMonthly).toBeCloseTo(22_580, 6);
    expect(d.employerMonthly).toBeCloseTo(1290, 6);
    expect(d.perMember).toBeCloseTo(64.5, 6);
    expect(inDollars({ monthly: 1000, change: 5, employerShare: 50, members: 0 }).perMember).toBe(
      null,
    );
  });

  it("writes figures the way a renewal does", () => {
    expect(signedPct(0.1285)).toBe("+12.9%");
    expect(signedPct(-0.03)).toBe("−3.0%");
    expect(signedPct(0.0001)).toBe("0.0%");
    expect(dollars(30_960)).toBe("$30,960");
    expect(dollars(-1290.4)).toBe("−$1,290");
  });
});

describe("the insurer desk", () => {
  it("links only to https pages, each insurer once", () => {
    const ids = new Set<string>();
    for (const c of CARRIERS) {
      expect(ids.has(c.id)).toBe(false);
      ids.add(c.id);
      expect(c.mark.length).toBe(2);
      for (const u of [c.hub, ...c.doors.map((d) => d.url)]) {
        expect(u.startsWith("https://")).toBe(true);
        expect(() => new URL(u)).not.toThrow();
      }
      expect(c.doors.length).toBeGreaterThan(0);
    }
  });

  it("finds by name and puts pinned insurers first", () => {
    expect(findCarriers("life", []).map((c) => c.id)).toEqual([
      "canada-life",
      "manulife",
      "sun-life",
      "empire",
    ]);
    expect(findCarriers("", ["empire"])[0].id).toBe("empire");
    expect(findCarriers("zzz", [])).toEqual([]);
  });
});

describe("the wire's small print", () => {
  it("says how long ago, short", () => {
    const now = Date.parse("2026-11-30T15:00:00Z");
    expect(ago("2026-11-30T14:48:00Z", now)).toBe("12 min");
    expect(ago("2026-11-30T12:00:00Z", now)).toBe("3 h");
    expect(ago("2026-11-28T15:00:00Z", now)).toBe("2 d");
    expect(ago("nonsense", now)).toBe("");
  });

  it("counts the days to January 1", () => {
    expect(daysToJanuary(new Date(2026, 10, 30, 9))).toBe(32);
    expect(daysToJanuary(new Date(2026, 11, 31, 23))).toBe(1);
    expect(daysToJanuary(new Date(2027, 0, 1, 0))).toBe(365);
  });
});
