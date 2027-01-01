import { afterEach, describe, expect, it, vi } from "vitest";
import { roomGone } from "../lib/roomGone";

// A room that closes under you says so, and sends you somewhere that's yours.
const on = (site: "ra" | "weered", kept: Record<string, string> = {}) => {
  vi.stubGlobal("document", { documentElement: { hasAttribute: () => site === "ra" } });
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept[k] ?? null });
};
const guest = { weered_user: JSON.stringify({ isGuest: true }) };
afterEach(() => vi.unstubAllGlobals());

describe("roomGone", () => {
  it("names what closed, in each site's words", () => {
    on("weered");
    expect(roomGone("room:closed", "r1", "/room/r1")).toEqual({
      say: "This room has closed.",
      to: "/home",
    });
    expect(roomGone("room:closed", "dnd", "/lobby/dnd")?.say).toBe("This lobby has closed.");
    on("ra");
    expect(roomGone("room:closed", "ravelstone", "/lobby/ravelstone")?.say).toBe(
      "This floor has closed.",
    );
  });

  it("goes back to the floor or community the room was on", () => {
    for (const site of ["weered", "ra"] as const) {
      on(site);
      expect(roomGone("room:closed", "r1", "/room/r1", "north side")?.to).toBe(
        "/lobby/north%20side",
      );
      expect(roomGone("room:closed", "north", "/lobby/north", "north")?.to).toBe("/home");
    }
  });

  it("a deleted room matters only on its own page", () => {
    on("weered");
    expect(roomGone("room:deleted", "a b", "/room/a%20b")?.say).toBe("This room was deleted.");
    expect(roomGone("room:deleted", "a b", "/home")).toBeNull();
  });

  it("staff putting someone out is said once, and how long it lasts", () => {
    on("ra");
    expect(roomGone("staff:kicked", "r1", "/room/r1")?.say).toMatch(
      /^Reply All's staff took you out .* ten minutes\.$/,
    );
    expect(roomGone("staff:kicked", "", "/room/r1")).toBeNull();
  });

  it("a guest goes to the floor they're visiting, or is thanked for coming", () => {
    on("ra", { ...guest, weered_guest_lobby: "ravelstone" });
    expect(roomGone("room:closed", "r1", "/room/r1")?.to).toBe("/lobby/ravelstone");
    // The floor itself closed: not back to it.
    expect(roomGone("room:closed", "ravelstone", "/lobby/ravelstone")?.to).toBe("/home");
    on("ra", { ...guest, weered_guest_room: "my-0123456789ab" });
    expect(roomGone("room:closed", "my-0123456789ab", "/room/my-0123456789ab")?.to).toBe(
      "/foyer/bye",
    );
  });
});
