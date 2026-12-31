import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import {
  doorFor,
  isInvited,
  listedFor,
  privacyOf,
  setRoomAccess,
} from "../../src/lib/officeRoomAccess";

// Reply All's room setup (2026-12-05).
beforeAll(() => {
  process.env.ROOM_ACCESS_FILE = path.join(os.tmpdir(), `room-access-${process.pid}.json`);
});

describe("who comes into a set-up room", () => {
  it("a private room is listed only for the invited; others knock", () => {
    setRoomAccess("r1", { privacy: "private", ownerId: "o", allowed: ["a"], at: 0 });
    expect(listedFor("r1", "a")).toBe(true);
    expect(listedFor("r1", "o")).toBe(true);
    expect(listedFor("r1", "b")).toBe(false);
    expect(listedFor("r1", null)).toBe(false);
    expect(doorFor("r1", "a", false)).toBe("in");
    expect(doorFor("r1", "b", false)).toBe("knock");
    expect(privacyOf("r1")).toBe("private");
  });

  it("a confidential room is listed with its shield, turns members away, lets a guest knock", () => {
    setRoomAccess("r2", { privacy: "confidential", ownerId: "o", allowed: ["a"], at: 0 });
    expect(listedFor("r2", "b")).toBe(true);
    expect(doorFor("r2", "a", false)).toBe("in");
    expect(doorFor("r2", "b", false)).toBe("refuse");
    expect(doorFor("r2", "guest-1", true)).toBe("knock");
    expect(isInvited("r2", "o")).toBe(true);
  });

  it("a room nobody set up is an ordinary room", () => {
    expect(privacyOf("r9")).toBe("open");
    expect(listedFor("r9", null)).toBe(true);
    expect(doorFor("r9", "b", false)).toBe("knock");
  });
});
