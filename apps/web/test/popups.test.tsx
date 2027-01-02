// @vitest-environment jsdom
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import FloorPlanCard from "../components/office/FloorPlanCard";
import FathomAsk from "../components/office/FathomAsk";
import HandOver from "../components/office/HandOver";
import { onVeil, useEscape } from "../lib/a11y";
import { weeredConfirm } from "../lib/confirm";

// A pop-up closes by its Close button, by Escape and by a click on the dimmed
// page behind it (lib/a11y.ts). A click inside it neither closes it nor reaches
// whatever opened it.
describe("a pop-up", () => {
  afterEach(cleanup);
  function Popup({ close, open = true }: { close: () => void; open?: boolean }) {
    useEscape(open, close);
    return (
      <div data-testid="veil" role="presentation" onClick={onVeil(close)}>
        <div role="dialog" aria-label="Test">
          <p>Words</p>
        </div>
      </div>
    );
  }

  it("closes on a click behind it, not on one inside", () => {
    const close = vi.fn();
    const opener = vi.fn();
    const v = render(
      <section onClick={opener}>
        <Popup close={close} />
      </section>,
    );
    fireEvent.click(v.getByText("Words"));
    fireEvent.click(v.getByRole("dialog"));
    expect(close).not.toHaveBeenCalled();
    expect(opener).not.toHaveBeenCalled();
    fireEvent.click(v.getByTestId("veil"));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("closes on Escape while it's open, and only then", () => {
    const close = vi.fn();
    const v = render(<Popup close={close} />);
    fireEvent.keyDown(window, { key: "a" });
    expect(close).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(close).toHaveBeenCalledTimes(1);
    v.rerender(<Popup close={close} open={false} />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe("Escape, with more than one thing open", () => {
  afterEach(cleanup);
  const escape = (on: Element | Window = window) =>
    fireEvent.keyDown(on, { key: "Escape", bubbles: true, cancelable: true });
  function Two({ a, b }: { a: () => void; b: () => void }) {
    const [[one, two], set] = React.useState([true, false]);
    useEscape(one, () => (a(), set(([, t]) => [false, t])));
    useEscape(two, () => (b(), set(([o]) => [o, false])));
    return <button onClick={() => set([true, true])}>Open the second</button>;
  }

  it("closes the one opened last, then the one under it, then nothing", () => {
    const [a, b] = [vi.fn(), vi.fn()];
    const v = render(<Two a={a} b={b} />);
    fireEvent.click(v.getByText("Open the second"));
    escape();
    expect([a.mock.calls.length, b.mock.calls.length]).toEqual([0, 1]);
    escape();
    expect([a.mock.calls.length, b.mock.calls.length]).toEqual([1, 1]);
    escape();
    expect([a.mock.calls.length, b.mock.calls.length]).toEqual([1, 1]);
  });

  it("keeps its place when the one under it draws itself again", () => {
    const [a, b] = [vi.fn(), vi.fn()];
    const One = ({ close }: { close: () => void }) => (useEscape(true, close), null);
    const draw = (n: number) => (
      <>
        <One close={() => a(n)} />
        <One close={() => b(n)} />
      </>
    );
    const v = render(draw(1));
    v.rerender(draw(2));
    escape();
    expect(b.mock.calls).toEqual([[2]]);
    expect(a).not.toHaveBeenCalled();
  });

  it("leaves what's open alone when something in it used the key", () => {
    const close = vi.fn();
    const Box = () => {
      useEscape(true, close);
      return <input aria-label="Say" onKeyDown={(e) => e.key === "Escape" && e.preventDefault()} />;
    };
    const v = render(<Box />);
    escape(v.getByLabelText("Say"));
    expect(close).not.toHaveBeenCalled();
    escape();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("answers a question on top of a story without closing the story", async () => {
    const close = vi.fn();
    const Story = () => (useEscape(true, close), null);
    render(<Story />);
    const answer = weeredConfirm({ title: "Drop your words?" });
    await act(async () => {});
    escape(document.activeElement || document.body);
    expect(await answer).toBe(false);
    expect(close).not.toHaveBeenCalled();
    escape();
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe("Reply All's pop-ups", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      async () =>
        ({ ok: true, status: 200, json: async () => ({ ok: true, open: true, links: [] }) }) as any,
    );
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });
  const veilOf = (dialog: HTMLElement) => dialog.parentElement!;

  it.each([
    [
      "the floor's plan",
      (c: () => void) => <FloorPlanCard lobbyId="f" floorName="F" onClose={c} />,
    ],
    ["Ask Fathom", (c: () => void) => <FathomAsk onClose={c} />],
  ])("%s", async (_name, make) => {
    const close = vi.fn();
    const v = render(make(close));
    await act(async () => {});
    const box = v.getByRole("dialog");
    fireEvent.click(box);
    expect(close).not.toHaveBeenCalled();
    fireEvent.click(veilOf(box));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(close).toHaveBeenCalledTimes(2);
  });

  it("Hand over: Escape closes it, which it didn't", async () => {
    const v = render(<HandOver lobbyId="f" floorName="F" />);
    await act(async () => {});
    fireEvent.click(v.getByRole("button", { name: "Hand over" }));
    expect(v.getByRole("dialog", { name: "Hand over" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(v.queryByRole("dialog")).toBeNull();
  });
});

// Hand over opened in the page's top corner, with nothing dimmed: it wore a
// class that only the pop-ups beside it had the style for.
const ROOT = join(__dirname, "..", "components");
const files = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? files(p) : /\.tsx$/.test(n) ? [p] : [];
  });
const all = files(ROOT).map((p) => ({ p, s: readFileSync(p, "utf8") }));

describe("every dimmed page", () => {
  it("is styled by the pop-up that wears it", () => {
    const wearing = all.filter((f) => f.s.includes('className="ofc-gp-veil"'));
    expect(wearing.length).toBeGreaterThanOrEqual(6);
    expect(wearing.filter((f) => !f.s.includes(".ofc-gp-veil{")).map((f) => f.p)).toEqual([]);
  });

  it("has Escape too", () => {
    const veils = all.filter((f) => f.s.includes("onClick={onVeil("));
    expect(veils.length).toBeGreaterThanOrEqual(12);
    expect(veils.filter((f) => !/useEscape\(|"Escape"/.test(f.s)).map((f) => f.p)).toEqual([]);
  });
});
