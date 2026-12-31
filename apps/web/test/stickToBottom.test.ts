// @vitest-environment jsdom
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, renderHook } from "@testing-library/react";
import { isAtBottom, AT_BOTTOM_SLOP, useStickToBottom } from "../lib/useStickToBottom";

// This predicate decides whether a chat follows new messages or leaves the
// reader alone. Both failure directions are silent, so they are pinned here.
describe("isAtBottom", () => {
  it("is true when scrolled exactly to the bottom", () => {
    expect(isAtBottom(400, 600, 1000)).toBe(true);
  });

  it("tolerates being a hair short — sub-pixel rounding and a clipped last row", () => {
    expect(isAtBottom(400 - AT_BOTTOM_SLOP + 1, 600, 1000)).toBe(true);
  });

  it("is false once the reader has genuinely scrolled up", () => {
    // Just beyond the slop: reading history, must not be yanked down.
    expect(isAtBottom(400 - AT_BOTTOM_SLOP - 1, 600, 1000)).toBe(false);
    expect(isAtBottom(0, 600, 5000)).toBe(false);
  });

  it("treats a list shorter than its viewport as at the bottom", () => {
    // Nothing to scroll. Without the guard the arithmetic goes negative and a
    // short room would read as 'scrolled up', so it would never auto-follow.
    expect(isAtBottom(0, 600, 200)).toBe(true);
    expect(isAtBottom(0, 600, 600)).toBe(true);
  });

  it("handles the empty list without dividing the world by zero", () => {
    expect(isAtBottom(0, 0, 0)).toBe(true);
  });

  it("stays true when content grows by less than the slop beneath the reader", () => {
    // An avatar resolving adds a few px. The reader should still be following.
    expect(isAtBottom(400, 600, 1000 + AT_BOTTOM_SLOP - 1)).toBe(true);
  });

  it("goes false when a large embed loads and pushes content well below", () => {
    expect(isAtBottom(400, 600, 1000 + AT_BOTTOM_SLOP + 200)).toBe(false);
  });
});

// The hook on a list of a known size: a 100px box, `inner` px of messages.
describe("useStickToBottom", () => {
  let resized: () => void = () => {};
  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: () => void) {
          resized = cb;
        }
        observe() {}
        disconnect() {}
      },
    );
    // Only the jump itself, not the settling after it.
    vi.stubGlobal("requestAnimationFrame", () => null);
    vi.stubGlobal("cancelAnimationFrame", () => {});
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  /** Messages `from` to `to`, oldest first. */
  const said = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i) => ({ id: `m${from + i}` }));

  function list(inner: number, first: { id: string }[] = []) {
    const el = document.createElement("div");
    const size = { box: 100, inner };
    Object.defineProperty(el, "clientHeight", { get: () => size.box });
    Object.defineProperty(el, "scrollHeight", { get: () => size.inner });
    el.scrollTo = ((o: ScrollToOptions) => {
      el.scrollTop = Math.max(0, Math.min(o.top ?? 0, size.inner - size.box));
    }) as typeof el.scrollTo;
    const ref = { current: el };
    const { rerender } = renderHook(
      ({ msgs, mine }: { msgs: { id: string }[]; mine: boolean }) =>
        useStickToBottom(ref, "room", msgs, mine),
      { initialProps: { msgs: first, mine: false } },
    );
    return {
      el,
      size,
      show: (msgs: { id: string }[], mine = false) => rerender({ msgs, mine }),
    };
  }
  /** The list is somewhere, whoever put it there, and says so. */
  const moved = (el: HTMLElement, to = el.scrollTop) => {
    el.scrollTop = to;
    el.dispatchEvent(new Event("scroll"));
  };
  /** The reader turns the wheel. */
  const wheel = (el: HTMLElement, to: number) => {
    el.dispatchEvent(new WheelEvent("wheel", { deltaY: to - el.scrollTop }));
    moved(el, to);
  };

  it("opens on the newest line when messages land before the event for its own jump", () => {
    // "Crickets." is a little taller than a small box, so arriving jumps 13px.
    const { el, size, show } = list(113);
    expect(el.scrollTop).toBe(13);
    size.inner = 2000;
    moved(el);
    show(said(1, 24));
    expect(el.scrollTop).toBe(1900);
  });

  it("leaves a reader who moved up where they are, until they come back down", () => {
    const { el, size, show } = list(2000, said(1, 24));
    wheel(el, 300);
    size.inner = 2060;
    show(said(1, 25));
    resized();
    expect(el.scrollTop).toBe(300);
    wheel(el, 1960);
    size.inner = 2120;
    show(said(1, 26));
    expect(el.scrollTop).toBe(2020);
  });

  it("follows a list that's full, where the oldest goes as the newest comes", () => {
    const { el, size, show } = list(9000, said(1, 200));
    moved(el);
    // The one that left was 40px, the one that came is 200.
    size.inner = 9160;
    show(said(2, 201));
    expect(el.scrollTop).toBe(9060);
  });

  it("doesn't take a list that moves by itself for the reader", () => {
    // Just after a jump its rows get their real heights: the ones above turn out
    // shorter, the newest taller, and nobody has touched it.
    const { el, size, show } = list(9000, said(1, 200));
    size.inner = 9200;
    moved(el, 8600);
    show(said(2, 201));
    expect(el.scrollTop).toBe(9100);
  });

  it("lets go when something else on the page takes them up it, once it's still", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const { el, size, show } = list(2000, said(1, 24));
      vi.setSystemTime(Date.now() + 5000);
      moved(el, 300); // a press on a pinned message, outside the list
      size.inner = 2060;
      show(said(1, 25));
      expect(el.scrollTop).toBe(300);
    } finally {
      vi.useRealTimers();
    }
  });

  it("brings a reader down to what they say themselves", () => {
    const { el, size, show } = list(2000, said(1, 24));
    wheel(el, 300);
    size.inner = 2060;
    show(said(1, 25), true);
    expect(el.scrollTop).toBe(1960);
  });

  it("leaves a reader alone when the newest is taken back and the one before is theirs", () => {
    const { el, size, show } = list(2000, said(1, 24));
    wheel(el, 300);
    size.inner = 1960;
    show(said(1, 23), true);
    expect(el.scrollTop).toBe(300);
  });

  it("keeps the newest line in view when the box gets smaller", () => {
    const { el, size } = list(2000, said(1, 24));
    moved(el);
    size.box = 40;
    resized();
    expect(el.scrollTop).toBe(1960);
  });
});
