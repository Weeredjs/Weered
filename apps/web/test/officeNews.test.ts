import { describe, expect, it } from "vitest";
import { OFFICE_NEWS, ago } from "../lib/officeNews";

// The open floor's front desk lists what's new in the building (James
// 2026-12-05: "Announcements, updates").
describe("what's new in the building", () => {
  it("runs newest first, each with a title and a line", () => {
    const dates = OFFICE_NEWS.map((n) => n.date);
    expect([...dates].sort().reverse()).toEqual(dates);
    for (const n of OFFICE_NEWS) {
      expect(n.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(n.title.length).toBeGreaterThan(2);
      expect(n.line.length).toBeGreaterThan(10);
    }
  });

  it("says how long ago, then the date after a fortnight", () => {
    const now = Date.parse("2026-12-10T15:00:00");
    expect(ago("2026-12-10", now)).toBe("today");
    expect(ago("2026-12-09", now)).toBe("yesterday");
    expect(ago("2026-12-05", now)).toBe("5 days ago");
    expect(ago("2026-11-01", now)).toMatch(/Nov/);
    expect(ago("not a date", now)).toBe("");
  });
});
