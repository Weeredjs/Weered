// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTopWindow } from "../lib/backButton";

// The phone app's back button closes what is open over the page before it
// leaves the page.
const add = (html: string) => {
  document.body.insertAdjacentHTML("beforeend", html);
  return document.body.lastElementChild as HTMLElement;
};

describe("the back button", () => {
  beforeEach(() => {
    // jsdom lays nothing out: everything it shows has a size.
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
      width: 100,
      height: 100,
    } as DOMRect);
  });
  afterEach(() => {
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("leaves the page alone to go back when nothing is over it", async () => {
    add('<div class="weered-dock-drawer" style="visibility:hidden"></div>');
    const heard = vi.fn();
    window.addEventListener("keydown", heard);
    expect(await closeTopWindow()).toBe(false);
    expect(heard).not.toHaveBeenCalled();
    window.removeEventListener("keydown", heard);
  });

  it("closes a window that listens for Escape", async () => {
    const sheet = add('<div class="weered-sheet-root"></div>');
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && sheet.remove();
    window.addEventListener("keydown", onKey);
    expect(await closeTopWindow()).toBe(true);
    window.removeEventListener("keydown", onKey);
  });

  it("presses Close on one that doesn't", async () => {
    const panel = add(
      '<div class="weered-overlay-panel"><button aria-label="Close panel"></button></div>',
    );
    panel.querySelector("button")!.addEventListener("click", () => panel.remove());
    expect(await closeTopWindow()).toBe(true);
  });

  it("closes one, and leaves open the window that was under it", async () => {
    const under = add(
      '<div aria-modal="true" style="visibility:hidden"><button aria-label="Close"></button></div>',
    );
    const pressed = vi.fn();
    under.querySelector("button")!.addEventListener("click", pressed);
    const sheet = add('<div class="weered-sheet-root"></div>');
    const onKey = () => {
      sheet.remove();
      under.style.visibility = "visible";
    };
    window.addEventListener("keydown", onKey);
    expect(await closeTopWindow()).toBe(true);
    expect(pressed).not.toHaveBeenCalled();
    window.removeEventListener("keydown", onKey);
  });

  it("says so when it won't close, so back still works", async () => {
    add('<div aria-modal="true"></div>');
    expect(await closeTopWindow()).toBe(false);
  });
});
