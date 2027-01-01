// @vitest-environment jsdom
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import React from "react";
import { cleanup, render, waitFor } from "@testing-library/react";
import UiPrefsSync, { AGAIN_MS } from "../components/UiPrefsSync";
import { PREFS_EVENT, PREFS_KEY, PREFS_OWNER_KEY, readUiPrefs } from "../lib/uiPrefs";

// A phone's app stays open for days: a look picked on the computer reaches it
// when it comes back to the front.
let account: any;
let asked = 0;
let now = 1_800_000_000_000;
const painted = vi.fn();
const comeBack = () => document.dispatchEvent(new Event("visibilitychange"));

describe("UiPrefsSync", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    asked = 0;
    account = { shape: "soft", palette: "void" };
    localStorage.setItem("weered_user", JSON.stringify({ id: "me" }));
    localStorage.setItem(PREFS_OWNER_KEY, "me");
    vi.spyOn(Date, "now").mockImplementation(() => now);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        asked++;
        return new Response(JSON.stringify({ ok: true, prefs: account }));
      }),
    );
    window.addEventListener(PREFS_EVENT, painted);
  });
  afterEach(() => {
    cleanup();
    window.removeEventListener(PREFS_EVENT, painted);
    painted.mockClear();
    document.documentElement.removeAttribute("data-weered-shell-design");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  const start = async () => {
    render(<UiPrefsSync />);
    await waitFor(() => expect(readUiPrefs().shape).toBe("soft"));
    await waitFor(() => expect(painted).toHaveBeenCalledTimes(1));
  };

  it("takes the look picked elsewhere on coming back after a while", async () => {
    await start();
    account = { shape: "square", palette: "void" };
    comeBack();
    expect(asked).toBe(1); // too soon to ask again
    now += AGAIN_MS + 1;
    comeBack();
    await waitFor(() => expect(readUiPrefs().shape).toBe("square"));
    expect(document.documentElement.getAttribute("data-weered-shape")).toBe("square");
  });

  it("takes it on a refresh too, and not each time a page opens", async () => {
    const opened = vi.spyOn(performance, "getEntriesByType");
    opened.mockReturnValue([{ type: "navigate" } as unknown as PerformanceEntry]);
    await start();
    account = { shape: "square", palette: "void" };
    cleanup();
    render(<UiPrefsSync />);
    expect(asked).toBe(1);
    cleanup();
    opened.mockReturnValue([{ type: "reload" } as unknown as PerformanceEntry]);
    render(<UiPrefsSync />);
    await waitFor(() => expect(readUiPrefs().shape).toBe("square"));
    expect(asked).toBe(2);
  });

  it("leaves the page alone when nothing changed", async () => {
    await start();
    now += AGAIN_MS + 1;
    comeBack();
    await waitFor(() => expect(asked).toBe(2));
    await new Promise((r) => setTimeout(r, 20));
    expect(painted).toHaveBeenCalledTimes(1);
  });

  it("asks nothing while a look is being tried on, or signed out", async () => {
    await start();
    now += AGAIN_MS + 1;
    document.documentElement.setAttribute("data-weered-shell-design", "phone");
    comeBack();
    expect(asked).toBe(1);
    document.documentElement.removeAttribute("data-weered-shell-design");
    localStorage.removeItem("weered_user");
    comeBack();
    expect(asked).toBe(1);
    expect(localStorage.getItem(PREFS_KEY)).toContain("soft");
  });
});
