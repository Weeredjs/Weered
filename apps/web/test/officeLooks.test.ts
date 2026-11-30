import { describe, it, expect } from "vitest";
import {
  OFFICE_ACCENT,
  OFFICE_INK,
  OFFICE_LOOKS,
  OFFICE_VARS_CSS,
  accentsFrom,
  inkUnder,
  lookVars,
  readable,
} from "../lib/officeLooks";
import { OFFICE_LAYOUTS, floorBand } from "../lib/officeLayout";
import { OFFICE_SKIN_CSS } from "../components/officeSkinCss";

// The office's looks (2026-11-30): its navy and gold as variables, so a
// visitor's look or a firm's colours can recolour a floor.
describe("the office's looks", () => {
  it("leaves the office as drawn when nothing is chosen", () => {
    expect(lookVars({})).toEqual({});
    expect(lookVars({ base: "#0A1D35", accent: "#C6A15B" })).toEqual({});
    expect(lookVars({ base: "not a colour", accent: null })).toEqual({});
  });

  it("gives every ink the base's hue and keeps how dark each one is", () => {
    const vars = lookVars({ base: "#0C2A22" });
    expect(Object.keys(vars)).toHaveLength(OFFICE_INK.length);
    const lum = (hex: string) => {
      const n = parseInt(hex.slice(1), 16);
      return 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
    };
    // The ladder of surfaces stays a ladder: a deeper ink stays deeper.
    expect(lum(vars["--o-06142a"])).toBeLessThan(lum(vars["--o-122a4a"]));
    expect(lum(vars["--o-122a4a"])).toBeLessThan(lum(vars["--o-2c4e7c"]));
    // Green, not navy: more green than blue in it now.
    const n = parseInt(vars["--o-1e3a5f"].slice(1), 16);
    expect((n >> 8) & 255).toBeGreaterThan(n & 255);
    // The navy under a navy base is itself, to within rounding.
    const same = parseInt(inkUnder("1E3A5F", "#0A1D35").slice(1), 16);
    expect(Math.abs(((same >> 16) & 255) - 0x1e)).toBeLessThanOrEqual(2);
    expect(Math.abs((same & 255) - 0x5f)).toBeLessThanOrEqual(2);
  });

  it("makes four accents from one, and lifts one too dark to read", () => {
    const a = accentsFrom("#E07A3F");
    expect(Object.keys(a).sort()).toEqual([...OFFICE_ACCENT].sort());
    expect(a.C6A15B).toBe("#E07A3F");
    expect(readable("#E07A3F")).toBe("#E07A3F");
    const lifted = readable("#1F4B3F");
    expect(lifted).not.toBe("#1F4B3F");
    const n = parseInt(lifted.slice(1), 16);
    expect(Math.max((n >> 16) & 255, (n >> 8) & 255, n & 255)).toBeGreaterThan(150);
  });

  it("has a variable, with its default, for every colour the stylesheet uses", () => {
    const used = new Set(
      [...OFFICE_SKIN_CSS.matchAll(/var\(--o-([0-9a-f]{6})\)/g)].map((m) => m[1]),
    );
    const known = new Set([...OFFICE_INK, ...OFFICE_ACCENT].map((h) => h.toLowerCase()));
    for (const u of used) expect(known.has(u)).toBe(true);
    for (const k of known) expect(OFFICE_VARS_CSS).toContain(`--o-${k}:#${k.toUpperCase()};`);
    expect(used.size).toBeGreaterThan(15);
  });

  it("names a floor's width, so its layout follows the room it has", () => {
    expect(floorBand(1859)).toBe("xl");
    expect(floorBand(1731)).toBe("xl"); // both rails folded on a wide screen
    expect(floorBand(1500)).toBe("lg");
    expect(floorBand(1242)).toBe("md"); // both rails open on that screen
    expect(floorBand(1000)).toBe("sm");
    expect(floorBand(700)).toBe("xs");
    expect(floorBand(372)).toBe("phone");
  });

  it("offers looks and layouts by distinct ids, the first being the office as drawn", () => {
    expect(OFFICE_LOOKS[0]).toMatchObject({ id: "harbour", base: "#0A1D35", accent: "#C6A15B" });
    expect(new Set(OFFICE_LOOKS.map((l) => l.id)).size).toBe(OFFICE_LOOKS.length);
    expect(OFFICE_LAYOUTS[0].id).toBe("board");
    expect(new Set(OFFICE_LAYOUTS.map((l) => l.id)).size).toBe(OFFICE_LAYOUTS.length);
  });
});
