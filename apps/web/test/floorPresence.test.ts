import { describe, expect, it } from "vitest";
import { peopleByRoom, placeOf, type FloorPerson } from "../lib/floorPresence";

// Who is where on a Reply All floor (James 2026-12-07).
describe("a floor's presence, by room", () => {
  const floor = "ravelstone";
  const people: FloorPerson[] = [
    { id: "jordan", name: "Jordan Pelletier", roomId: "D5Ucm5", roomName: "Renewal Desk" },
    { id: "priya", name: "Priya Raman", roomId: "WguAPk", roomName: "Boardroom" },
    { id: "tom", name: "Tom Haldane", roomId: "ravelstone", roomName: "Ravelstone Benefits" },
    { id: "nadia", name: "Nadia Haddad", roomId: null, roomName: null },
  ];

  it("names the room someone is in", () => {
    expect(placeOf(people, "jordan", floor)).toEqual({
      roomId: "D5Ucm5",
      roomName: "Renewal Desk",
    });
  });

  it("says nothing for someone in the floor's own lobby, or whose room the viewer can't know", () => {
    expect(placeOf(people, "tom", floor)).toBeNull();
    expect(placeOf(people, "nadia", floor)).toBeNull();
    expect(placeOf(people, "nobody", floor)).toBeNull();
    expect(placeOf(people, null, floor)).toBeNull();
  });

  it("groups people by room, leaving the lobby and hidden places out", () => {
    const m = peopleByRoom(people, floor);
    expect([...m.keys()].sort()).toEqual(["D5Ucm5", "WguAPk"]);
    expect(m.get("D5Ucm5")?.map((p) => p.id)).toEqual(["jordan"]);
  });
});
