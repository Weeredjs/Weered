// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import CommentNode, { type CommentT } from "../components/forum/CommentNode";
import EditWords from "../components/forum/EditWords";
import { useForumThread } from "../components/forum/useForumThread";
import { whyNot } from "../lib/forumWhy";

// What you said in the forum, or under a news story, can be changed since
// 2026-12-29; and what the server refuses is said, not swallowed.
const said = (id: string, authorId: string, body: string, more: Partial<CommentT> = {}) => ({
  id,
  postId: "p1",
  parentId: null,
  depth: 0,
  authorId,
  authorName: authorId,
  body,
  score: 1,
  createdAt: new Date(2026, 11, 29, 12).toISOString(),
  author: null,
  myVote: 0,
  children: [],
  ...more,
});

let asked: { method: string; path: string; body: any }[];
let answer: (method: string, path: string, body: any) => object | null;

beforeEach(() => {
  asked = [];
  // As Chrome does now: it answers, and an effect that passed that on to React
  // took the page down when the box closed.
  Element.prototype.scrollIntoView = (() => Promise.resolve()) as any;
  answer = () => null;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, "");
    const method = init.method || "GET";
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    if (method !== "GET") asked.push({ method, path, body });
    const got = answer(method, path, body);
    if (!got) throw new TypeError("Failed to fetch");
    return { ok: true, json: async () => got };
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

function Thread({ me = "ann", locked = false }: { me?: string; locked?: boolean }) {
  const { comments, nodeCtx } = useForumThread("p1");
  const ctx = nodeCtx(me, locked, { openHover: () => {}, hoverClose: () => {} });
  return comments.map((c) => <CommentNode key={c.id} c={c} ctx={ctx} />);
}
const thread = (comments: object[], isMod = false) => ({ ok: true, post: {}, comments, isMod });
const open = async (
  comments: object[],
  props: Parameters<typeof Thread>[0] = {},
  isMod = false,
) => {
  const later = answer;
  answer = (m, p, b) => (m === "GET" ? thread(comments, isMod) : later(m, p, b));
  render(<Thread {...props} />);
  await waitFor(() => expect(document.querySelector("[id^='c-']")).not.toBeNull());
};
const press = (name: string) => act(async () => void fireEvent.click(screen.getByText(name)));
const box = () => document.querySelector("textarea") as HTMLTextAreaElement;
const type = (to: string) => fireEvent.change(box(), { target: { value: to } });

describe("changing a comment", () => {
  it("is there for whoever wrote it, and puts the new words where the old ones were", async () => {
    answer = (_m, _p, b) => ({
      ok: true,
      comment: { body: b.body, editedAt: new Date().toISOString(), removed: false },
    });
    await open([said("1", "ann", "see you tehre"), said("2", "bob", "ok")]);
    expect(screen.getAllByText("edit")).toHaveLength(1);
    expect(screen.queryByText(/edited/)).toBeNull();

    await press("edit");
    expect(box().value).toBe("see you tehre");
    type("see you there");
    await press("Save");
    expect(asked).toEqual([
      { method: "PATCH", path: "/forum/comments/1", body: { body: "see you there" } },
    ]);
    expect(box()).toBeNull();
    expect(document.getElementById("c-1")?.textContent).toMatch(/edited.*see you there/);
    expect(document.getElementById("c-2")?.textContent).not.toMatch(/edited/);
  });

  it("isn't once it's taken down or the thread is closed", async () => {
    await open([said("1", "ann", "gone", { removed: true })]);
    expect(screen.queryByText("edit")).toBeNull();
    cleanup();
    await open([said("1", "ann", "hello")], { locked: true });
    expect(screen.queryByText("edit")).toBeNull();
  });

  it("says why it wasn't kept, with the words still in the box", async () => {
    answer = () => ({ error: "automod_blocked", reason: "blocked word: casino" });
    await open([said("1", "ann", "hello")]);
    await press("edit");
    type("my casino");
    await press("Save");
    expect(screen.getByRole("status").textContent).toBe(
      '"casino" isn\'t allowed here. Try other words.',
    );
    expect(box().value).toBe("my casino");
    // Offline is a refusal too.
    answer = () => null;
    await press("Save");
    expect(screen.getByRole("status").textContent).toMatch(/Try again/);
  });
});

describe("the box you change it in", () => {
  it("asks before dropping what you changed, and not otherwise", async () => {
    const onClose = vi.fn();
    render(<EditWords title="Teh plan" body="Meet at 8" onSave={vi.fn()} onClose={onClose} />);
    await act(async () => void fireEvent.keyDown(box(), { key: "Escape" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "The plan" } });
    await act(async () => void fireEvent.keyDown(box(), { key: "Escape" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    await waitFor(() => screen.getByText("Drop your changes?"));
    await press("Keep editing");
    expect(onClose).toHaveBeenCalledTimes(1);
    await act(async () => void fireEvent.keyDown(box(), { key: "Escape" }));
    await waitFor(() => screen.getByText("Drop them"));
    await press("Drop them");
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("saves a post's title and words together, and nothing when neither changed", async () => {
    const [onSave, onClose] = [vi.fn(async () => null), vi.fn()];
    render(<EditWords title="Teh plan" body="Meet at 8" onSave={onSave} onClose={onClose} />);
    await press("Save");
    expect([onSave.mock.calls.length, onClose.mock.calls.length]).toEqual([0, 1]);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: " The plan " } });
    await act(async () => void fireEvent.keyDown(box(), { key: "Enter", ctrlKey: true }));
    expect(onSave).toHaveBeenCalledWith({ title: "The plan", body: "Meet at 8" });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe("the rest of a thread's buttons", () => {
  it("a reply that's refused says so and keeps the draft", async () => {
    answer = () => ({ error: "Post is locked" });
    await open([said("1", "bob", "hello")]);
    await press("Reply");
    type("hi");
    await act(async () => void fireEvent.click(screen.getAllByText("Reply").at(-1)!));
    expect(screen.getByRole("status").textContent).toMatch(/closed to new comments/);
    expect(box().value).toBe("hi");
  });

  it("a deleted comment leaves the page, but for a gap over its answers", async () => {
    answer = () => ({ ok: true });
    const reply = said("2", "bob", "an answer", { parentId: "1", depth: 1 });
    await open([said("1", "ann", "first", { children: [reply] }), said("3", "ann", "never mind")]);
    for (const words of ["first", "never mind"]) {
      const at = screen.getByText(words).closest("[id^='c-']")!;
      await act(async () => {
        fireEvent.click(
          [...at.querySelectorAll("button")].find((b) => b.textContent === "delete")!,
        );
      });
      await waitFor(() => screen.getByText("Delete this comment?"));
      await press("Delete");
    }
    expect(asked.map((a) => a.path)).toEqual(["/forum/comments/1", "/forum/comments/3"]);
    expect(document.getElementById("c-3")).toBeNull();
    const gap = document.getElementById("c-1")!;
    expect(gap.textContent).toMatch(/^This comment was deleted\..*an answer/);
    expect(gap.firstElementChild!.querySelector("button")).toBeNull();
  });

  it("a comment stays on the page when deleting it didn't go through", async () => {
    answer = () => ({ error: "Forbidden" });
    await open([said("1", "ann", "hello")]);
    await press("delete");
    await waitFor(() => screen.getByText("Delete this comment?"));
    await press("Delete");
    expect(asked.map((a) => a.method)).toEqual(["DELETE"]);
    expect(document.getElementById("c-1")).not.toBeNull();
    await waitFor(() => screen.getByText("That isn't yours to change."));
  });

  it("Cancel on the reason leaves it up", async () => {
    vi.stubGlobal("prompt", () => null);
    await open([said("1", "bob", "hello")], {}, true);
    await press("remove");
    expect(asked).toEqual([]);
    vi.stubGlobal("prompt", () => "");
    answer = (m) => (m === "GET" ? thread([]) : { ok: true });
    await press("remove");
    expect(asked).toEqual([
      { method: "POST", path: "/forum/comments/1/remove", body: { reason: "" } },
    ]);
  });
});

it("says why something didn't go through", () => {
  const rule = (reason: string) => whyNot({ error: "automod_blocked", reason });
  expect(whyNot("lobby_banned")).toMatch(/can't post/);
  expect(whyNot("Post is locked")).toMatch(/closed/);
  expect(whyNot("story_gone")).toMatch(/left the page/);
  expect(whyNot({ error: "Post not found" })).toMatch(/any more/);
  expect(whyNot({ error: "rate_limited", message: "Too many requests." })).toMatch(/minute/);
  expect(rule("disallowed link host: spam.example")).toBe(
    "Links to spam.example aren't allowed here.",
  );
  expect(rule("account age 0.5d < 7d")).toMatch(/too new/);
  expect(rule("lobby karma 2 < 10")).toMatch(/more points/);
  expect(rule("regex match: x+")).toMatch(/word filter/);
  expect(whyNot(null)).toMatch(/Try again/);
});
