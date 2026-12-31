// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import MapGate from "../app/map/MapGate";
import { PHONE_SCREEN } from "../lib/phoneScreen";

vi.mock("../app/map/MapContent", () => ({ default: () => <div>the map</div> }));

function screenIs(phone: boolean) {
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: q === PHONE_SCREEN && phone,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("the Locator on a phone", () => {
  it("is the map on a computer", () => {
    screenIs(false);
    render(<MapGate />);
    expect(screen.getByText("the map")).toBeTruthy();
  });

  it("is off, with a way home, and asks the server nothing for a visitor", () => {
    screenIs(true);
    const ask = vi.fn();
    vi.stubGlobal("fetch", ask);
    render(<MapGate />);
    expect(screen.queryByText("the map")).toBeNull();
    expect(screen.getByRole("heading").textContent).toContain("isn't available on phones");
    expect(screen.getByRole("link").getAttribute("href")).toBe("/home");
    expect(screen.queryByRole("button")).toBeNull();
    expect(ask).not.toHaveBeenCalled();
  });

  it("still lets someone who shares their location stop", async () => {
    screenIs(true);
    localStorage.setItem("weered_user", '{"id":"u1"}');
    const ask = vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === "DELETE"
        ? { ok: true, json: async () => ({ ok: true }) }
        : { ok: true, json: async () => ({ optIn: true }) },
    );
    vi.stubGlobal("fetch", ask);
    render(<MapGate />);
    fireEvent.click(await screen.findByRole("button", { name: "Stop sharing" }));
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain("stopped sharing"),
    );
    expect(ask.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(true);
  });

  it("says so when stopping didn't go through", async () => {
    screenIs(true);
    localStorage.setItem("weered_user", '{"id":"u1"}');
    vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) =>
      init?.method === "DELETE"
        ? { ok: false, json: async () => ({}) }
        : { ok: true, json: async () => ({ optIn: true }) },
    );
    render(<MapGate />);
    fireEvent.click(await screen.findByRole("button", { name: "Stop sharing" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("still shared"));
    expect(screen.getByRole("button", { name: "Stop sharing" })).toBeTruthy();
  });

  it("draws the line in the same place in the stylesheet, and the Menu leaves the link out", () => {
    const css = readFileSync(join(__dirname, "../app/styles/43-phone.css"), "utf8");
    expect(css).toContain(
      `@media ${PHONE_SCREEN} {\n  .weered-not-phone {`.replace(
        /\n/g,
        css.includes("\r\n") ? "\r\n" : "\n",
      ),
    );
    expect(css).toContain('.weered-overlay-panel-left a.weered-left-link[href="/map"]');
  });
});
