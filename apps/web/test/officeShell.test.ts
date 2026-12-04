import { describe, expect, it } from "vitest";
import {
  OFFICE_BLOCK,
  OFFICE_CORE,
  isOfficeBlock,
  isOfficeCore,
  officeShellFromPrefs,
  officeStockShell,
  sanitizeOfficeShell,
} from "../lib/officeShell";
import { stockShell } from "../lib/shellLayout";

const keys = (list: unknown[]) => list.map((x: any) => (typeof x === "string" ? x : x.type));

describe("a member's sidebars on the office's host", () => {
  it("starts from Weered's stock, less what the office does not have", () => {
    const s = officeStockShell();
    // My places and Recent sit under "On this floor", as Weered's Recent does.
    expect(s.left).toEqual(["card", "nav", "presence", "recent"]);
    expect(s.right).toEqual(["whoshere", "rooms", "friends", "crew"]);
    for (const gone of ["favs", "discover"]) expect(s.hidden).toContain(gone);
    // Weered's own stock is left as it was.
    expect(stockShell().left).toContain("favs");
  });

  it("names the office's sections and offers only desk blocks", () => {
    expect(Object.keys(OFFICE_CORE).sort()).toEqual(
      ["card", "crew", "friends", "nav", "presence", "recent", "rooms", "whoshere"].sort(),
    );
    expect(isOfficeCore("crew")).toBe(true);
    expect(isOfficeCore("favs")).toBe(false);
    expect(isOfficeBlock("links")).toBe(true);
    // Nothing that reads from a Weered lobby. A live stream is a webinar here.
    for (const t of ["rooms", "events", "stats", "feed", "requests"])
      expect(isOfficeBlock(t)).toBe(false);
    expect(isOfficeBlock("stream")).toBe(true);
    expect(OFFICE_BLOCK.countdown?.start).toEqual({ label: "Next renewal" });
  });

  it("makes a saved layout safe to draw", () => {
    const l = sanitizeOfficeShell({
      left: [
        "card",
        "nav",
        "favs",
        { id: "b1", type: "links", props: { title: "My links" } },
        { id: "b2", type: "stats", props: {} },
      ],
      right: ["crew", "friends", { id: "b3", type: "feed", props: {} }],
      home: [],
      hidden: ["presence"],
    })!;
    // My places (never named in a layout saved before it was the office's) lands at the foot.
    expect(keys(l.left)).toEqual(["card", "nav", "links", "recent"]);
    // Crew is the office's Team now: it stays where it was put.
    expect(keys(l.right).filter((k) => k !== "whoshere" && k !== "rooms")).toEqual([
      "crew",
      "friends",
    ]);
    expect(keys(l.left)).not.toContain("stats");
    expect(keys(l.right)).not.toContain("feed");
    for (const off of ["favs", "presence"]) expect(l.hidden).toContain(off);
    // Each section is in one place only.
    const all = [...keys(l.left), ...keys(l.right), ...l.hidden];
    expect(all.filter((k) => k === "favs").length).toBe(1);
  });

  it("falls back to the office's stock when nothing usable is saved", () => {
    expect(officeShellFromPrefs(null)).toEqual(officeStockShell());
    expect(officeShellFromPrefs({ officeShell: "nonsense" })).toEqual(officeStockShell());
    const mine = officeShellFromPrefs({
      officeShell: { left: ["nav", "card"], right: [], home: [], hidden: ["presence"] },
    });
    expect(mine.left.slice(0, 2)).toEqual(["nav", "card"]);
  });
});
