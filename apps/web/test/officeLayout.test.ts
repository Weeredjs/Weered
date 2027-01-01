// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { applyLayout, followMyLayout, keepLayout, myLayout } from "../lib/officeLayout";
import { PREFS_OWNER_KEY, pullUiPrefs, readUiPrefs } from "../lib/uiPrefs";

const shown = () => document.documentElement.getAttribute("data-office-layout");

// What a newcomer lands on in the Commons.
describe("the open floor's first layout", () => {
  beforeEach(() => localStorage.clear());

  it("starts a newcomer on the news, and keeps what a visitor picked", async () => {
    applyLayout(myLayout());
    expect(shown()).toBe("feed");
    // Shown, not chosen: a later first layout still reaches them.
    expect(localStorage.getItem("office:layout")).toBeNull();
    expect(await keepLayout("board")).toBe(true);
    expect(myLayout()).toBe("board");
    expect(shown()).toBe("board");
    localStorage.setItem("office:layout", "gone");
    expect(myLayout()).toBe("feed");
  });

  it("puts the other panels behind buttons under the building, and nothing else", async () => {
    const { BoardDoors } = await import("../components/office/Atrium");
    const { render, screen } = await import("@testing-library/react");
    render(React.createElement(BoardDoors, { but: "building" }));
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "News",
      "Insurer sign-ins",
      "Renewal math",
    ]);
  });
});

// A member's pick is on their account. It used to stay in the browser it was
// made in: one computer showed the news, another the board from before it.
describe("a member's layout", () => {
  let account: Record<string, unknown>;
  let refuse = false;
  const saves: unknown[] = [];
  let undo: () => void = () => {};

  beforeEach(() => {
    localStorage.clear();
    account = {};
    refuse = false;
    saves.length = 0;
    localStorage.setItem("weered_user", JSON.stringify({ id: "me" }));
    localStorage.setItem(PREFS_OWNER_KEY, "me");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method !== "PATCH") return Response.json({ ok: true, prefs: account });
        if (refuse) return Response.json({ ok: false }, { status: 500 });
        const { prefs } = JSON.parse(String(init.body));
        saves.push(prefs);
        account = { ...account, ...prefs };
        return Response.json({ ok: true, prefs: account });
      }),
    );
    undo = followMyLayout();
  });
  afterEach(() => {
    undo();
    vi.unstubAllGlobals();
  });

  it("is saved to the account, and only that", async () => {
    expect(await keepLayout("quiet")).toBe(true);
    expect(saves).toEqual([{ officeLayout: "quiet" }]);
    expect(shown()).toBe("quiet");
    expect(localStorage.getItem("office:layout")).toBeNull();
  });

  it("reaches their other devices, on a floor already open", async () => {
    expect(shown()).toBe("feed");
    account = { officeLayout: "desk" };
    await pullUiPrefs({ ifChanged: true });
    expect(shown()).toBe("desk");
  });

  it("isn't what this browser kept before", () => {
    localStorage.setItem("office:layout", "board");
    applyLayout(myLayout());
    expect(shown()).toBe("feed");
  });

  it("is nothing once they pick the standard one, so they follow it", async () => {
    await keepLayout("board");
    await keepLayout("feed");
    expect(saves).toEqual([{ officeLayout: "board" }, { officeLayout: "none" }]);
    expect(shown()).toBe("feed");
  });

  it("stays as it was when the account doesn't take it, and the picker says so", async () => {
    const { default: LayoutPicker } = await import("../components/office/LayoutPicker");
    const { fireEvent, render, screen, waitFor, cleanup } = await import("@testing-library/react");
    render(React.createElement(LayoutPicker, { note: "" }));
    const on = () =>
      screen.getAllByRole("button").find((b) => b.getAttribute("aria-pressed") === "true");
    expect(screen.getByText(/Kept with your account/)).toBeTruthy();
    refuse = true;
    fireEvent.click(screen.getByText("Full board"));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/didn't save/));
    expect(on()?.textContent).toMatch(/^News feed/);
    expect(shown()).toBe("feed");
    expect(readUiPrefs().officeLayout).toBeUndefined();
    refuse = false;
    fireEvent.click(screen.getByText("Full board"));
    await waitFor(() => expect(shown()).toBe("board"));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(on()?.textContent).toMatch(/^Full board/);
    cleanup();
  });
});
