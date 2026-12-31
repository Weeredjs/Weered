// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { officeUpdates, OFFICE_NEWS, stillNews } from "../lib/officeNews";
import { topicStyle } from "../lib/newsFeed";

// The Commons' announcements sit in its title band, not over the rooms.
let pro = true;
vi.mock("../components/office/useOffice", () => ({
  useProHost: () => pro,
  useFloors: (on: boolean) =>
    on
      ? [
          { id: "commons", kind: "commons" },
          { id: "ravelstone", kind: "broker" },
        ]
      : null,
}));

const post = { id: "p1", title: "Closed on New Year's Day", createdAt: "2026-12-27T15:00:00.000Z" };
const show = async (id: string) => {
  const { default: CommonsNotices } = await import("../components/office/CommonsNotices");
  return render(<CommonsNotices lobbyId={id} />);
};

beforeEach(() => {
  pro = true;
  vi.useFakeTimers({ now: new Date("2026-12-27T18:00:00.000Z"), toFake: ["Date"] });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ posts: [post] }) })),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("what's new on the Commons", () => {
  it("says the newest two, and opens on all of them", async () => {
    await show("commons");
    const notice = await waitFor(() => screen.getByRole("link", { name: /Closed on New Year/ }));
    expect(notice.getAttribute("href")).toBe("/forum/p1");
    expect(document.querySelectorAll(".ofc-hello-line")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: `All ${OFFICE_NEWS.length + 1} updates` }));
    const sheet = screen.getByRole("dialog", { name: "What's new" });
    expect(sheet.querySelectorAll("li")).toHaveLength(OFFICE_NEWS.length + 1);
    expect(sheet.textContent).toContain(OFFICE_NEWS.at(-1)!.line);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("leaves old news in the list", async () => {
    vi.setSystemTime(new Date("2027-03-01T12:00:00.000Z"));
    await show("commons");
    expect(document.querySelectorAll(".ofc-hello-line")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "What's new" })).toBeTruthy();
  });

  it("draws nothing and asks for nothing on a firm's floor or on Weered", async () => {
    const { container } = await show("ravelstone");
    expect(container.innerHTML).toBe("");
    cleanup();
    pro = false;
    expect((await show("commons")).container.innerHTML).toBe("");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("puts the forum's notices and what's new in one list, newest first", () => {
    const all = officeUpdates([{ ...post, createdAt: "2099-01-01T12:00:00.000Z" }]);
    expect(all[0]).toMatchObject({ title: post.title, href: "/forum/p1" });
    const at = all.map((u) => Date.parse(u.when));
    expect([...at].sort((a, b) => b - a)).toEqual(at);
    expect(stillNews("2026-12-26", Date.parse("2027-01-02T12:00:00Z"))).toBe(true);
    expect(stillNews("2026-12-05")).toBe(false);
    expect(stillNews("no date")).toBe(false);
  });
});

it("gives each kind of story its own colour, and an unknown one none", () => {
  expect(topicStyle("Politics")).not.toEqual(topicStyle("Conflict"));
  expect(topicStyle("Something else")).toBeUndefined();
});
