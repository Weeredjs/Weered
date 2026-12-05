import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, beforeAll } from "vitest";

// My office (2026-12-05).
const FILE = path.join(os.tmpdir(), `my-offices-${process.pid}.json`);
beforeAll(() => {
  process.env.MY_OFFICES_FILE = FILE;
  try {
    fs.unlinkSync(FILE);
  } catch {}
});

import {
  cleanStatusText,
  floatingOfficeIds,
  isMyOfficeRoom,
  newOfficeRoomId,
  officeOfUser,
  ownerOfOffice,
  saveOffice,
  shownStatus,
  type MyOffice,
} from "../../src/lib/myOffice";

const base: MyOffice = {
  roomId: newOfficeRoomId(),
  lobbyId: "commons",
  pinned: false,
  door: "knock",
  mode: "auto",
  text: "",
  at: 0,
};

describe("a member's own office", () => {
  it("gets a random room id, in its own namespace", () => {
    expect(newOfficeRoomId()).not.toBe(newOfficeRoomId());
    expect(isMyOfficeRoom(newOfficeRoomId())).toBe(true);
    expect(isMyOfficeRoom("my-lobby")).toBe(false);
    expect(isMyOfficeRoom("mtg-eceb-office")).toBe(false);
  });

  it("is kept, found by its room, and floats off every list until pinned", () => {
    saveOffice("u1", base);
    expect(officeOfUser("u1")?.roomId).toBe(base.roomId);
    expect(ownerOfOffice(base.roomId)).toBe("u1");
    expect(floatingOfficeIds().has(base.roomId)).toBe(true);
    saveOffice("u1", { ...base, pinned: true, lobbyId: "atlasyork" });
    expect(floatingOfficeIds().has(base.roomId)).toBe(false);
  });
});

describe("the dot on a member's name", () => {
  it("is Occupied in auto when someone is in with them, Available alone", () => {
    expect(shownStatus(base, true, { owner: true, others: 1 }).state).toBe("occupied");
    expect(shownStatus(base, true, { owner: true, others: 0 }).state).toBe("available");
    // Someone waiting in an empty office doesn't make it Occupied.
    expect(shownStatus(base, true, { owner: false, others: 1 }).state).toBe("available");
  });

  it("is Busy with the door closed, what they set otherwise, and Offline offline", () => {
    const dnd = shownStatus({ ...base, door: "dnd" }, true, { owner: true, others: 0 });
    expect(dnd).toMatchObject({ state: "busy", label: "Do not disturb" });
    expect(shownStatus({ ...base, mode: "away" }, true, { owner: false, others: 0 }).state).toBe(
      "away",
    );
    expect(
      shownStatus({ ...base, mode: "busy", text: "Back at 2" }, true, { owner: true, others: 0 }),
    ).toMatchObject({ state: "busy", label: "Back at 2" });
    expect(
      shownStatus({ ...base, text: "Back at 2" }, false, { owner: false, others: 0 }),
    ).toMatchObject({ state: "offline", label: "Offline" });
  });

  it("takes the member's own words plainly and short", () => {
    expect(cleanStatusText("  Back <b>at</b> 2\n ")).toBe("Back bat/b 2");
    expect(cleanStatusText("x".repeat(80))).toHaveLength(40);
  });
});
