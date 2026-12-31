import { describe, expect, it } from "vitest";
import {
  addRsvp,
  applyFloorSettings,
  asStore,
  dueReminders,
  floorCal,
  reminderLine,
  whenIn,
  type CalFile,
} from "../../src/lib/floorCalendar";
import { openSlots } from "../../src/lib/officeBooking";

const H = 3600_000;
const empty = (): CalFile => ({ floors: {}, rsvps: {}, invited: {} });

describe("a floor's calendar", () => {
  it("starts closed, named for the floor", () => {
    const c = empty();
    const f = floorCal(c, "northwind", "Northwind Benefits");
    expect(f.open).toBe(false);
    expect(f.hostName).toBe("Northwind Benefits");
    expect(c.floors.northwind).toBe(f);
  });

  it("takes the owner's zone, hours and address, and refuses junk", () => {
    const f = floorCal(empty(), "x", "X");
    applyFloorSettings(f, {
      open: true,
      tz: "America/Vancouver",
      hostEmail: "not an email",
      hostName: "Robin Vale",
    });
    expect(f.open).toBe(true);
    expect(f.settings.tz).toBe("America/Vancouver");
    expect(f.hostEmail).toBe("");
    expect(f.hostName).toBe("Robin Vale");
    applyFloorSettings(f, { tz: "Europe/Paris" });
    expect(f.settings.tz).toBe("America/Vancouver");
  });

  it("opens its slots in its own zone", () => {
    const f = floorCal(empty(), "x", "X");
    applyFloorSettings(f, { tz: "America/Vancouver", leadHours: 0 });
    // A Monday in July: British Columbia and Alberta stopped changing their
    // clocks in 2026, and an older Node still sets them back for the winter.
    const now = Date.parse("2027-07-05T08:00:00Z");
    const first = openSlots(asStore(f), now)[0];
    expect(first).toBe("2027-07-05T16:00:00.000Z"); // 9:00 Pacific
  });

  it("says the time in the floor's zone", () => {
    expect(whenIn("2027-07-05T16:00:00.000Z", "America/Vancouver")).toMatch(/9:00 a\.m\. Pacific$/);
    expect(whenIn("2027-07-05T16:00:00.000Z", "America/Edmonton")).toMatch(/10:00 a\.m\. Alberta$/);
    expect(whenIn("2027-01-04T17:00:00.000Z")).toMatch(/1:00 p\.m\. Atlantic$/);
  });
});

describe("reminders", () => {
  const start = Date.parse("2027-01-10T15:00:00Z");
  it("sends the day-before note once, only for what was set up well ahead", () => {
    expect(dueReminders(start, start - 3 * 24 * H, {}, start - 23 * H)).toEqual(["day"]);
    expect(dueReminders(start, start - 3 * 24 * H, { day: "x" }, start - 23 * H)).toEqual([]);
    expect(dueReminders(start, start - 26 * H, {}, start - 23 * H)).toEqual([]);
  });
  it("sends the fifteen-minute note, never after it starts", () => {
    expect(dueReminders(start, start - 2 * H, {}, start - 12 * 60_000)).toEqual(["soon"]);
    expect(dueReminders(start, start - 10 * 60_000, {}, start - 5 * 60_000)).toEqual([]);
    expect(dueReminders(start, start - 2 * H, {}, start + 60_000)).toEqual([]);
  });
});

describe("the reminder's sentence", () => {
  it("keeps the host's name as written in the plain text", () => {
    expect(reminderLine(false, "Lee & Sons", "2:30 p.m. Atlantic", "tomorrow")).toBe(
      "A reminder: you meet Lee & Sons tomorrow at 2:30 p.m. Atlantic.",
    );
    expect(reminderLine(true, "Lee & Sons", "2:30 p.m. Atlantic", "today")).toBe(
      "Your time with Lee & Sons starts at 2:30 p.m. Atlantic. Come up to the floor.",
    );
  });
});

describe("RSVPs", () => {
  it("adds someone once, by account or by address", () => {
    const c = empty();
    const a = addRsvp(c, "ev1", { userId: "u1", name: "Pat Lee", email: "pat@example.com" });
    expect(a.ok && a.fresh).toBe(true);
    const b = addRsvp(c, "ev1", { name: "Pat", email: "PAT@example.com" });
    expect(b.ok && !b.fresh).toBe(true);
    expect(c.rsvps.ev1).toHaveLength(1);
    expect(addRsvp(c, "ev1", { name: "", email: "x@example.com" }).ok).toBe(false);
    expect(addRsvp(c, "ev1", { name: "Sam", email: "nope" }).ok).toBe(false);
  });
});
