// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

// The bell: where each alert takes you. An invitation opened a page with no way
// to say yes to it, on both sites.
const went = vi.hoisted(() => [] as string[]);
vi.mock("../lib/goTo", () => ({ useGoTo: () => (to: string) => void went.push(to) }));
import { NotificationsView } from "../components/NotificationCenter";

const opened: any[] = [];
const onDock = (e: Event) => opened.push((e as CustomEvent).detail);
const alert = (id: string, type: string, more: object = {}) => ({
  id,
  type,
  title: id,
  body: "",
  read: false,
  createdAt: new Date().toISOString(),
  ...more,
});
async function bell(...list: object[]) {
  const asked: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: any) => {
      asked.push(`${init?.method || "GET"} ${String(url).replace(/^https?:\/\/[^/]+/, "")}`);
      return { ok: true, status: 200, json: async () => ({ notifications: list, count: 0 }) };
    }),
  );
  await act(async () => void render(<NotificationsView onBack={() => {}} />));
  return asked;
}
const press = (name: string) => act(async () => void fireEvent.click(screen.getByText(name)));

beforeEach(() => {
  localStorage.setItem("weered_user", JSON.stringify({ id: "me" }));
  went.length = opened.length = 0;
  window.addEventListener("weered:dock:open", onDock);
});
afterEach(() => {
  cleanup();
  window.removeEventListener("weered:dock:open", onDock);
  document.documentElement.removeAttribute("data-pro-host");
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("what an alert opens", () => {
  it("an invitation opens its own page, where it can be accepted", async () => {
    await bell(alert("asked", "CREW_INVITE", { actionUrl: "/invite/abc" }));
    await press("asked");
    expect(went).toEqual(["/invite/abc"]);
  });

  it("anything else about a crew opens the crew", async () => {
    await bell(
      alert("page", "CREW_INVITE", { actionUrl: "/crew/c1" }),
      alert("older", "CREW_INVITE", { meta: { crewId: "c2" } }),
      alert("bare", "CREW_INVITE"),
    );
    await press("page");
    await press("older");
    await press("bare");
    expect(went).toEqual(["/crew/c1", "/crew/c2"]);
    expect(opened).toEqual([{ tab: "crew" }]);
  });

  it("on Reply All a crew is the firm's Team, in its own tab", async () => {
    document.documentElement.setAttribute("data-pro-host", "");
    await bell(alert("team", "CREW_INVITE", { actionUrl: "/crew/c1" }));
    await press("team");
    expect(went).toEqual([]);
    expect(opened).toEqual([{ tab: "crew" }]);
  });

  it("a message opens the conversation, a friend the list, the rest their own page", async () => {
    const asked = await bell(
      alert("wrote", "DM_RECEIVED", { actorId: "u2", actorName: "Ana" }),
      alert("nameless", "DM_RECEIVED"),
      alert("friend", "FRIEND_REQUEST", { read: true }),
      alert("named", "MENTION", { actionUrl: "/forum/p1" }),
      alert("plain", "SYSTEM", { actionUrl: "/home" }),
    );
    for (const name of ["wrote", "nameless", "friend", "named", "plain"]) await press(name);
    expect(opened).toEqual([
      { mode: "dm", peer: { id: "u2", name: "Ana" } },
      { tab: "dms" },
      { tab: "friends" },
    ]);
    expect(went).toEqual(["/forum/p1"]);
    // Pressing one marks it read; one already read isn't sent again.
    expect(asked.filter((a) => !a.startsWith("GET"))).toHaveLength(4);
  });
});
