import { describe, expect, it } from "vitest";
import { deskFrameSrc } from "../lib/fathomDesk";

// Fathom ties the room's desk frame to the linked login (2026-12-07).
describe("the room's Fathom desk frame", () => {
  const O = "https://fathom.scotiablue.com";
  const desk = `${O}/desk?ra_for=cmabc123`;

  it("opens the linked desk as Fathom gave it", () => {
    expect(deskFrameSrc(O, desk, false)).toBe(desk);
  });

  it("keeps the linked login on the Workflows page", () => {
    expect(deskFrameSrc(O, desk, true)).toBe(`${O}/desk/workflows?ra_for=cmabc123`);
  });

  it("never frames a desk URL from another origin", () => {
    expect(deskFrameSrc(O, "https://evil.example/desk?ra_for=x", false)).toBe(`${O}/desk`);
    expect(deskFrameSrc(O, "https://evil.example/desk?ra_for=x", true)).toBe(`${O}/desk/workflows`);
  });

  it("falls back to the plain desk with no link yet", () => {
    expect(deskFrameSrc(O, undefined, false)).toBe(`${O}/desk`);
    expect(deskFrameSrc(O, undefined, true)).toBe(`${O}/desk/workflows`);
  });
});
