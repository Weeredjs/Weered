import { describe, expect, it } from "vitest";
import { firstCalendar, isYours, sortCalendars, type CalendarFloor } from "../lib/yourCalendar";

// Someone who had only joined one firm's floor to look round opened "Your
// calendar" and got that firm's booking page (reported 2026-12-14).
const f = (id: string, p: Partial<CalendarFloor> = {}): CalendarFloor => ({
  id,
  name: id,
  runs: false,
  firm: false,
  ...p,
});

describe("whose calendar opens as yours", () => {
  it("opens none when you've only joined other firms' floors", () => {
    expect(firstCalendar([f("sbt")])).toBe("");
    expect(firstCalendar([])).toBe("");
    expect(isYours(f("sbt"))).toBe(false);
    expect(isYours(undefined)).toBe(false);
  });

  it("opens the floor you run, then your firm's", () => {
    const list = [f("joined"), f("firm", { firm: true }), f("mine", { runs: true })];
    expect(sortCalendars(list).map((x) => x.id)).toEqual(["mine", "firm", "joined"]);
    expect(firstCalendar(list)).toBe("mine");
    expect(firstCalendar(list.slice(0, 2))).toBe("firm");
  });

  it("opens the floor that was asked for", () => {
    expect(firstCalendar([f("mine", { runs: true }), f("joined")], "joined")).toBe("joined");
  });
});
