// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav }));
import { useGoTo } from "../lib/goTo";
import { recordingRuns } from "../lib/recordingHold";

afterEach(() => {
  recordingRuns(false);
  nav.push.mockClear();
  vi.unstubAllGlobals();
});

describe("opening a page from an alert or a card", () => {
  it("loads it afresh, unless that would take a recording with it", () => {
    const loc = { href: "" };
    vi.stubGlobal("location", loc);
    Object.defineProperty(window, "location", { value: loc, configurable: true });
    const go = renderHook(() => useGoTo()).result.current;
    go("/room/r1");
    expect([loc.href, nav.push.mock.calls.length]).toEqual(["/room/r1", 0]);
    recordingRuns(true);
    go("/room/r2");
    expect(loc.href).toBe("/room/r1");
    expect(nav.push).toHaveBeenCalledWith("/room/r2");
    // Another site can't open inside this one.
    go("https://example.com/");
    expect(loc.href).toBe("https://example.com/");
  });
});
