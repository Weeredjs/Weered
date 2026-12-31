import { describe, it, expect } from "vitest";
import { rosterFor, type RosterFile } from "../../src/lib/floorRoster";

// A founding floor's roster (2026-12-06): an address on it finds its floor.
describe("floor roster", () => {
  const r: RosterFile = {
    floors: {
      northwind: {
        team: "Northwind",
        people: [
          { email: "rvale@northwind.example", name: "Robin Vale", lead: true },
          { email: "jpark@northwind.example", name: "Jo Park", title: "VP" },
        ],
      },
    },
    applied: {},
  };
  it("finds a person by address, in any case", () => {
    expect(rosterFor(r, "RVale@Northwind.Example")).toMatchObject({
      floorId: "northwind",
      person: { name: "Robin Vale", lead: true },
    });
  });
  it("finds no one for an address that isn't listed, or none", () => {
    expect(rosterFor(r, "someone@northwind.example")).toBeNull();
    expect(rosterFor(r, null)).toBeNull();
    expect(rosterFor(r, "")).toBeNull();
  });
});
