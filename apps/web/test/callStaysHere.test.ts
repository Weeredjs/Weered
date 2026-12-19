import { describe, expect, it } from "vitest";
import { callPlace, callRoomId } from "../lib/callStaysHere";

// The office's room sits on its firm's floor; two Poker rooms; a room on no
// community; a room not heard from yet (absent).
const LOBBIES: Record<string, string | null> = {
  "my-26ed1eb3d731": "scotiablue",
  "sb-board": "scotiablue",
  "poker-table": "poker",
  "poker-new": "poker",
  article_b9v2wk: null,
};
const lobbyOf = (r: string) => (r in LOBBIES ? LOBBIES[r] : undefined);

describe("where a call stands when you walk away", () => {
  it("stays as it is on its own room page", () => {
    expect(callPlace("/room/my-26ed1eb3d731", "my-26ed1eb3d731", lobbyOf)).toBe("here");
    expect(callPlace("/room/room%3Apoker-table", "poker-table", lobbyOf)).toBe("here");
  });

  it("keeps the voice in the same community, floor or office", () => {
    expect(callPlace("/lobby/scotiablue", "my-26ed1eb3d731", lobbyOf)).toBe("nearby");
    expect(callPlace("/lobby/ScotiaBlue/admin", "my-26ed1eb3d731", lobbyOf)).toBe("nearby");
    expect(callPlace("/room/sb-board", "my-26ed1eb3d731", lobbyOf)).toBe("nearby");
    expect(callPlace("/room/poker-new", "poker-table", lobbyOf)).toBe("nearby");
  });

  it("hangs up anywhere else (James's walk: office, Home, Poker, a new room)", () => {
    expect(callPlace("/lobby/commons", "my-26ed1eb3d731", lobbyOf)).toBe("away");
    expect(callPlace("/lobby/poker", "my-26ed1eb3d731", lobbyOf)).toBe("away");
    expect(callPlace("/room/poker-new", "my-26ed1eb3d731", lobbyOf)).toBe("away");
    expect(callPlace("/home", "poker-table", lobbyOf)).toBe("away");
    expect(callPlace("/forum", "poker-table", lobbyOf)).toBe("away");
    expect(callPlace("/lobby/create", "poker-table", lobbyOf)).toBe("away");
  });

  it("a room on no community has no 'nearby'", () => {
    expect(callPlace("/room/article_b9v2wk", "article_b9v2wk", lobbyOf)).toBe("here");
    expect(callPlace("/lobby", "article_b9v2wk", lobbyOf)).toBe("away");
    expect(callPlace("/room/poker-new", "article_b9v2wk", lobbyOf)).toBe("away");
    expect(callPlace("/room/article_b9v2wk", "poker-table", lobbyOf)).toBe("away");
  });

  it("a call whose room hasn't said where it belongs hangs up when you leave it", () => {
    expect(callPlace("/lobby/poker", "unheard", lobbyOf)).toBe("away");
    expect(callPlace("/room/poker-new", "unheard", lobbyOf)).toBe("away");
  });

  it("a community's admin call stays on its admin page, and in that community", () => {
    // Its room says no community (api: "@admin-…" rooms have none).
    const of = (r: string) => (r === "@admin-poker" ? null : lobbyOf(r));
    expect(callPlace("/lobby/poker/admin", "@admin-poker", of)).toBe("here");
    expect(callPlace("/lobby/Poker/admin/", "@admin-poker", of)).toBe("here");
    expect(callPlace("/lobby/poker", "@admin-poker", of)).toBe("nearby");
    expect(callPlace("/room/poker-new", "@admin-poker", of)).toBe("nearby");
    expect(callPlace("/lobby/commons/admin", "@admin-poker", of)).toBe("away");
    expect(callPlace("/home", "@admin-poker", of)).toBe("away");
  });

  it("waits on a room that hasn't said where it belongs yet", () => {
    expect(callPlace("/room/just-made", "poker-table", lobbyOf)).toBe("unsure");
  });

  it("reads room ids the way both sides write them", () => {
    expect(callRoomId("room:abc")).toBe("abc");
    expect(callRoomId("destiny2%2Fadmin")).toBe("destiny2/admin");
    expect(callRoomId("%E0%A4%A")).toBe("%E0%A4%A");
    expect(callRoomId(null)).toBe("");
  });
});
