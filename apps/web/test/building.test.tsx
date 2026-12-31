// @vitest-environment jsdom
// The building: its sky is Halifax's own, and where motion is off, or nothing
// can draw it, it is the drawing it always was.
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  atHour,
  clockWords,
  fireworksNight,
  halifaxHours,
  lightAt,
  moonAt,
  sunAt,
  toScene,
} from "../components/office/building/halifaxSky";
import { skyTones } from "../components/office/building/tones";

const at = (iso: string) => Date.parse(iso);

describe("the sky over the building", () => {
  it("tells Halifax time, winter and summer", () => {
    expect(halifaxHours(at("2026-12-28T16:30:00Z"))).toBeCloseTo(12.5, 2);
    expect(halifaxHours(at("2026-07-01T16:30:00Z"))).toBeCloseTo(13.5, 2);
  });

  it("puts the sun down behind the tower at about twenty to five in late December", () => {
    const up = (iso: string) => toScene(sunAt(at(iso)))[1];
    expect(up("2026-12-28T20:25:00Z")).toBeGreaterThan(0);
    expect(up("2026-12-28T20:55:00Z")).toBeLessThan(0);
    // west is into the picture, south is to the left
    const [x, , z] = toScene(sunAt(at("2026-12-28T20:25:00Z")));
    expect(z).toBeLessThan(0);
    expect(x).toBeLessThan(0);
  });

  it("is light at noon, dark at midnight, and golden only near the edges of the day", () => {
    const noon = lightAt(at("2026-12-28T16:20:00Z"));
    const night = lightAt(at("2026-12-29T04:20:00Z"));
    const dusk = lightAt(at("2026-12-28T20:30:00Z"));
    expect(noon.light).toBeGreaterThan(0.8);
    expect(night.light).toBeLessThan(0.05);
    expect(dusk.warm).toBeGreaterThan(noon.warm);
    expect(dusk.warm).toBeGreaterThan(night.warm);
  });

  it("gives every hour of the day and any weather a colour that is a real number", () => {
    const now = at("2026-12-28T16:00:00Z");
    for (let h = 0; h < 24; h += 0.5) {
      const t = atHour(now, h);
      expect(Math.abs(halifaxHours(t) - h)).toBeLessThan(0.02);
      const { light, warm } = lightAt(t);
      for (const [cloud, fog] of [
        [0, 0],
        [1, 1],
      ]) {
        const { top, low } = skyTones(light, warm, cloud, fog);
        for (const c of [...top, ...low]) {
          expect(c).toBeGreaterThanOrEqual(0);
          expect(c).toBeLessThanOrEqual(1);
        }
      }
      for (const v of [...toScene(sunAt(t)), ...toScene(moonAt(t))])
        expect(Math.abs(v)).toBeLessThanOrEqual(1.0001);
    }
  });

  it("says the time the way people do", () => {
    expect(clockWords(0)).toMatch(/^12:00\s?am$/i);
    expect(clockWords(12)).toMatch(/^12:00\s?pm$/i);
    expect(clockWords(16.5)).toMatch(/^4:30\s?pm$/i);
  });

  it("lights fireworks by itself on New Year's Eve and Canada Day, and no other night", () => {
    expect(fireworksNight(at("2027-01-01T03:30:00Z"))).toBe(true); // 11:30 pm, Dec 31
    expect(fireworksNight(at("2027-07-02T01:30:00Z"))).toBe(true); // 10:30 pm, Jul 1
    expect(fireworksNight(at("2026-12-31T16:00:00Z"))).toBe(false);
    expect(fireworksNight(at("2026-12-29T02:00:00Z"))).toBe(false);
  });
});

const drawn3d = vi.fn();
vi.mock("../components/office/building/Building3D", () => ({
  default: ({ onFail }: { onFail: () => void }) => {
    drawn3d();
    return (
      <button type="button" onClick={onFail}>
        the scene
      </button>
    );
  },
}));
vi.mock("../components/office/BuildingFlat", () => ({ default: () => <p>the drawing</p> }));

describe("which building is shown", () => {
  beforeEach(() => {
    drawn3d.mockClear();
    window.matchMedia = vi.fn().mockReturnValue({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }) as any;
  });
  afterEach(() => {
    cleanup();
    document.documentElement.removeAttribute("data-weered-reduce-motion");
  });

  it("is the scene, until it can't be drawn", async () => {
    const { default: BuildingView } = await import("../components/office/BuildingView");
    render(<BuildingView whole />);
    (await screen.findByText("the scene")).click();
    expect(await screen.findByText("the drawing")).toBeTruthy();
  });

  it("is the drawing where animations are off, and the scene is never fetched", async () => {
    document.documentElement.setAttribute("data-weered-reduce-motion", "1");
    const { default: BuildingView } = await import("../components/office/BuildingView");
    render(<BuildingView />);
    await waitFor(() => expect(screen.getByText("the drawing")).toBeTruthy());
    expect(drawn3d).not.toHaveBeenCalled();
  });
});
