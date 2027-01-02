// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

// The gaming news on Weered's Home.
let me: any = { id: "u1", name: "Ana", globalRole: "USER" };
vi.mock("../components/WeeredProvider", () => ({ useWeered: () => ({ me }) }));
vi.mock("../components/UserHoverCard", () => ({
  useUserHover: () => ({ openHover: () => {}, scheduleClose: () => {}, card: null }),
}));
vi.mock("../components/overlays/OverlayProvider", () => ({
  useOverlay: () => ({ replaceTop: () => {} }),
}));
vi.mock("../lib/confirm", () => ({ weeredConfirm: async () => true }));

const story = (n: number, over: object = {}) => ({
  links: [`https://news.example/${n}`],
  title: `Story ${n}`,
  deck: "What happened.",
  section: "Warframe",
  date: "2026-12-28T10:00:00.000Z",
  sources: [{ name: "Steam", url: `https://news.example/${n}` }],
  image: `https://clan.akamai.steamstatic.com/images/${n}.jpg`,
  thread: null,
  ...over,
});
const trailer = {
  section: "Trailer",
  video: "hWp2zpKZycY",
  image: "https://i.ytimg.com/vi/hWp2zpKZycY/hq720.jpg",
  sources: [{ name: "IGN", url: "https://www.youtube.com/watch?v=hWp2zpKZycY" }],
  lobby: { id: "poe2", name: "Path of Exile 2", accent: "#c9a24a" },
};
let stories: object[] = [];
let said: object[] = [];
let calls: string[] = [];
let mod = false;

/** Each test has its own copy of what the page has read. */
const show = async (props = {}) => {
  vi.resetModules();
  const { default: GameNews } = await import("../components/news/GameNews");
  render(<GameNews {...props} />);
};

beforeEach(() => {
  me = { id: "u1", name: "Ana", globalRole: "USER" };
  calls = [];
  said = [];
  mod = false;
  stories = [story(1, trailer), ...Array.from({ length: 30 }, (_, i) => story(i + 2))];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method || "GET"} ${String(url).replace(/^https?:\/\/[^/]+/, "")}`);
      if (String(url).includes("/remove"))
        stories = stories.filter((s: any) => s.title !== "Story 2");
      const body = String(url).includes("/me/home")
        ? { ok: true, member: false, live: [], announcements: said }
        : String(url).includes("/home/news/thread")
          ? { ok: true, postId: "p1" }
          : String(url).includes("/vote")
            ? { ok: true, score: 1 }
            : { ok: true, stories, updatedAt: "2026-12-28T10:00:00.000Z", mod };
      return { ok: true, status: 200, json: async () => body, text: async () => "" };
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const tiles = () => document.querySelectorAll(".home-news-tile:not(.is-waiting *, .is-spill)");

describe("the gaming news on Home", () => {
  it("puts the first story in the middle and three either side, more on a click", async () => {
    await show();
    await waitFor(() => expect(tiles()).toHaveLength(7));
    expect(document.querySelector(".is-lead .home-news-title")?.textContent).toBe("Story 1");
    expect(document.querySelectorAll(".home-news-side")).toHaveLength(2);
    expect(calls).toContain("GET /home/news");
    expect(document.querySelector(".is-spill")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(tiles()).toHaveLength(19);
    // The third of each side, which a short window hides beside the big one
    // (styles/52-home-short.css), comes first under it there.
    const under = [...document.querySelectorAll(".home-news-under .home-news-title")];
    expect(under.slice(0, 3).map((t) => t.textContent)).toEqual(["Story 4", "Story 7", "Story 8"]);
    expect(document.querySelectorAll(".home-news-under > .is-spill")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "More stories" }));
    expect(tiles()).toHaveLength(31);
    fireEvent.click(screen.getByRole("button", { name: "Less" }));
    expect(tiles()).toHaveLength(7);
  });

  it("plays a video over the page, with its community and what people say", async () => {
    await show();
    const lead = await waitFor(() => screen.getByRole("button", { name: /Story 1$/ }));
    lead.focus();
    fireEvent.click(lead);
    const sheet = within(screen.getByRole("dialog", { name: "Story 1" }));
    expect(document.querySelector("iframe")?.getAttribute("src")).toContain(
      "youtube-nocookie.com/embed/hWp2zpKZycY",
    );
    expect(sheet.getByRole("link", { name: "Watch on YouTube" }).getAttribute("href")).toBe(
      "https://www.youtube.com/watch?v=hWp2zpKZycY",
    );
    expect(
      sheet.getByRole("link", { name: /Path of Exile 2 community/ }).getAttribute("href"),
    ).toBe("/lobby/poe2");
    await act(async () => {
      fireEvent.click(sheet.getByRole("button", { name: "Like" }));
    });
    await waitFor(() => sheet.getByRole("button", { name: "Like · 1" }));
    expect(calls).toContain("POST /home/news/thread");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement?.textContent).toContain("Story 1");
  });

  it("asks a visitor to sign in before they say something", async () => {
    me = null;
    await show();
    fireEvent.click(await waitFor(() => screen.getByRole("button", { name: /Story 2$/ })));
    const sheet = within(screen.getByRole("dialog"));
    // And back here after.
    expect(sheet.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe(
      "/login?next=%2F",
    );
    expect(sheet.queryByRole("textbox")).toBeNull();
    expect(sheet.getByRole("link", { name: "Read it on Steam" })).toBeTruthy();
  });

  it("closes a story its moderator takes off the page, and puts the next in its place", async () => {
    mod = true;
    await show();
    fireEvent.click(await waitFor(() => screen.getByRole("button", { name: /Story 2$/ })));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Take this story off the page" }));
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(calls).toContain("POST /forum/posts/p1/remove");
    expect(screen.queryByRole("button", { name: /Story 2$/ })).toBeNull();
    expect(tiles()).toHaveLength(7);
  });

  it("falls back to a video's square picture, then to its colour", async () => {
    await show();
    await waitFor(() => expect(tiles()).toHaveLength(7));
    const img = () => document.querySelector<HTMLImageElement>(".is-lead img");
    expect(decodeURIComponent(img()!.src)).toContain("/_next/image?url=https://i.ytimg.com");
    fireEvent.error(img()!);
    expect(decodeURIComponent(img()!.src)).toContain("hqdefault.jpg");
    fireEvent.error(img()!);
    expect(img()).toBeNull();
  });

  it("says what's been announced, unless Home has its own panel for that", async () => {
    const post = (id: string, title: string) => ({
      id,
      title,
      lobbyId: "",
      lobbyName: "Weered",
      logoUrl: null,
      authorName: "Robin",
      createdAt: "2026-12-28T09:00:00.000Z",
    });
    said = [post("a1", "The new Home"), post("a2", "Games night")];
    await show();
    const line = await waitFor(() => screen.getByRole("link", { name: "Weered The new Home" }));
    expect(line.getAttribute("href")).toBe("/forum/a1");
    fireEvent.click(screen.getByRole("button", { name: "1 more" }));
    expect(screen.getByRole("link", { name: "Weered Games night" })).toBeTruthy();
    cleanup();
    await show({ announce: false });
    await waitFor(() => expect(tiles()).toHaveLength(7));
    expect(document.querySelector(".home-news-said")).toBeNull();
  });

  it("isn't there with nothing to read", async () => {
    stories = [];
    await show();
    await waitFor(() => expect(document.querySelector(".home-news")).toBeNull());
  });
});
