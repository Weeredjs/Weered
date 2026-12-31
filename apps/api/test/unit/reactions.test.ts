import { describe, expect, it } from "vitest";
import { cleanEmoji, tally, tallyByMessage } from "../../src/lib/reactions";

// What counts as a reaction, and how they're counted (lib/reactions.ts).
describe("what counts as a reaction", () => {
  it("is every one the site's buttons offer, and any other whole emoji", () => {
    const offered = ["👍", "❤️", "😂", "🔥", "🎉", "😢", "😮", "🙌"];
    for (const e of [...offered, "👋🏽", "🇨🇦", "1️⃣", "👨‍👩‍👧‍👦"]) expect(cleanEmoji(e)).toBe(e);
    expect(cleanEmoji(" 🔥 ")).toBe("🔥");
  });

  it("is never words, two at once, or something that isn't text", () => {
    const words = ["", " ", "abc", "1", ":)", "👍👍", "👍 ok", "constructor", "__proto__"];
    for (const x of [...words, null, undefined, 7, {}, ["👍"], "👍".repeat(5000)])
      expect(cleanEmoji(x)).toBe("");
  });
});

describe("counting them", () => {
  it("keeps the order they came in and names the first dozen", () => {
    const rows = Array.from({ length: 15 }, (_, i) => ({ emoji: "🔥", userId: `u${i}` }));
    const got = tally([{ emoji: "👍", userId: "a" }, ...rows, { emoji: "👍", userId: "b" }]);
    expect(got.map((r) => [r.emoji, r.count, r.users.length])).toEqual([
      ["👍", 2, 2],
      ["🔥", 15, 12],
    ]);
    expect(tally([])).toEqual([]);
  });

  it("counts any text that was stored before the rule above", () => {
    const stored = ["__proto__", "constructor", "toString", "👍"];
    const rows = stored.map((emoji) => ({ targetId: "__proto__", emoji, userId: "u" }));
    const want = stored.map((emoji) => ({ emoji, count: 1, users: ["u"] }));
    expect(tally(rows)).toEqual(want);
    expect(tallyByMessage(rows)).toEqual(new Map([["__proto__", want]]));
    expect(Object.keys(Object.prototype)).toEqual([]);
  });

  it("keeps each message's own", () => {
    const got = tallyByMessage([
      { targetId: "m1", emoji: "👍", userId: "a" },
      { targetId: "m2", emoji: "👍", userId: "b" },
      { targetId: "m1", emoji: "👍", userId: "c" },
    ]);
    expect(got.get("m1")).toEqual([{ emoji: "👍", count: 2, users: ["a", "c"] }]);
    expect(got.get("m2")).toEqual([{ emoji: "👍", count: 1, users: ["b"] }]);
    expect(got.get("m3")).toBeUndefined();
  });
});
