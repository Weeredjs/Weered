import { describe, expect, it } from "vitest";
import { APPEAL_SYSTEM, appealUserMessage, readAppeal } from "../../src/lib/appealLetter";

// Reply All's appeal-letter tool (2026-12-04).
const FORM = {
  kind: "ltd_termination",
  writer: "advisor",
  level: "final",
  insurer: "Example Life",
  decisionDate: "2026-11-02",
  reasonGiven:
    "You are able to perform the duties of any occupation for which you are reasonably suited.",
  whyWrong:
    "The functional abilities form from the family doctor says she can sit for 20 minutes at a time.",
  enclosed: "Updated functional abilities form",
  outcome: "Reinstate benefits from the date they stopped",
};

describe("the appeal form", () => {
  it("takes a complete form and clips what's too long", () => {
    const r = readAppeal({ ...FORM, insurer: "x".repeat(500) });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.input.insurer).toHaveLength(120);
  });

  it("asks for the insurer's reason and why it's wrong", () => {
    expect(readAppeal({ ...FORM, reasonGiven: "" })).toMatchObject({ ok: false });
    expect(readAppeal({ ...FORM, whyWrong: "no" })).toMatchObject({ ok: false });
    expect(readAppeal({ ...FORM, kind: "car_insurance" })).toMatchObject({
      ok: false,
      message: "Pick what the insurer decided.",
    });
  });

  it("hands the model the case as labelled facts", () => {
    const r = readAppeal(FORM);
    if (!r.ok) throw new Error("form");
    const m = appealUserMessage(r.input);
    expect(m).toContain("Appeal level: The insurer's final level of review");
    expect(m).toContain("Who is writing: Their broker or advisor");
    expect(m).toContain("any occupation for which you are reasonably suited");
  });

  it("never lets the model make up facts or cite law", () => {
    expect(APPEAL_SYSTEM).toContain("Never invent a diagnosis");
    expect(APPEAL_SYSTEM).toContain("Never cite a statute");
    expect(APPEAL_SYSTEM).toContain("OmbudService for Life and Health Insurance");
  });
});
