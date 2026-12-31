import { describe, expect, it } from "vitest";
import { shiftOntoScreen } from "../lib/keepOnScreen";

// Reply All's colours menu and a room's Q&A, where they opened on a 412px phone
// (reported 2026-12-14).
describe("a panel kept on the screen", () => {
  it("leaves one that fits alone", () => {
    expect(shiftOntoScreen(102, 398, 412)).toBe(0);
  });
  it("brings one back from the left and from the right", () => {
    expect(shiftOntoScreen(-32, 264, 412)).toBe(40);
    expect(shiftOntoScreen(181, 521, 412)).toBe(-117);
  });
  it("keeps the left edge of one wider than the screen", () => {
    expect(shiftOntoScreen(20, 420, 320)).toBe(-12);
  });
});
