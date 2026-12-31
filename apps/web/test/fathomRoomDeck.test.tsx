// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import FathomRoomLayer from "../components/office/FathomRoomLayer";

// A client deck open in an office room: what the broker sees when someone walks
// in after it was opened, and what that person sees (api lib/fathomRooms.ts).
const calls: { path: string; body: any }[] = [];
let linked = true;
const frame = (over: object) => ({
  type: "fathom:case",
  roomId: "r1",
  open: true,
  caseId: "c1",
  client: "Harbour Foods",
  audience: "client",
  by: "Jamie",
  paused: false,
  wait: false,
  asking: [],
  ...over,
});
const tell = (over: object) =>
  act(async () => {
    window.dispatchEvent(new CustomEvent("weered:fathom:case", { detail: frame(over) }));
  });

describe("a client deck in a room", () => {
  beforeEach(() => {
    calls.length = 0;
    linked = true;
    document.documentElement.setAttribute("data-pro-host", "");
    window.matchMedia = (() => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    })) as any;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      const path = new URL(url).pathname;
      if (init?.method === "POST") calls.push({ path, body: JSON.parse(String(init.body)) });
      const json =
        path === "/fathom/me"
          ? { linked, canHostClients: true }
          : path === "/fathom/room/view"
            ? { ok: true, url: "about:blank" }
            : path === "/fathom/room"
              ? { type: "fathom:case", roomId: "r1", open: false }
              : { ok: true };
      return { status: 200, ok: true, json: async () => json } as Response;
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    document.documentElement.removeAttribute("data-pro-host");
  });
  const open = async () => {
    await act(async () => void render(<FathomRoomLayer roomId="r1" />));
    await act(async () => {}); // what's on this floor, then who I am
  };

  it("asks the broker about someone who walked in, and sends the answer", async () => {
    await open();
    await tell({ asking: [{ id: "u9", name: "Sam Lee" }] });
    expect(screen.getByRole("status").textContent).toContain("Sam Lee walked in");
    fireEvent.click(screen.getByText("Show them the deck"));
    await waitFor(() =>
      expect(calls).toContainEqual({
        path: "/fathom/room/show",
        body: { roomId: "r1", userId: "u9", yes: true },
      }),
    );
    await tell({});
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("tells whoever walked in they'll be shown it, then opens it for them", async () => {
    linked = false;
    await open();
    await tell({ wait: true, client: "", caseId: "" });
    expect(screen.getByText("Jamie has been asked to show it to you.")).toBeTruthy();
    expect(document.body.textContent).not.toContain("Harbour Foods");
    expect(calls.some((c) => c.path === "/fathom/room/view")).toBe(false);
    await tell({});
    await waitFor(() => expect(screen.getByTitle("Fathom: Harbour Foods")).toBeTruthy());
  });

  it("the case picker closes on Escape and on the page behind it, not on itself", async () => {
    await open();
    const pick = async () => {
      await act(async () => void fireEvent.click(screen.getAllByText(/^Bring a case/)[0]));
      return screen.getByRole("dialog", { name: "Open a Fathom case" });
    };
    const box = await pick();
    fireEvent.click(box);
    expect(screen.queryByRole("dialog")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click((await pick()).parentElement!);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
