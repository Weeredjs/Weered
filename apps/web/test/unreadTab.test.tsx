// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import UnreadIndicator from "../components/UnreadIndicator";
import { bellTick, unreadTick } from "../lib/useUnreadIndicator";
import { renameAuthor } from "../lib/chatAuthor";

// The number on the tab: what you may have missed, each thing once
// (James 2026-12-23: 48 in the morning, for one message and a few people).
let worker: EventTarget;
let looking = false;
const look = () => {
  looking = true;
  window.dispatchEvent(new Event("focus"));
  looking = false;
};
const pushed = (tag: string) =>
  worker.dispatchEvent(
    new MessageEvent("message", { data: { type: "weered:push-suppressed", data: { tag } } }),
  );

describe("the number on the tab", () => {
  beforeEach(() => {
    worker = new EventTarget();
    Object.defineProperty(navigator, "serviceWorker", { value: worker, configurable: true });
    vi.spyOn(document, "hasFocus").mockImplementation(() => looking);
    document.title = "Town Square | Weered";
    render(<UnreadIndicator />);
  });
  afterEach(() => {
    look();
    cleanup();
    vi.restoreAllMocks();
  });

  it("counts a direct message once: itself, its bell item and its alert", () => {
    unreadTick("said:m1");
    unreadTick(bellTick({ id: "n1", type: "DM_RECEIVED", meta: { msgId: "m1" } }));
    pushed("dm:kom");
    pushed("notif:DM_RECEIVED:n1");
    expect(document.title).toBe("(1) Town Square | Weered");
  });

  it("counts someone who keeps reconnecting once, until you look", () => {
    for (let i = 0; i < 11; i++) unreadTick("in:kom");
    unreadTick("in:wave");
    expect(document.title).toBe("(2) Town Square | Weered");
    look();
    expect(document.title).toBe("Town Square | Weered");
    unreadTick("in:kom");
    expect(document.title).toBe("(1) Town Square | Weered");
  });

  it("counts every message, other bell items, and alerts nothing else brings", () => {
    unreadTick("said:a");
    unreadTick("said:b");
    unreadTick(bellTick({ id: "n1", type: "FRIEND_REQUEST" }));
    unreadTick(bellTick({ id: "n2", type: "FRIEND_REQUEST", meta: {} }));
    pushed("group:g1");
    expect(document.title).toBe("(5) Town Square | Weered");
  });

  it("goes before the title the page has now, not the first one's", () => {
    document.title = "Chess | Weered";
    unreadTick("said:a");
    expect(document.title).toBe("(1) Chess | Weered");
    look();
    expect(document.title).toBe("Chess | Weered");
  });

  it("counts nothing while you are looking", () => {
    looking = true;
    unreadTick("said:a");
    looking = false;
    expect(document.title).toBe("Town Square | Weered");
  });
});

describe("a deleted account's messages on an open page", () => {
  const u = { id: "u1", name: "wave", role: "member", avatar: "/a.png", avatarColor: "#fff" };
  const before = {
    lobby: [
      { id: "1", user: u, body: "Wsp" },
      { id: "2", user: { id: "u2", name: "kom" }, replyTo: { userId: "u1", userName: "wave" } },
      { id: "3", user: { id: "u2", name: "kom" } },
    ],
    other: [{ id: "4", user: u }],
  } as Record<string, any[]>;

  it("lose the name and the picture, and so do replies to them", () => {
    const after = renameAuthor(before, { roomId: "lobby", userId: "u1", name: "deleted_1" });
    expect(after.lobby[0]).toEqual({
      id: "1",
      user: { id: "u1", name: "deleted_1", role: "member" },
      body: "Wsp",
    });
    expect(after.lobby[1].replyTo.userName).toBe("deleted_1");
    expect(after.lobby[1].user.name).toBe("kom");
    expect(after.lobby[2]).toBe(before.lobby[2]);
    expect(after.other).toBe(before.other);
  });

  it("changes nothing for a room it doesn't hold, or a message half there", () => {
    expect(renameAuthor(before, { roomId: "x", userId: "u1", name: "n" })).toBe(before);
    expect(renameAuthor(before, { roomId: "lobby", userId: "u1" })).toBe(before);
  });
});
