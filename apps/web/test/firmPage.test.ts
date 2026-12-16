import { describe, expect, it } from "vitest";
import { MAP, contrast, firmLook, visitorHop, whereLine } from "../lib/firmPage";
import { PLACES } from "../../api/src/lib/floorPage";

// A firm's public page (James 2026-12-15): it wears the firm's own colour, and
// whatever that is, every word on it can be read.
describe("a firm's public page", () => {
  it("is readable in any colour a firm picks", () => {
    const colours = ["#000000", "#ffffff", "#0a1d35", "#7c3aed", "#ef9f27", "#b91c1c", "#ffff00"];
    for (let i = 0; i < 4096; i += 37)
      colours.push(
        `#${[i >> 8, (i >> 4) & 15, i & 15].map((n) => n.toString(16).repeat(2)).join("")}`,
      );
    for (const c of colours) {
      const look = firmLook(c);
      expect(contrast(look["--ink"], look["--a"]), `${c} button`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(look["--at"], "#132c4d"), `${c} links`).toBeGreaterThanOrEqual(4.5);
    }
    for (const c of [null, undefined, "", "red", "#fff", "#12345g", "url(x)"])
      expect(firmLook(c)["--a"], String(c)).toBe("#ef9f27");
  });

  it("puts every province the API knows on its map, once each", () => {
    expect(Object.fromEntries(MAP.map(([code, name]) => [code, name]))).toEqual(PLACES);
    expect(new Set(MAP.map(([, , col, row]) => `${col}:${row}`)).size).toBe(MAP.length);
  });

  it("asks the API as the visitor our proxy saw, not one they claim to be", () => {
    expect(visitorHop("203.0.113.9")).toBe("203.0.113.9");
    expect(visitorHop("10.0.0.1, 203.0.113.9")).toBe("203.0.113.9");
    expect(visitorHop("2001:db8::7")).toBe("2001:db8::7");
    for (const v of [null, "", "x\r\nHost: a", "unknown"]) expect(visitorHop(v)).toBe("");
  });

  it("says where a firm works the way a person would", () => {
    const all = MAP.map(([, name]) => name);
    const north = ["Yukon", "Northwest Territories", "Nunavut"];
    const ten = all.filter((n) => !north.includes(n));
    expect(whereLine([])).toBe("");
    expect(whereLine(["Nova Scotia"])).toBe("Nova Scotia");
    expect(whereLine(["Alberta", "Ontario", "Nova Scotia"])).toBe(
      "Alberta, Ontario and Nova Scotia",
    );
    expect(whereLine(ten.slice(0, 5))).toBe("5 provinces");
    expect(whereLine([...ten.slice(0, 4), "Yukon"])).toBe("5 provinces and territories");
    expect(whereLine(ten)).toBe("every province");
    expect(whereLine([...ten, "Yukon"])).toBe("every province and the North");
    expect(whereLine(all)).toBe("all of Canada");
  });
});
