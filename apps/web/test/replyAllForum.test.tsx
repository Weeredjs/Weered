// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { KEEP_BOOT_MARKS_JS, restoreBootMarks } from "../lib/bootMarks";
import { forumPath, reportsPath, threadPath } from "../lib/forumPath";

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("../components/WeeredProvider", () => ({
  useWeered: () => ({ me: { id: "ann", name: "Ann" } }),
}));
vi.mock("../components/overlays/OverlayProvider", () => ({
  useOverlay: () => ({ replaceTop: () => {}, openSheet: () => {} }),
}));
vi.mock("../components/UserHoverCard", () => ({
  useUserHover: () => ({ openHover: () => {}, scheduleClose: () => {}, card: null }),
}));
vi.mock("../lib/confirm", () => ({ weeredConfirm: async () => true }));

const router = { push: vi.fn(), replace: vi.fn() };
const onReplyAll = () => document.documentElement.setAttribute("data-pro-host", "1");
const html = document.documentElement;
const strip = () => {
  for (const { name } of [...html.attributes]) html.removeAttribute(name);
};

afterEach(() => {
  cleanup();
  strip();
  delete (window as any).__weeredBootMarks;
  vi.unstubAllGlobals();
  router.push.mockReset();
  router.replace.mockReset();
});

describe("what the boot scripts wrote on <html>", () => {
  const boot = () => {
    onReplyAll();
    html.setAttribute("data-weered-theme", "press");
    html.setAttribute("style", "background: rgb(10, 29, 53);");
    new Function(KEEP_BOOT_MARKS_JS)();
  };

  it("is put back after a redraw took it off, beside what the page wrote since", () => {
    boot();
    strip(); // as React does when its first draw isn't the server's
    html.setAttribute("lang", "en");
    expect(restoreBootMarks()).toBe(true);
    expect(html.getAttribute("data-pro-host")).toBe("1");
    expect(html.getAttribute("data-weered-theme")).toBe("press");
    expect(html.style.background).toBe("rgb(10, 29, 53)");
    expect(html.getAttribute("lang")).toBe("en");
  });

  it("is left alone when nothing took it off, or nothing was kept", () => {
    boot();
    html.setAttribute("data-weered-theme", "ember"); // a theme picked since
    html.removeAttribute("data-pro-host");
    expect(restoreBootMarks()).toBe(false);
    expect(html.getAttribute("data-weered-theme")).toBe("ember");
    expect(html.hasAttribute("data-pro-host")).toBe(false);
    strip();
    delete (window as any).__weeredBootMarks;
    expect(restoreBootMarks()).toBe(false);
  });

  it("is copied by the last script in <head>, after every other has had its say", () => {
    const layout = readFileSync(join(__dirname, "..", "app", "layout.tsx"), "utf8");
    const head = layout.slice(layout.indexOf("<head>"), layout.indexOf("</head>"));
    const last = head.lastIndexOf("<script");
    expect(head.indexOf("${KEEP_BOOT_MARKS_JS}`", last)).toBeGreaterThan(last);
    // The one that says whose site this is runs first, in the same script.
    expect(head.indexOf("'data-pro-host','1'")).toBeLessThan(head.indexOf("${KEEP_BOOT_MARKS_JS}"));
  });
});

describe("where a thread and the forum open", () => {
  it("is their own page on Weered", () => {
    expect(threadPath("p1", "fortnite")).toBe("/forum/p1");
    expect(threadPath("p1")).toBe("/forum/p1");
    expect(forumPath("fortnite")).toBe("/forum");
  });
  it("is the floor on Reply All, or the Commons", () => {
    onReplyAll();
    expect(threadPath("p1", "acme")).toBe("/lobby/acme?view=feed&post=p1");
    expect(forumPath("acme")).toBe("/lobby/acme?view=feed");
    expect(forumPath()).toBe("/lobby/commons?view=feed");
    // On no floor, the page itself is the only place it can be read.
    expect(threadPath("p1", null)).toBe("/forum/p1");
  });
  it("carries the lobby to its reports, which only site staff may read without one", () => {
    expect(reportsPath("acme")).toBe("/forum/mod-queue?lobbyId=acme");
    expect(reportsPath(null)).toBe("/forum/mod-queue");
  });
});

describe("a forum's list", () => {
  let server: { title: string; gone: boolean; up: boolean };
  const post = () => ({
    id: "p1",
    title: server.title,
    body: "Noon at the park.",
    category: "DISCUSSION",
    authorId: "ann",
    authorName: "Ann",
    pinned: false,
    locked: false,
    score: 1,
    commentCount: 0,
    createdAt: new Date(2026, 11, 29, 12).toISOString(),
    lobbyId: "commons",
    author: null,
    myVote: 0,
    tags: [],
  });
  beforeEach(() => {
    server = { title: "Teh plan", gone: false, up: true };
    Element.prototype.scrollIntoView = (() => {}) as any;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      if (!server.up) throw new TypeError("Failed to fetch");
      const path = String(url).replace(/^https?:\/\/[^/]+/, "");
      const answer = (j: object) => ({ ok: true, status: 200, json: async () => j });
      if (init.method === "DELETE") {
        server.gone = true;
        return answer({ ok: true });
      }
      if (path.startsWith("/forum/sections")) return answer({ ok: true, sections: [] });
      if (path.startsWith("/forum/posts?"))
        return answer({ ok: true, posts: server.gone ? [] : [post()] });
      if (path.startsWith("/forum/posts/p1"))
        return answer({ ok: true, post: post(), comments: [], isMod: false });
      return answer({ ok: true });
    });
  });
  const list = async () => {
    const { default: ForumPage } = await import("../components/forum/ForumPage");
    render(<ForumPage lobbyId="commons" lobbyName="The Commons" inPlace />);
  };
  const press = (what: HTMLElement) => act(async () => void fireEvent.click(what));
  const back = () => screen.getByText(/The Commons/, { selector: "button" });

  it("shows a title changed in the thread as soon as you go back", async () => {
    await list();
    await press(await screen.findByText("Teh plan"));
    await waitFor(() => expect(back()).toBeTruthy());
    server.title = "The plan";
    await press(back());
    expect(await screen.findByText("The plan")).toBeTruthy();
    expect(screen.queryByText("Teh plan")).toBeNull();
  });

  it("drops a post deleted in its thread, and stays on the list", async () => {
    await list();
    await press(await screen.findByText("Teh plan"));
    await press(await screen.findByText("Delete"));
    await waitFor(() => expect(screen.queryByText("Teh plan")).toBeNull());
    expect(router.push).not.toHaveBeenCalled();
  });

  it("says it couldn't load, not that it's empty, and tries again", async () => {
    server.up = false;
    await list();
    expect(await screen.findByText(/Couldn't load the forum/)).toBeTruthy();
    server.up = true;
    await press(screen.getByText("Try again"));
    expect(await screen.findByText("Teh plan")).toBeTruthy();
  });
});
