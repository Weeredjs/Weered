// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

// The front page: a feed of news, each story a thread to talk in.
let me: any;
vi.mock("../components/WeeredProvider", () => ({ useWeered: () => ({ me }) }));
vi.mock("../components/UserHoverCard", () => ({
  useUserHover: () => ({ openHover: () => {}, scheduleClose: () => {}, card: null }),
}));
vi.mock("../components/overlays/OverlayProvider", () => ({
  useOverlay: () => ({ replaceTop: () => {} }),
}));
vi.mock("../lib/confirm", () => ({ weeredConfirm: async () => true }));

import { keepPlace, leadFirst, readFeed, storyWhen, type Story } from "../lib/newsFeed";

const raw = (n: number, over: object = {}) => ({
  links: [`https://paper.example/${n}`],
  title: `Story ${n}`,
  deck: "What happened.",
  section: "World",
  date: "2026-12-26T18:00:00.000Z",
  sources: [{ name: "Reuters", url: `https://paper.example/${n}` }],
  thread: null,
  ...over,
});
const talk = (over: object = {}) => ({
  postId: "p1",
  comments: 0,
  likes: 0,
  mine: false,
  locked: false,
  last: null,
  ...over,
});
const read = (...s: object[]): Story[] => readFeed({ ok: true, stories: s })!.stories;

describe("the feed as read", () => {
  it("keeps only https links, and leaves out a story without one", () => {
    const got = read(
      raw(1, { links: ["javascript:alert(1)"] }),
      raw(2, {
        image: "http://plain.example/a.jpg",
        via: { name: "W", url: "javascript:alert(1)" },
        picture: { url: "https://ok.example/a.jpg", page: "javascript:alert(1)" },
      }),
      raw(3, { sources: [] }),
    );
    expect(got.map((s) => s.title)).toEqual(["Story 2"]);
    expect(got[0]).toMatchObject({ image: undefined, via: undefined, picture: undefined });
    expect(readFeed({ ok: false })).toBeNull();
  });

  it("opens on a story with a picture when one is near the top", () => {
    const list = read(raw(1), raw(2, { image: "https://x.example/2.jpg" }), raw(3));
    expect(leadFirst(list).map((s) => s.title)).toEqual(["Story 2", "Story 1", "Story 3"]);
    expect(leadFirst(read(raw(1), raw(2)))[0].title).toBe("Story 1");
  });

  it("holds a reader's place while the counts move and new stories wait", () => {
    const shown = read(raw(1), raw(2));
    const next = read(
      raw(3),
      raw(2, {
        links: ["https://other.example/2", "https://paper.example/2"],
        thread: talk({ comments: 4 }),
      }),
    );
    const got = keepPlace(shown, next);
    expect(got.fresh).toBe(1);
    expect(got.stories.map((s) => s.title)).toEqual(["Story 1", "Story 2"]);
    expect(got.stories[1].thread?.comments).toBe(4);
    // The same card, though its first link changed: its thread stays open.
    expect(got.stories[1].id).toBe(shown[1].id);
  });

  it("keeps one the papers dropped, and not one the reader took off", () => {
    const shown = read(raw(1), raw(2), raw(3));
    const next = read(raw(3));
    expect(keepPlace(shown, next).stories.map((s) => s.title)).toHaveLength(3);
    const got = keepPlace(shown, next, ["https://paper.example/2"]);
    expect(got.stories.map((s) => s.title)).toEqual(["Story 1", "Story 3"]);
  });

  it("says a day for a story with no hour", () => {
    const now = new Date(2026, 11, 26, 12).getTime();
    const on = (d: string) => storyWhen({ date: `${d}T00:00:00.000Z`, dayOnly: true }, now);
    expect([on("2026-12-27"), on("2026-12-26"), on("2026-12-25"), on("2026-12-22")]).toEqual([
      "Today",
      "Today",
      "Yesterday",
      "Dec 22",
    ]);
    expect(storyWhen({ date: new Date(now - 3 * 3600_000).toISOString() }, now)).toBe("3 h ago");
  });
});

describe("the page", () => {
  let feeds: Record<string, object[]>;
  let calls: [string, string, any][];
  let comments: any[];
  let mod: boolean;

  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
    me = { id: "u1", name: "Ana", globalRole: "USER" };
    mod = false;
    calls = [];
    comments = [];
    feeds = { top: [raw(1), raw(2)], benefits: [raw(9, { title: "Dental fee guides rise" })] };
    vi.stubGlobal("fetch", async (url: string, opts: any = {}) => {
      const path = String(url).replace(/^https?:\/\/[^/]+/, "");
      const body = opts.body ? JSON.parse(opts.body) : null;
      if (opts.method) calls.push([opts.method, path, body]);
      const answer = (): object => {
        const of = /^\/office\/feed\?of=(\w+)/.exec(path)?.[1];
        if (of) return { ok: true, stories: feeds[of], updatedAt: "2026-12-26T18:05:00.000Z", mod };
        if (path.endsWith("/remove")) {
          feeds.top = [raw(2), raw(3)];
          return { ok: true };
        }
        if (path === "/office/feed/thread") return { ok: true, postId: "p1" };
        if (path.endsWith("/vote")) return { ok: true, score: body.value };
        if (path.endsWith("/comments")) {
          const c = {
            id: `c${comments.length + 1}`,
            postId: "p1",
            parentId: null,
            depth: 0,
            authorId: "u1",
            authorName: "Ana",
            body: body.body,
            score: 0,
            createdAt: new Date().toISOString(),
            author: { name: "Ana" },
            myVote: 0,
            children: [],
          };
          comments.push(c);
          feeds.top = [raw(1, { thread: talk({ comments: comments.length }) }), raw(2)];
          return { ok: true, comment: c };
        }
        return { ok: true, post: { id: "p1" }, comments, isMod: false };
      };
      return { ok: true, json: async () => answer() } as any;
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const open = async () => {
    const { default: NewsFeed } = await import("../components/office/feed/NewsFeed");
    render(<NewsFeed />);
    await screen.findByText("Story 1");
  };
  const press = (el: HTMLElement) => act(async () => void fireEvent.click(el));

  it("starts on the world's news, and remembers the switch to benefits", async () => {
    await open();
    expect(screen.getByRole("tab", { selected: true }).textContent).toBe("Top news");
    expect(screen.getByText("Story 1").closest("a")?.getAttribute("href")).toBe(
      "https://paper.example/1",
    );
    await press(screen.getByRole("tab", { name: "Benefits" }));
    await screen.findByText("Dental fee guides rise");
    expect(screen.queryByText("Story 1")).toBeNull();
    expect(localStorage.getItem("office:feed")).toBe("benefits");
  });

  it("opens a thread under a story, made by its first comment and kept open", async () => {
    await open();
    await press(screen.getAllByRole("button", { name: "Comment" })[0]);
    expect(calls).toEqual([]);
    fireEvent.change(screen.getByPlaceholderText("What do you make of it?"), {
      target: { value: "Worth a read" },
    });
    await press(screen.getAllByRole("button", { name: "Comment" })[1]);
    await waitFor(() => expect(screen.getAllByText("Worth a read").length).toBe(1));
    expect(calls).toEqual([
      ["POST", "/office/feed/thread", { link: "https://paper.example/1" }],
      ["POST", "/forum/posts/p1/comments", { body: "Worth a read" }],
    ]);
    await screen.findByRole("button", { name: "Comment · 1" });
    expect(screen.getAllByText("Worth a read").length).toBe(1);
  });

  it("lets whoever keeps the page take a story off it, there and then", async () => {
    mod = true;
    feeds.top = [raw(1), raw(2), raw(3)];
    await open();
    await press(screen.getAllByRole("button", { name: "Comment" })[0]);
    await press(screen.getByRole("button", { name: "Take this story off the page" }));
    await waitFor(() => expect(screen.queryByText("Story 1")).toBeNull());
    expect(calls.map((c) => c[1])).toEqual(["/office/feed/thread", "/forum/posts/p1/remove"]);
    expect(screen.getByText("Story 2")).toBeTruthy();
    // Nothing is left open, and nothing waits to be caught up with.
    expect(screen.queryByPlaceholderText("What do you make of it?")).toBeNull();
    expect(screen.queryByText(/new stor/)).toBeNull();
  });

  it("offers that to nobody else, whatever they are on the site", async () => {
    me = { id: "u1", name: "Ana", globalRole: "ADMIN" };
    await open();
    await press(screen.getAllByRole("button", { name: "Comment" })[0]);
    expect(screen.getByPlaceholderText("What do you make of it?")).toBeTruthy();
    expect(screen.queryByText("Take this story off the page")).toBeNull();
  });

  it("tells a guest it takes an account, with no box to fill in vain", async () => {
    me = { id: "guest_1", name: "Gus", isGuest: true };
    await open();
    await press(screen.getAllByRole("button", { name: "Comment" })[0]);
    expect(screen.getByText(/here as a guest/)).toBeTruthy();
    expect(screen.queryByPlaceholderText("What do you make of it?")).toBeNull();
  });

  it("likes a story once, and takes the like back", async () => {
    await open();
    await press(screen.getAllByRole("button", { name: "Like" })[0]);
    const liked = await screen.findByRole("button", { name: "Like · 1" });
    expect(liked.getAttribute("aria-pressed")).toBe("true");
    await press(liked);
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Like" }).length).toBe(2));
    expect(calls.map((c) => c[1])).toEqual([
      "/office/feed/thread",
      "/forum/posts/p1/vote",
      "/forum/posts/p1/vote",
    ]);
  });
});
