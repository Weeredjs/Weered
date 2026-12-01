import { describe, expect, it } from "vitest";
import { officeTitle } from "../components/office/OfficeBrand";

// The network's placeholder brand on the office's host (2026-12-01): a tab
// says Reply All, never Weered.
describe("an office page's title", () => {
  it("takes Reply All in place of Weered", () => {
    expect(officeTitle("The Commons | Weered")).toBe("The Commons · Reply All");
    expect(officeTitle("The Commons — Weered")).toBe("The Commons · Reply All");
    expect(officeTitle("Weered: Real-Time Community Platform")).toBe("Reply All");
  });

  it("leaves one that already says it, and signs one that names no one", () => {
    expect(officeTitle("Ravelstone Benefits · Reply All")).toBe("Ravelstone Benefits · Reply All");
    expect(officeTitle("Lounge")).toBe("Lounge · Reply All");
  });
});
