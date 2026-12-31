import { describe, expect, it } from "vitest";
import { APPEAL_SYSTEM, appealUserMessage, readAppeal } from "../../src/lib/appealLetter";

// Reply All's renewal appeal tool: renewals only, never a declined claim.
const FORM = {
  carrier: "Example Life",
  effective: "2027-02-01",
  lives: "38",
  lines: [
    { line: "Extended health", asked: "+24%", target: "+9%" },
    { line: "Dental", asked: "+8%", target: "+4%" },
    { line: "", asked: "+5%", target: "" },
  ],
  basis: "Trend 12%, TLR 82%, credibility 60%.",
  grounds: ["large_claim", "trend", "large_claim", "not_a_ground"],
  detail: "A $48,000 drug claim ended in August.",
  outcome: "Health at +9%, dental at +4%",
  tone: "collaborative",
};

describe("the renewal appeal form", () => {
  it("keeps real lines and known grounds, once each", () => {
    const r = readAppeal(FORM);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.input.lines).toHaveLength(2);
    expect(r.input.grounds).toEqual(["large_claim", "trend"]);
  });

  it("takes only tones and grounds from its own lists", () => {
    expect(readAppeal({ ...FORM, tone: "constructor" }).ok).toBe(false);
    const r = readAppeal({ ...FORM, grounds: ["toString", "trend"] });
    expect(r.ok && r.input.grounds).toEqual(["trend"]);
  });

  it("asks for a line and the grounds", () => {
    expect(readAppeal({ ...FORM, lines: [] })).toMatchObject({ ok: false });
    expect(readAppeal({ ...FORM, grounds: [], detail: "" })).toMatchObject({ ok: false });
    expect(readAppeal({ ...FORM, tone: "angry" })).toMatchObject({ ok: false });
  });

  it("hands the model the renewal as labelled facts", () => {
    const r = readAppeal(FORM);
    if (!r.ok) throw new Error("form");
    const m = appealUserMessage(r.input);
    expect(m).toContain("- Extended health: asked +24%; target +9%");
    expect(m).toContain("Trend 12%, TLR 82%");
    expect(m).toContain("- A large claim that has ended or won't recur");
  });

  it("never lets the model invent figures or name a member", () => {
    expect(APPEAL_SYSTEM).toContain("Never invent a number");
    expect(APPEAL_SYSTEM).toContain("Never name or describe an individual member");
  });
});
