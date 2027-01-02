import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { guestBooking, guestRoomId, keepGuest, type GuestBooking } from "../lib/guestSession";
import { refusal } from "../lib/roomRefusal";
import { doorPhase } from "../lib/doorPhase";
import { inviteCard } from "../lib/shareCards";
import { bookedWords } from "../components/office/BookedHere";

// A client without an account on Reply All: in on a link, met at the right
// place, and told plainly when a door stays shut (2027-01-01).
const kept = new Map<string, string>();
beforeEach(() => {
  kept.clear();
  (globalThis as any).localStorage = {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  };
});
afterEach(() => {
  delete (globalThis as any).localStorage;
});

const START = Date.parse("2027-01-08T18:00:00Z");
const booking = (over: Partial<GuestBooking> = {}): GuestBooking => ({
  with: "Jordan",
  when: "Friday, January 8 at 2:00 p.m. Atlantic",
  at: "2:00 p.m. Atlantic",
  start: new Date(START).toISOString(),
  end: new Date(START + 30 * 60_000).toISOString(),
  room: null,
  ...over,
});

describe("where a guest's pass takes them", () => {
  const guest = { id: "g1", name: "Pat", isGuest: true };

  it("remembers the one room a pass is for, and forgets it on the next link", () => {
    keepGuest(guest, "firm", { roomId: "my-00aa11bb22cc" });
    expect(guestRoomId()).toBe("my-00aa11bb22cc");
    keepGuest(guest, "firm");
    expect(guestRoomId()).toBe("");
  });

  it("is nobody's room once an account is signed in on the same browser", () => {
    keepGuest(guest, "firm", { roomId: "my-00aa11bb22cc", booked: booking() });
    kept.set("weered_user", JSON.stringify({ id: "u1", name: "Jordan" }));
    expect(guestRoomId()).toBe("");
    expect(guestBooking("firm", START)).toBeNull();
  });

  it("keeps a booking for its own floor, until an hour after it ends", () => {
    keepGuest(guest, "firm", { booked: booking() });
    expect(guestBooking("firm", START)?.with).toBe("Jordan");
    expect(guestBooking("another", START)).toBeNull();
    expect(guestBooking("firm", START + 85 * 60_000)).not.toBeNull();
    expect(guestBooking("firm", START + 91 * 60_000)).toBeNull();
  });
});

describe("what a booked client is told on the floor", () => {
  it("says to come back when they're early, and that the link still works", () => {
    const early = bookedWords(booking({ room: "my-1" }), START - 3 * 3600_000);
    expect(early.go).toBe(false);
    expect(early.line).toContain("before 2:00 p.m. Atlantic");
  });

  it("sends them to the host's office, or has them wait where they are", () => {
    expect(bookedWords(booking({ room: "my-1", told: true }), START)).toEqual({
      line: "They know you're here. You meet in their office: knock, and they'll let you in.",
      go: true,
    });
    expect(bookedWords(booking({ told: true, byMail: true }), START).line).toMatch(
      /^We've emailed them that you're here\. Stay on this page\./,
    );
    const wait = bookedWords(booking(), START - 5 * 60_000);
    expect(wait.go).toBe(false);
    expect(wait.line).toMatch(/^Stay on this page\./); // never "they know" when nobody was told
  });
});

describe("a door that stays shut", () => {
  const office = { lobby: "this floor", office: true, pro: true, guest: true };
  const weered = { lobby: "Chess", office: false, pro: false, guest: false };

  it("is 'not just now' at an office, with a way to knock again", () => {
    const r = refusal({}, office);
    expect(r.title).toBe("Not just now");
    expect(r.again).toBe("Knock again");
    expect(`${r.title} ${r.body}`).not.toMatch(/moderator|denied/i);
  });

  it("is a moderator's answer in a room on Weered, as before", () => {
    expect(refusal({}, weered)).toMatchObject({
      title: "Entry denied",
      body: "A moderator declined your request",
    });
    expect(refusal({}, weered).again).toBeUndefined();
  });

  it("has its own words for every reason the server gives", () => {
    const plain = refusal({}, weered).body;
    for (const reason of [
      "released",
      "out_of_scope",
      "staff_only",
      "lobby_deleted",
      "private_meeting",
      "rate_limited",
      "level_required",
      "lobby_banned",
      "lobby_kicked",
      "place_gated",
      "join_first",
      "confidential",
      "dnd",
      "kicked",
      "banned",
    ])
      expect(refusal({ reason }, weered).body, reason).not.toBe(plain);
  });
});

describe("from the door to the call", () => {
  it("starts the call when they're let in the second time too", () => {
    // Chose their microphone while knocking, told "not now", knocked again.
    let phase = doorPhase("waiting", "denied", true);
    expect(phase).toBe("away");
    phase = doorPhase(phase, "joining", true);
    expect(phase).toBe("waiting");
    expect(doorPhase(phase, "knocking", true)).toBe("waiting");
    expect(doorPhase(phase, "joined", true)).toBe("waiting"); // and PreJoin starts it
  });

  it("asks again when they hadn't chosen yet", () => {
    expect(doorPhase(doorPhase("ask", "denied", false), "joining", false)).toBe("ask");
  });

  it("asks nothing more of someone already in the call", () => {
    for (const s of ["joining", "joined", "idle"]) expect(doorPhase("done", s, true)).toBe("done");
  });
});

describe("an invite link on Reply All", () => {
  const link = { type: "GUEST", targetId: "firm", targetName: "Acme Benefits" };

  it("never says Weered", () => {
    for (const inv of [null, link, { ...link, type: "LOBBY" }, { ...link, type: "ROOM" }]) {
      const card = inviteCard(inv, "Reply All");
      expect(`${card.title} ${card.description}`).not.toMatch(/weered/i);
    }
    expect(inviteCard(link, "Reply All")).toMatchObject({
      title: "Come into Acme Benefits",
      lobbyId: "firm",
    });
  });
});
