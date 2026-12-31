// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { ChatMembers } from "../components/chat/ChatMembers";
import CoworkModulesPanel from "../components/CoworkModulesPanel";
import { headCount, isPerson } from "../lib/people";

// A number of people never has the house AI in it (2026-12-30): a floor with one
// person on it read "2 here now", and the co-work floor was never empty.
const AI = { id: "operator", name: "The Operator", role: "SYSTEM" };
const fathom = { ...AI, name: "Fathom" };
const ada = { id: "u1", name: "Ada" };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("how many are here", () => {
  it("is people only, whichever name the AI goes by", () => {
    expect(headCount([ada, AI])).toBe(1);
    expect(headCount([fathom])).toBe(0);
    expect(headCount(null)).toBe(0);
    expect([ada, AI, null, {}].map(isPerson)).toEqual([true, false, false, false]);
  });

  it("is the room's own number when a big one sent only some of its names", () => {
    expect(headCount([ada, AI], { sampled: true, count: 900 })).toBe(900);
    expect(headCount([ada, AI], { sampled: false, count: 900 })).toBe(1);
  });
});

describe("the chat's list of who's in the room", () => {
  const list = (people: any[], room?: any) =>
    render(
      <ChatMembers
        ctx={{ me: ada }}
        liveRoomUsers={people}
        room={room}
        openHover={() => {}}
        hoverClose={() => {}}
      />,
    );

  it("names the AI and counts the people", () => {
    list([ada, AI]);
    expect(screen.getByText("In the room · 1")).toBeTruthy();
    expect(screen.getByText("The Operator")).toBeTruthy();
  });

  it("says nobody's there when only the AI is", () => {
    list([AI]);
    expect(screen.getByText("No one's in here yet.")).toBeTruthy();
  });
});

describe("the co-work floor", () => {
  const floorOf = (users: any[]) => {
    vi.stubGlobal("fetch", async (url: string) => ({
      ok: true,
      json: async () => (String(url).endsWith("/presence") ? { ok: true, users } : { rooms: [] }),
    }));
    render(<CoworkModulesPanel lobbyId="cowork" />);
  };

  it("can be empty", async () => {
    floorOf([AI]);
    await waitFor(() => expect(screen.getByText(/Nobody on the floor right now/)).toBeTruthy());
    expect(screen.getByText("Clocked in · 0")).toBeTruthy();
  });

  it("counts who's on it", async () => {
    floorOf([ada, AI]);
    await waitFor(() => expect(screen.getByText("Clocked in · 1")).toBeTruthy());
    expect(screen.queryByText("The Operator")).toBeNull();
  });
});
