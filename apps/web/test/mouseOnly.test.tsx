// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";

vi.mock("../components/lobby-design/LobbyHomeCanvas", () => ({ BlockBody: () => <p>block</p> }));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
vi.stubGlobal(
  "fetch",
  async () => ({ ok: true, json: async () => ({ ok: true, rooms: [] }) }) as any,
);
import BuilderCanvas from "../components/builder/BuilderCanvas";
import { newBlock } from "../lib/lobbyLayout";

// Things a mouse could press and a keyboard couldn't (SonarCloud S1082,
// 2026-12-25): each is a button now, on Enter and on Space.
describe("the lobby builder on a phone", () => {
  afterEach(cleanup);
  it("a block is picked from the keyboard, and its words keep their weight", async () => {
    const b = { ...newBlock("welcome"), x: 0, y: 0, w: 12, h: 4 } as any;
    const pick = vi.fn();
    const v = render(
      <BuilderCanvas
        {...({ lobbyId: "l", accent: "#7c3aed" } as any)}
        layout={{ blocks: [b] } as any}
        selectedId={null}
        onSelect={pick}
        onPlace={() => {}}
        phone
      />,
    );
    await act(async () => {});
    const card = v.getByRole("button", { name: / block$/ });
    fireEvent.keyDown(card, { key: "Enter" });
    fireEvent.click(card);
    expect(pick.mock.calls).toEqual([[b.id], [b.id]]);
    expect(card.style.fontWeight).toBe("inherit");
  });
});
