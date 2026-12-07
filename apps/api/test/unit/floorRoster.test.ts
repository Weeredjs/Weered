import { describe, it, expect } from "vitest";
import { rosterFor, type RosterFile } from "../../src/lib/floorRoster";

// A founding floor's roster (James 2026-12-06): an address on it finds its floor.
describe("floor roster", () => {
  const r: RosterFile = {
    floors: {
      atlasyork: {
        team: "Atlas York",
        people: [
          { email: "lmcgaughey@atlasyork.ca", name: "Lyn McGaughey", lead: true },
          { email: "kkolach@atlasyork.ca", name: "Kristy Kolach", title: "VP" },
        ],
      },
    },
    applied: {},
  };
  it("finds a person by address, in any case", () => {
    expect(rosterFor(r, "LMcGaughey@AtlasYork.ca")).toMatchObject({
      floorId: "atlasyork",
      person: { name: "Lyn McGaughey", lead: true },
    });
  });
  it("finds no one for an address that isn't listed, or none", () => {
    expect(rosterFor(r, "someone@atlasyork.ca")).toBeNull();
    expect(rosterFor(r, null)).toBeNull();
    expect(rosterFor(r, "")).toBeNull();
  });
});
