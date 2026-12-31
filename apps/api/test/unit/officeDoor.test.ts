import { describe, it, expect, afterEach } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import {
  doorRoom,
  doorShouldBeLocked,
  guestsIn,
  myOfficeShouldBeLocked,
  walkInsOn,
  WALKIN_OFFICE,
} from "../../src/lib/officeDoor";
import { guestMayEnter } from "../../src/lib/guestScope";

// The walk-in office (2026-11-12): open while the host is free, shut behind
// the first visitor, open again when they leave. Every other consult room, and
// the walk-in office with walk-ins off or never set, stays locked.
const users = (...people: [string, boolean][]) =>
  new Map(people.map(([id, isGuest]) => [id, { id, isGuest }]));

describe("the office door rule", () => {
  let dir = "";
  afterEach(() => dir && rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));

  it("is open only for the walk-in office, walk-ins on, no visitor in", () => {
    expect(doorShouldBeLocked(WALKIN_OFFICE, { users: users(["eceb-host", false]) }, true)).toBe(
      false,
    );
    expect(doorShouldBeLocked(WALKIN_OFFICE, null, true)).toBe(false);
    // A visitor in with the host: shut behind them.
    expect(
      doorShouldBeLocked(
        WALKIN_OFFICE,
        { users: users(["eceb-host", false], ["guest_pat", true]) },
        true,
      ),
    ).toBe(true);
    // Walk-ins off: always shut.
    expect(doorShouldBeLocked(WALKIN_OFFICE, null, false)).toBe(true);
    // Any other consult room: always shut.
    expect(doorShouldBeLocked("mtg-eceb-room2", null, true)).toBe(true);
  });

  it("counts visitors, not the host or staff", () => {
    expect(guestsIn(null)).toBe(0);
    expect(guestsIn({ users: users(["eceb-host", false], ["staff", false]) })).toBe(0);
    expect(
      guestsIn({ users: users(["guest_a", true], ["guest_b", true], ["eceb-host", false]) }),
    ).toBe(2);
  });

  it("reads the switch from the office's file, off when unset or unreadable", () => {
    dir = mkdtempSync(join(tmpdir(), "door-"));
    const f = join(dir, "office-hours.json");
    expect(walkInsOn(f)).toBe(false);
    writeFileSync(f, JSON.stringify({ open: false, schedule: null }));
    expect(walkInsOn(f)).toBe(false);
    writeFileSync(f, JSON.stringify({ open: false, walkIn: true }));
    expect(walkInsOn(f)).toBe(true);
    writeFileSync(f, "{oops");
    expect(walkInsOn(f)).toBe(false);
  });

  it("a member's office keeps the same rule: open shuts behind a visitor", () => {
    // Open, nobody in but the owner (or other members): open.
    expect(myOfficeShouldBeLocked("open", null)).toBe(false);
    expect(myOfficeShouldBeLocked("open", { users: users(["host", false], ["jo", false]) })).toBe(
      false,
    );
    // A client in: shut, so nobody walks into the meeting.
    expect(
      myOfficeShouldBeLocked("open", { users: users(["host", false], ["guest_pat", true]) }),
    ).toBe(true);
    // Knock first, Do not disturb, or unknown: always shut.
    expect(myOfficeShouldBeLocked("knock", null)).toBe(true);
    expect(myOfficeShouldBeLocked("dnd", null)).toBe(true);
    expect(myOfficeShouldBeLocked(null, null)).toBe(true);
    // Private or Confidential in room setup: shut, whatever the door says.
    expect(myOfficeShouldBeLocked("open", null, "private")).toBe(true);
    expect(myOfficeShouldBeLocked("open", null, "confidential")).toBe(true);
    expect(myOfficeShouldBeLocked("open", null, "open")).toBe(false);
  });

  it("names the door's room only when it's set (unset = the Review Room)", () => {
    const was = process.env.OFFICE_DOOR_ROOM;
    try {
      delete process.env.OFFICE_DOOR_ROOM;
      expect(doorRoom()).toBe("");
      process.env.OFFICE_DOOR_ROOM = " my-26ed1eb3d731 ";
      expect(doorRoom()).toBe("my-26ed1eb3d731");
    } finally {
      if (was === undefined) delete process.env.OFFICE_DOOR_ROOM;
      else process.env.OFFICE_DOOR_ROOM = was;
    }
  });
});

describe("a client at the office's door", () => {
  // A guest of the floor kept to one room: the host's office, nothing else.
  const client = { scope: { lobby: "scotiablue", room: "my-26ed1eb3d731" } };
  it("may enter that one office", async () => {
    expect(await guestMayEnter(client, "my-26ed1eb3d731", "scotiablue")).toBe(true);
  });
  it("may not enter the floor's chat, its other rooms, or any other room", async () => {
    expect(await guestMayEnter(client, "scotiablue", null)).toBe(false);
    expect(await guestMayEnter(client, "sb-boardroom", "scotiablue")).toBe(false);
    expect(await guestMayEnter(client, "mtg-eceb-office", null)).toBe(false);
    expect(await guestMayEnter(client, "", null)).toBe(false);
  });
});
