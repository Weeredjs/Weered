import { describe, expect, it } from "vitest";
import { cleanLook } from "../../src/lib/myOffice";

// An office done up by its owner (2026-12-06): only our own walls and effects,
// a real colour, and a shelf of emoji, never words or links.
describe("an office's look", () => {
  it("keeps what's ours and drops the rest", () => {
    const l = cleanLook({
      wall: "corkboard",
      tint: "#EF9F27",
      fx: "snow",
      amount: 9,
      shelf: ["🧸", "🪴", "hello", "https://x.test", "🕯️", "👍🏽", "<b>", "👨‍👩‍👧"],
    });
    expect(l).toEqual({
      wall: "corkboard",
      tint: "#ef9f27",
      fx: "snow",
      amount: 1.4,
      shelf: ["🧸", "🪴", "🕯️", "👍🏽", "👨‍👩‍👧"],
    });
  });

  it("falls back to plain for anything unknown", () => {
    expect(cleanLook({ wall: "url(http://x)", tint: "red", fx: "fireworks", shelf: "🧸" })).toEqual(
      {
        wall: "none",
        tint: "",
        fx: "none",
        amount: 0.9,
        shelf: [],
      },
    );
  });

  it("holds eight at most", () => {
    expect(cleanLook({ shelf: Array(12).fill("🦆") }).shelf).toHaveLength(8);
  });
});
