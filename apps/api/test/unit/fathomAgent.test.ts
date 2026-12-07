import { describe, expect, it } from "vitest";
import {
  fathomQuestion,
  FATHOM_PRESENCE,
  buildFathomPrompt,
  trimToSentence,
} from "../../src/lib/fathomAgent";

// Fathom on Reply All's floors (2026-12-04).
describe("Fathom on a floor's chat", () => {
  it("hears @fathom anywhere and /ask at the start, and nothing else", () => {
    expect(fathomQuestion("@fathom is LTD taxable if the employee pays?")).toBe(
      "is LTD taxable if the employee pays?",
    );
    expect(fathomQuestion("hey @Fathom what's a pooling charge")).toBe(
      "hey  what's a pooling charge",
    );
    expect(fathomQuestion("/ask what is IBNR")).toBe("what is IBNR");
    expect(fathomQuestion("I use fathom at work")).toBeNull();
    expect(fathomQuestion("@fathomless depths")).toBeNull();
    // What the mention list wrote for Fathom until 2026-12-07 (James: "no response").
    expect(fathomQuestion("@operator hi")).toBe("hi");
    expect(fathomQuestion("@operators unite")).toBeNull();
  });

  it("ends an answer cut off at the limit on its last full sentence", () => {
    const t = "Employer-paid life is a taxable benefit. Health and dental are not. The prem";
    expect(trimToSentence(t, true)).toBe(
      "Employer-paid life is a taxable benefit. Health and dental are not.",
    );
    expect(trimToSentence(t, false)).toBe(t);
  });

  it("stands in the Operator's place, so head counts leave it out", () => {
    expect(FATHOM_PRESENCE.id).toBe("operator");
    expect(FATHOM_PRESENCE.name).toBe("Fathom");
    // Picked from the mention list, it writes the name it answers to.
    expect(FATHOM_PRESENCE.usernameKey).toBe("fathom");
  });

  it("names the floor and keeps its rules", () => {
    const p = buildFathomPrompt("The Commons");
    expect(p).toContain('"The Commons"');
    expect(p).toContain("Never invent a number");
    expect(p).toContain("replyall.group/tools/paycheque");
  });
});
