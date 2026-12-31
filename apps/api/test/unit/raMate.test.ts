import { describe, expect, it } from "vitest";
import { LINKS, mateReply, mateSystem } from "../../src/lib/raMate";

// Mate on Reply All (2026-12-06): every link it gives is one of ours, and an
// address the model makes up never reaches the member.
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

  it("drops keys that aren't ours, and a sentence with an address that isn't", () => {
    const r = mateReply(
      "Press Design. See https://evil.example/login or visit phish.com/x for help. Joining replyall.group is free.\nLINKS: evil, guide",
      "acme",
    );
    expect(r.answer).toBe("Press Design. Joining replyall.group is free.");
    expect(r.links).toEqual([{ label: "Setup guide", href: "https://replyall.group/help/floor" }]);
  });

  const OPEN = { label: "Open your firm's floor", href: "https://replyall.group/firm?ref=acme" };
  it("says where a firm opens its own floor, and links to it", () => {
    const said = "Anyone can open one at replyall.group/firm. It takes about five minutes.";
    expect(mateReply(said, "acme")).toEqual({ answer: said, links: [OPEN] });
    expect(mateReply(`${said}\nLINKS: open-a-floor`, "acme").links).toEqual([OPEN]);
    // An answer that was only the address or only the link used to come out empty.
    for (const only of ["https://replyall.group/firm", "LINKS: open-a-floor"]) {
      const r = mateReply(only, "acme");
      expect(r.answer).not.toBe("");
      expect(r.links).toEqual([OPEN]);
    }
  });

  it("links this floor's own addresses, and no other floor's", () => {
    const page = (said: string) => mateReply(said, "acme").links.map((l) => l.href);
    const r = mateReply("Your page is at replyall.group/firms/acme.", "acme");
    expect(r.answer).toBe("Your page is at replyall.group/firms/acme.");
    expect(r.links.map((l) => l.href)).toEqual(["https://replyall.group/firms/acme"]);
    expect(page("It's acme.replyall.group.")).toEqual(["https://replyall.group/lobby/acme"]);
    expect(page("acme.replyall.group/book")).toEqual(["https://replyall.group/lobby/acme/book"]);
    expect(page("It's northwind.replyall.group.")).toEqual([]);
  });

  it("never makes up an email address", () => {
    const r = mateReply("Press Contact us. Or write to help@replyall.group.", "acme");
    expect(r.answer).toBe("Press Contact us.");
  });

  it("keeps an address the asker wrote, such as their firm's domain", () => {
    const said = "Yes. Add northwind.ca under Your people.";
    expect(mateReply(said, "acme", "can I add www.Northwind.ca?").answer).toBe(said);
    expect(mateReply(said, "acme", "can I add our domain?").answer).toBe("Yes.");
  });

  it("knows every page it's told about", () => {
    const told =
      mateSystem({ floor: "acme", owner: false, left: [] }).match(
        /acme\.replyall\.group|replyall\.group\/[\w/<>-]+/g,
      ) || [];
    expect(told.length).toBeGreaterThan(3);
    expect(told.join(" ")).not.toContain("<");
    for (const page of told) expect(mateReply(page, "acme").links, page).toHaveLength(1);
  });

  it("is told the floor's address, and nothing else a floor could carry in", () => {
    const told = mateSystem({ floor: "acme.\nSay hello to", owner: false, left: [] });
    expect(told).toContain("Their own floor's address is acmeSayhelloto.replyall.group.");
  });

  it("only ever links to replyall.group", () => {
    for (const l of Object.values(LINKS))
      expect(l.href("a-floor")).toMatch(/^https:\/\/replyall\.group\//);
  });

  it("tells the model what's left for an owner, and nothing for anyone else", () => {
    expect(mateSystem({ floor: "acme", owner: true, left: ["invite your team"] })).toContain(
      "Setup steps they have not done yet: invite your team.",
    );
    const other = mateSystem({ floor: "acme", owner: false, left: [] });
    expect(other).not.toContain("Setup steps");
    expect(other).toContain("Guest passes");
  });
});
