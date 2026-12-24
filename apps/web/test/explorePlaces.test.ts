import { describe, expect, it } from "vitest";
import { explorePlaces, kindOf, matchesPlace, type ExploreLobby } from "@/lib/explorePlaces";

const lobby = (id: string, over: Partial<ExploreLobby> = {}): ExploreLobby => ({
  id,
  name: id,
  pinned: true,
  onlineCount: 0,
  _count: { members: 1 },
  moduleType: "NONE",
  ...over,
});

describe("explorePlaces", () => {
  it("sets the Town Square apart, at its own address", () => {
    const { square, places } = explorePlaces([
      lobby("chess", { moduleType: "CHESS" }),
      lobby("lobby", { name: "Town Square", onlineCount: 3 }),
    ]);
    expect(square).toMatchObject({ name: "Town Square", href: "/lobby", here: 3 });
    expect(places.map((p) => p.id)).toEqual(["chess"]);
  });

  it("leaves out Weered's own desk and the Reddit mirrors", () => {
    const { places } = explorePlaces(["hq", "r/gaming", "r%2Fall", "eve"].map((id) => lobby(id)));
    expect(places.map((p) => p.id)).toEqual(["eve"]);
  });

  it("puts each under what it is; a member's own lobby is talk", () => {
    expect(kindOf({ id: "eve", moduleType: "EVE" })).toBe("games");
    expect(kindOf({ id: "valorant", moduleType: "TWITCH" })).toBe("games");
    expect(kindOf({ id: "nhl", moduleType: "NONE" })).toBe("sports");
    expect(kindOf({ id: "cowork", moduleType: "COWORK" })).toBe("work");
    expect(kindOf({ id: "tuesday-knitters", moduleType: "FEED" })).toBe("talk");
  });

  it("only paints with a real colour", () => {
    const { places } = explorePlaces([lobby("a", { accentColor: "red;x:url(y)" })]);
    expect(places[0].accent).toBe("#7c3aed");
  });

  it("finds by any words of the name or blurb", () => {
    const [p] = explorePlaces([
      lobby("mtg", { name: "Magic: The Gathering", description: "Find a Commander pod tonight." }),
    ]).places;
    expect(matchesPlace(p, "magic commander")).toBe(true);
    expect(matchesPlace(p, "  ")).toBe(true);
    expect(matchesPlace(p, "magic hockey")).toBe(false);
  });
});
