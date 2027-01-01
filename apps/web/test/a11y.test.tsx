// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import React from "react";
import { cleanup, render, fireEvent } from "@testing-library/react";
import { onActivate, useBoxFocus } from "../lib/a11y";

// A pop-up's backdrop closes on Enter or Space (lib/a11y.ts) and holds the
// pop-up's whole form, so a key typed into one of its fields reaches it too.
// Typing a space in a title must not close the pop-up (2026-11-01).
describe("onActivate", () => {
  afterEach(cleanup);

  function popup() {
    const close = vi.fn();
    const view = render(
      <div data-testid="backdrop" tabIndex={0} role="button" onKeyDown={onActivate(close)}>
        <input aria-label="Title" />
      </div>,
    );
    return { close, view };
  }

  it("fires on Enter or Space pressed on the element itself", () => {
    const { close, view } = popup();
    fireEvent.keyDown(view.getByTestId("backdrop"), { key: "Enter" });
    fireEvent.keyDown(view.getByTestId("backdrop"), { key: " " });
    expect(close).toHaveBeenCalledTimes(2);
  });

  it("ignores keys typed into a field inside it, and lets the field have them", () => {
    const { close, view } = popup();
    const field = view.getByLabelText("Title");
    const space = fireEvent.keyDown(field, { key: " " });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(close).not.toHaveBeenCalled();
    // fireEvent returns false when something called preventDefault.
    expect(space).toBe(true);
  });
});

describe("useBoxFocus", () => {
  afterEach(cleanup);

  function Page({ open }: { open: boolean }) {
    const box = React.useRef<HTMLDivElement>(null);
    useBoxFocus(box, open);
    return (
      <>
        <button>Open</button>
        <input aria-label="Elsewhere" />
        {open && (
          <div ref={box} tabIndex={-1} role="dialog" aria-label="Box">
            <button>First</button>
            <button disabled>Not this one</button>
            <button>Last</button>
          </div>
        )}
      </>
    );
  }
  const at = () => document.activeElement;
  const tab = (shiftKey = false) => fireEvent.keyDown(at()!, { key: "Tab", shiftKey });

  it("takes the keyboard, keeps Tab inside, and gives it back", () => {
    const v = render(<Page open={false} />);
    v.getByText("Open").focus();
    v.rerender(<Page open />);
    expect(at()).toBe(v.getByRole("dialog"));
    tab(true); // back from the box itself: round to the end
    expect(at()).toBe(v.getByText("Last"));
    tab();
    expect(at()).toBe(v.getByText("First"));
    // Anywhere else in the box, Tab is the browser's own.
    expect(tab()).toBe(true);
    v.rerender(<Page open={false} />);
    expect(at()).toBe(v.getByText("Open"));
  });

  it("leaves it where they've gone themselves", () => {
    const v = render(<Page open={false} />);
    v.getByText("Open").focus();
    v.rerender(<Page open />);
    v.getByLabelText("Elsewhere").focus();
    v.rerender(<Page open={false} />);
    expect(at()).toBe(v.getByLabelText("Elsewhere"));
  });
});
