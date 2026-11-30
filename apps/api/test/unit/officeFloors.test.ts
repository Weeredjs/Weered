import { afterEach, describe, it, expect } from "vitest";
import {
  commonsLobbyId,
  isOfficeFloor,
  listedFloors,
  officeFloors,
} from "../../src/lib/officeFloors";
import { guestMayCall } from "../../src/lib/guestAllow";

// The office as a building (2026-11-29): the Commons and the suites are the
// lobbies named in two variables, read in the order the directory shows them.
const keep = { c: process.env.OFFICE_COMMONS_LOBBY, s: process.env.OFFICE_SUITES };
afterEach(() => {
  if (keep.c === undefined) delete process.env.OFFICE_COMMONS_LOBBY;
  else process.env.OFFICE_COMMONS_LOBBY = keep.c;
  if (keep.s === undefined) delete process.env.OFFICE_SUITES;
  else process.env.OFFICE_SUITES = keep.s;
});

describe("the office's floors", () => {
  it("is the Commons, then each suite, in order", () => {
    process.env.OFFICE_COMMONS_LOBBY = "commons";
    process.env.OFFICE_SUITES = "ravelstone:demo, acme";
    expect(officeFloors()).toEqual([
      { id: "commons", kind: "commons", demo: false, tier: "", preview: false },
      { id: "ravelstone", kind: "suite", demo: true, tier: "", preview: false },
      { id: "acme", kind: "suite", demo: false, tier: "", preview: false },
    ]);
    expect(commonsLobbyId()).toBe("commons");
    expect(isOfficeFloor("acme")).toBe(true);
    expect(isOfficeFloor("destiny2")).toBe(false);
    expect(isOfficeFloor(null)).toBe(false);
  });

  it("is nothing when unset, and skips repeats and ids that aren't plain", () => {
    delete process.env.OFFICE_COMMONS_LOBBY;
    delete process.env.OFFICE_SUITES;
    expect(officeFloors()).toEqual([]);
    expect(commonsLobbyId()).toBe("");
    process.env.OFFICE_COMMONS_LOBBY = "commons";
    process.env.OFFICE_SUITES = "commons,../x,a b,,good";
    expect(officeFloors().map((f) => f.id)).toEqual(["commons", "good"]);
  });

  it("reads what kind of firm a suite is, in any order with demo", () => {
    process.env.OFFICE_COMMONS_LOBBY = "commons";
    process.env.OFFICE_SUITES = "a:demo:carrier, b:MGA:demo, c:brokerage, d:demo:bank";
    expect(officeFloors().slice(1)).toEqual([
      { id: "a", kind: "suite", demo: true, tier: "carrier", preview: false },
      { id: "b", kind: "suite", demo: true, tier: "mga", preview: false },
      { id: "c", kind: "suite", demo: false, tier: "brokerage", preview: false },
      { id: "d", kind: "suite", demo: true, tier: "", preview: false },
    ]);
  });

  it("marks a floor made ready for a firm that hasn't said yes", () => {
    process.env.OFFICE_COMMONS_LOBBY = "commons";
    process.env.OFFICE_SUITES = "acme:brokerage:preview, b";
    const [, acme, b] = officeFloors();
    expect(acme.preview).toBe(true);
    expect(b.preview).toBe(false);
    expect(listedFloors("").map((f) => f.id)).toEqual(["commons", "b"]);
    // Its own link shows it, and the visitor on it keeps seeing it.
    expect(listedFloors("acme").map((f) => f.id)).toEqual(["commons", "acme", "b"]);
    expect(listedFloors("nope").map((f) => f.id)).toEqual(["commons", "b"]);
  });

  it("is open to a guest on another floor: the directory and the way in", () => {
    expect(guestMayCall("GET", "/office/directory", false)).toBe(true);
    expect(guestMayCall("POST", "/office/enter", false)).toBe(true);
  });

  it("lets a guest read the wire", () => {
    expect(guestMayCall("GET", "/office/wire", false)).toBe(true);
  });
});
