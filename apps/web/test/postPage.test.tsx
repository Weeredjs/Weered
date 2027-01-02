// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

// A post's own page: what each of its readers sees of one that was taken down,
// what someone who can only read is told, and where a comment's link leads.
let who: object | null;
const router = { push: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("../components/WeeredProvider", () => ({ useWeered: () => ({ me: who }) }));
vi.mock("../components/overlays/OverlayProvider", () => ({
  useOverlay: () => ({ replaceTop: () => {}, openSheet: () => {} }),
}));
vi.mock("../components/UserHoverCard", () => ({
  useUserHover: () => ({ openHover: () => {}, scheduleClose: () => {}, card: null }),
}));
vi.mock("../lib/confirm", () => ({ weeredConfirm: async () => true }));

import PostDetail from "../components/forum/PostDetail";
import ForumPage from "../components/forum/ForumPage";
import { generateMetadata } from "../app/forum/[postId]/page";
import { whyNot } from "../lib/forumWhy";

const ann = { id: "ann", name: "Ann" };
const mod = { id: "mia", name: "Mia" };
const day = new Date(2026, 11, 29, 12).toISOString();
const post = (over: object = {}) => ({
  id: "p1",
  title: "The plan",
  body: "Noon at the park.",
  category: "DISCUSSION",
  authorId: "ann",
  authorName: "Ann",
  pinned: false,
  locked: false,
  score: 1,
  commentCount: 1,
  createdAt: day,
  lobbyId: null,
  author: null,
  myVote: 0,
  ...over,
});
const said = (over: object = {}) => ({
  id: "c1",
  postId: "p1",
  parentId: null,
  depth: 0,
  authorId: "bob",
  authorName: "Bob",
  body: "I'll be there",
  score: 1,
  createdAt: day,
  author: null,
  myVote: 0,
  children: [],
  ...over,
});

let answers: Record<string, object>;
let asked: [string, string][];
let scrolled: string[];
beforeEach(() => {
  asked = [];
  scrolled = [];
  answers = { "/forum/posts/p1": { ok: true, post: post(), comments: [said()], isMod: false } };
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this.id);
  } as any;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, "");
    asked.push([init.method || "GET", path]);
    const got = answers[path];
    return { ok: !!got, status: got ? 200 : 404, json: async () => got || { error: "not_found" } };
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  router.push.mockReset();
  window.history.replaceState(null, "", "/");
  document.documentElement.removeAttribute("data-pro-host");
});

const open = async (as: object | null, over: object = {}, isMod = false, comments = [said()]) => {
  who = as;
  answers["/forum/posts/p1"] = { ok: true, post: post(over), comments, isMod };
  const v = render(<PostDetail postId="p1" />);
  await screen.findByText("The plan");
  return v;
};
const buttons = () => screen.getAllByRole("button").map((b) => b.textContent);

describe("a post that was taken down", () => {
  const down = { removedAt: day, removedById: null, removeReason: "Off topic" };

  it("tells its author so, and why", async () => {
    await open(ann, down);
    expect(screen.getByRole("status").textContent).toBe(
      "A moderator took this down. Only you and the moderators can see it. Reason: Off topic",
    );
    expect(buttons()).not.toContain("Edit");
    expect(buttons()).not.toContain("Delete");
  });

  it("isn't told of a rule that works unsaid", async () => {
    await open(ann, { ...down, removeReason: "Auto-mod: Spam words" });
    expect(screen.queryByRole("status")).toBeNull();
    cleanup();
    await open(mod, { ...down, removedById: "sys", removeReason: "Auto-mod: Spam words" }, true);
    expect(screen.getByRole("status").textContent).toBe("Taken down. Reason: Auto-mod: Spam words");
  });

  it("can be put back by a moderator, unless its author deleted it", async () => {
    await open(mod, { ...down, removedById: "mia" }, true);
    expect(buttons()).toContain("Restore");
    expect(buttons()).not.toContain("Remove");
    cleanup();
    await open(mod, { removedAt: day, removedById: "ann" }, true);
    expect(screen.getByRole("status").textContent).toMatch(/Its author deleted this/);
    expect(buttons()).not.toContain("Restore");
    expect(buttons()).not.toContain("Remove");
  });
});

describe("what's on a post that stands", () => {
  it("Delete is its author's, Remove a moderator's", async () => {
    await open(mod, {}, true);
    expect(buttons()).toContain("Remove");
    expect(buttons()).not.toContain("Delete");
    cleanup();
    await open(ann);
    expect(buttons()).toContain("Delete");
    expect(buttons()).not.toContain("Remove");
  });

  it("says it's gone when it is", async () => {
    who = ann;
    answers = {};
    render(<PostDetail postId="p1" />);
    expect(await screen.findByText("This post isn't here any more.")).toBeTruthy();
  });
});

describe("someone who can only read", () => {
  it("signs in and comes back, when they're signed out", async () => {
    window.history.replaceState(null, "", "/lobby/acme?view=feed&post=p1");
    await open(null);
    expect(screen.queryByPlaceholderText(/Write a comment/)).toBeNull();
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe(
      "/login?next=%2Flobby%2Facme%3Fview%3Dfeed%26post%3Dp1",
    );
    expect(screen.queryByText("Reply")).toBeNull();
  });

  it("is told it takes an account, when they're a guest", async () => {
    await open({ ...ann, isGuest: true });
    expect(screen.queryByPlaceholderText(/Write a comment/)).toBeNull();
    expect(screen.getByText(/here as a guest/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    expect(buttons()).not.toContain("Delete");
  });

  it("a closed thread says only that it's closed", async () => {
    await open(null, { locked: true });
    expect(screen.getByText(/This post is locked/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
  });
});

describe("a comment's link", () => {
  const copies = (writeText: (s: string) => Promise<void>) =>
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  const press = (name: string) => act(async () => void fireEvent.click(screen.getByText(name)));
  const origin = window.location.origin;

  it("is this page's when it names the thread, else the thread's own", async () => {
    const copied: string[] = [];
    copies(async (s) => void copied.push(s));
    window.history.replaceState(null, "", "/lobby/acme?view=feed&post=p1#c-old");
    await open(ann, { lobbyId: "acme" });
    await press("link");
    expect(await screen.findByText("link copied")).toBeTruthy();
    cleanup();
    // Beside a room, the address is the room's.
    window.history.replaceState(null, "", "/room/Abc123");
    await open(ann, { lobbyId: "acme" });
    await press("link");
    expect(copied).toEqual([
      `${origin}/lobby/acme?view=feed&post=p1#c-c1`,
      `${origin}/forum/p1#c-c1`,
    ]);
  });

  it("is shown to copy by hand when the browser won't", async () => {
    copies(() => Promise.reject(new Error("denied")));
    const prompt = vi.fn();
    vi.stubGlobal("prompt", prompt);
    await open(ann);
    await press("link");
    await waitFor(() => expect(prompt).toHaveBeenCalledTimes(1));
    expect(prompt.mock.calls[0][1]).toMatch(/#c-c1$/);
    expect(screen.queryByText("link copied")).toBeNull();
  });

  it("brings the page to the comment once, not after every vote", async () => {
    window.history.replaceState(null, "", "/forum/p1#c-c1");
    answers["/forum/comments/c1/vote"] = { ok: true, score: 2 };
    await open(ann);
    await waitFor(() => expect(scrolled).toEqual(["c-c1"]));
    await act(async () => void fireEvent.click(screen.getByLabelText("Upvote")));
    await waitFor(() => expect(asked).toContainEqual(["POST", "/forum/comments/c1/vote"]));
    expect(document.getElementById("c-c1")?.textContent).toMatch(/2/);
    expect(scrolled).toEqual(["c-c1"]);
  });
});

describe("a comment's own buttons", () => {
  it("delete is for whoever wrote it, and goes once it's down", async () => {
    await open(mod, {}, true);
    expect(buttons()).toContain("remove");
    expect(buttons()).not.toContain("delete");
    cleanup();
    await open({ id: "bob", name: "Bob" });
    expect(buttons()).toContain("delete");
    cleanup();
    await open({ id: "bob", name: "Bob" }, {}, false, [said({ removed: true })]);
    expect(buttons()).not.toContain("delete");
  });
});

describe("a forum's sections", () => {
  const shown = async (canManage: boolean) => {
    who = ann;
    answers["/forum/sections?lobbyId=acme"] = {
      ok: true,
      canManage,
      sections: [{ id: "s1", lobbyId: "acme", slug: "news", name: "News", order: 0, postCount: 0 }],
    };
    answers["/forum/posts?sort=hot&limit=25&lobbyId=acme"] = { ok: true, posts: [] };
    render(<ForumPage lobbyId="acme" lobbyName="Acme" />);
    await screen.findAllByText(/News/);
    return screen.queryAllByText(/Manage/).length;
  };
  it("are changed by whoever the server says may", async () => {
    expect(await shown(false)).toBe(0);
    cleanup();
    expect(await shown(true)).toBeGreaterThan(0);
  });
});

describe("on a board for a community's members", () => {
  const no = { ok: false, error: "join_first" };

  it("someone else is told whose it is, and where to join", async () => {
    who = ann;
    answers["/forum/posts/p1"] = { ...no, lobby: { id: "acme", name: "Acme" } };
    render(<PostDetail postId="p1" />);
    await screen.findByText("This post is for members of Acme.");
    const way = screen.getByRole("link", { name: "See how to join" });
    expect(way.getAttribute("href")).toBe("/lobby/acme");
    fireEvent.click(screen.getByText("Back to Forum"));
    expect(router.push).toHaveBeenCalled();
  });

  it("the list says so too, and not that nobody has posted", async () => {
    who = ann;
    answers["/forum/posts?sort=hot&limit=25&lobbyId=acme"] = no;
    render(<ForumPage lobbyId="acme" lobbyName="Acme" />);
    await screen.findByText("Members only.");
    expect(screen.queryByText("The board's empty.")).toBeNull();
  });

  it("and so does anything they try there", () => {
    expect(whyNot(no)).toMatch(/for members. Join first/);
    expect(whyNot({ error: "place_gated" })).toMatch(/Whoever lives here/);
  });
});

describe("the post's page as a search engine reads it", () => {
  const meta = () => generateMetadata({ params: Promise.resolve({ postId: "p1" }) });

  it("is left out once the post is gone, and not when the API is only away", async () => {
    expect((await meta()).robots).toBeUndefined();
    expect((await meta()).title).toBe("The plan");
    answers = {};
    expect((await meta()).robots).toEqual({ index: false, follow: false });
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 403 })); // for members
    expect((await meta()).robots).toEqual({ index: false, follow: false });
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed");
    });
    expect((await meta()).robots).toBeUndefined();
  });

  it("is left out with a community kept out of search engines", async () => {
    answers["/forum/posts/p1"] = { ok: true, post: post({ noindex: true }), comments: [] };
    expect((await meta()).robots).toEqual({ index: false, follow: false });
  });
});
