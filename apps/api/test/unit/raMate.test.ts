import { describe, expect, it } from "vitest";
import { LINKS, mateReply, mateSystem } from "../../src/lib/raMate";

// Mate on Reply All (2026-12-06): every link it gives is one of ours, and a web
// address the model writes itself never reaches the member.
describe("Mate's answers", () => {
  it("turns the keys it names into our own pages, two at most", () => {
    const r = mateReply(
      "Press Guest passes on your front desk.\nLINKS: guide-guest, calendar, people",
      "acme",
    );
    expect(r.answer).toBe("Press Guest passes on your front desk.");
    expect(r.links).toEqual([
      { label: "Guide: guest passes", href: "https://replyall.group/help/floor#guest" },
      { label: "Your calendar", href: "https://replyall.group/lobby/acme/book" },
    ]);
  });

  it("drops keys that aren't ours and addresses it wrote itself", () => {
    const r = mateReply(
      "See https://evil.example/login or visit phish.com/x for help, or replyall.group.\nLINKS: evil, guide",
      "acme",
    );
    expect(r.answer).not.toMatch(/evil|phish/);
    expect(r.answer).toMatch(/replyall\.group/);
    expect(r.links).toEqual([{ label: "Setup guide", href: "https://replyall.group/help/floor" }]);
  });

  it("only ever links to replyall.group", () => {
    for (const l of Object.values(LINKS))
      expect(l.href("a-floor")).toMatch(/^https:\/\/replyall\.group\//);
  });

  it("tells the model what's left for an owner, and nothing for anyone else", () => {
    expect(mateSystem({ floorName: "Acme", owner: true, left: ["invite your team"] })).toContain(
      "Setup steps they have not done yet: invite your team.",
    );
    const other = mateSystem({ floorName: "Acme", owner: false, left: [] });
    expect(other).not.toContain("Setup steps");
    expect(other).toContain("Guest passes");
  });
});
