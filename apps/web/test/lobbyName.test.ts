import { describe, expect, it } from "vitest";
import { nameToShow } from "../app/lobby/[id]/lobbyName";

// A community's page showed its address before its name (2026-12-16).
describe("the name a community's page shows", () => {
  const known = { id: "u-joe", name: "Joe's Place" };
  it("is the loaded one, or the server's while it loads", () => {
    expect(nameToShow("u-joe", "Joe's Den", known)).toBe("Joe's Den");
    expect(nameToShow("u-joe", undefined, known)).toBe("Joe's Place");
  });
  it("is never the last community's", () => {
    expect(nameToShow("chess", undefined, known)).toBe("chess");
  });
  it("is never a place's address", () => {
    expect(nameToShow("u-4fk2", undefined, { id: "u-4fk2", name: "u-4fk2" })).toBe(
      "A member's place",
    );
  });
});
