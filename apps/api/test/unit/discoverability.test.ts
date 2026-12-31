import { describe, it, expect } from "vitest";
import { discoverMode, indexable, placedByWeered } from "../../src/lib/discoverability";

describe("who can find a lobby", () => {
  it("reads the owner's three choices", () => {
    expect(discoverMode({})).toBe("public");
    expect(discoverMode({ searchHidden: true })).toBe("weered");
    expect(discoverMode({ unlisted: true, searchHidden: true })).toBe("link");
  });

  it("a held lobby reads as what it will be, not as link only", () => {
    expect(discoverMode({ unlisted: true, listingHeld: true })).toBe("public");
    expect(discoverMode({ unlisted: true, listingHeld: true, searchHidden: true })).toBe("weered");
  });

  it("search engines index only a listed lobby its owner left open", () => {
    expect(indexable({})).toBe(true);
    expect(indexable({ searchHidden: true })).toBe(false);
    expect(indexable({ unlisted: true })).toBe(false);
    expect(indexable({ unlisted: true, listingHeld: true })).toBe(false);
    expect(indexable({ deletedAt: new Date() })).toBe(false);
    expect(indexable(null)).toBe(false);
  });

  it("featured and pinned lobbies stay public", () => {
    expect(placedByWeered({ featured: true })).toBe(true);
    expect(placedByWeered({ pinned: true })).toBe(true);
    expect(indexable({ featured: true, searchHidden: true })).toBe(true);
    expect(indexable({ pinned: true, deletedAt: new Date() })).toBe(false);
  });
});
