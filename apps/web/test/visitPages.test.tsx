// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

// The pages a visitor passes through: the invitation, the door, and goodbye.
const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => {
  const router = { push: nav.push, replace: nav.replace };
  return { useRouter: () => router, useParams: () => ({ token: "a-link" }) };
});
const weered = vi.hoisted(() => ({ value: {} as any }));
vi.mock("../components/WeeredProvider", () => ({ useWeered: () => weered.value }));
const voice = vi.hoisted(() => ({ value: {} as any }));
vi.mock("../components/VoiceContext", () => ({ useVoice: () => voice.value }));
const host = vi.hoisted(() => ({ name: "weered.ca" }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: host.name }) }));

import InvitePage from "../app/invite/[token]/page";
import { generateMetadata } from "../app/invite/[token]/layout";
import OfficeGoodbye from "../app/foyer/bye/page";
import BookedHere from "../components/office/BookedHere";
import PreJoin from "../components/room/PreJoin";
import RoomDenied from "../components/room/RoomDenied";

const MY = "my-0123456789ab";
type Answer = { status?: number; body?: object } | "offline";
let sent: { url: string; body: any }[] = [];
/** What the server says to each address ending so; anything else isn't there. */
function server(routes: Record<string, Answer>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.body) sent.push({ url: String(url), body: JSON.parse(String(init.body)) });
      const a = routes[Object.keys(routes).find((k) => String(url).endsWith(k)) || ""] || {
        status: 404,
      };
      if (a === "offline") throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify(a.body || {}), { status: a.status || 200 });
    }),
  );
}
const signedIn = () => localStorage.setItem("weered_user", JSON.stringify({ id: "u1", name: "A" }));
const guest = (room = "", lobby = "north") => {
  localStorage.setItem("weered_user", JSON.stringify({ id: "g1", name: "Dana", isGuest: true }));
  localStorage.setItem("weered_guest_lobby", lobby);
  if (room) localStorage.setItem("weered_guest_room", room);
};
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const went = vi.fn();
const goTo = (pathname: string) =>
  Object.defineProperty(window, "location", {
    value: { pathname, search: "", href: `http://localhost${pathname}`, assign: went },
    configurable: true,
  });

beforeEach(() => {
  sent = [];
  nav.push.mockClear();
  nav.replace.mockClear();
  went.mockClear();
  localStorage.clear();
  weered.value = { join: vi.fn(), meta: {}, deniedByRoom: {} };
  voice.value = {
    activeRoomId: "",
    connState: "idle",
    connect: vi.fn(async () => {}),
    toggleCamera: vi.fn(async () => {}),
  };
  host.name = "weered.ca";
  goTo("/invite/a-link");
});
afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute("data-pro-host");
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("an invitation", () => {
  const invite = (more: object = {}) => ({
    ok: true,
    invite: {
      token: "a-link",
      type: "LOBBY",
      targetId: "north",
      targetName: "North Benefits",
      creatorName: "Sam",
      maxUses: 5,
      uses: 3,
      expiresAt: null,
      note: null,
      ...more,
    },
  });
  const floor = { body: { ok: true, lobby: { id: "north", name: "North Benefits" } } };
  const onReplyAll = () => document.documentElement.setAttribute("data-pro-host", "1");

  it("says who it's from, wears the place's name, and lands a member in it", async () => {
    signedIn();
    server({
      "/invites/a-link": { body: invite({ note: "Come by" }) },
      "/lobbies/north": floor,
      "/accept": { body: { ok: true, redirect: "/lobby/north" } },
    });
    render(<InvitePage />);
    await screen.findByText("Sam");
    expect(screen.getByText("2 uses left")).toBeTruthy();
    expect(screen.getByText(/Come by/)).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Join North Benefits" }));
    await screen.findByText("You're in!");
  });

  it("is a floor or a team on Reply All, and a community or a crew on Weered", async () => {
    onReplyAll();
    signedIn();
    server({ "/invites/a-link": { body: invite({ type: "CREW", targetId: "c1" }) } });
    render(<InvitePage />);
    await screen.findByText("Team Invite");
    expect(screen.getByRole("button", { name: "Join Team" })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Crew|⚔️/);
  });

  it("asks someone signed out to sign in first, and brings them back to it", async () => {
    server({ "/invites/a-link": { body: invite() }, "/lobbies/north": floor });
    render(<InvitePage />);
    fireEvent.click(await screen.findByRole("button", { name: "Join North Benefits" }));
    expect(nav.push).toHaveBeenCalledWith("/login?next=%2Finvite%2Fa-link&lobby=north");
  });

  it("sends someone whose sign-in has run out the same way, and a place's own door gets them", async () => {
    signedIn();
    server({
      "/invites/a-link": { body: invite() },
      "/lobbies/north": floor,
      "/accept": { status: 401 },
    });
    render(<InvitePage />);
    fireEvent.click(await screen.findByRole("button", { name: "Join North Benefits" }));
    await waitFor(() => expect(nav.push).toHaveBeenCalledTimes(1));
    cleanup();
    nav.push.mockClear();
    server({
      "/invites/a-link": { body: invite() },
      "/lobbies/north": floor,
      "/accept": { status: 403, body: { error: "door_required", redirect: "/lobby/north?i=1" } },
    });
    render(<InvitePage />);
    fireEvent.click(await screen.findByRole("button", { name: "Join North Benefits" }));
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/lobby/north?i=1"));
  });

  it("says so when there's no connection, and they can press again", async () => {
    signedIn();
    server({
      "/invites/a-link": { body: invite() },
      "/lobbies/north": floor,
      "/accept": "offline",
    });
    render(<InvitePage />);
    fireEvent.click(await screen.findByRole("button", { name: "Join North Benefits" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Check your connection/);
    expect(screen.getByRole("button", { name: "Join North Benefits" })).toHaveProperty(
      "disabled",
      false,
    );
  });

  it("never shows a bare code for what went wrong", async () => {
    signedIn();
    for (const [answer, words] of [
      [{ status: 404, body: { error: "not_found" } }, /It was taken back/],
      [{ status: 403, body: { error: "banned", message: "You're banned here." } }, /banned here/],
      [{ status: 500, body: { error: "db_down" } }, /Something went wrong/],
      [{ status: 410, body: { error: "expired" } }, /This link has run out/],
      [{ status: 410, body: { error: "exhausted" } }, /This link is used up/],
    ] as const) {
      server({ "/invites/a-link": { body: invite() }, "/lobbies/north": floor, "/accept": answer });
      render(<InvitePage />);
      fireEvent.click(await screen.findByRole("button", { name: "Join North Benefits" }));
      await screen.findByText(words);
      expect(document.body.textContent).not.toMatch(/not_found|db_down|exhausted\b/);
      cleanup();
    }
  });

  it("says why a link doesn't open, with a way on", async () => {
    server({ "/invites/a-link": { status: 404, body: { error: "not_found" } } });
    render(<InvitePage />);
    await screen.findByText("This link doesn't work");
    expect(screen.getByRole("link", { name: "See the communities" })).toBeTruthy();
    cleanup();
    onReplyAll();
    server({ "/invites/a-link": "offline" });
    render(<InvitePage />);
    await screen.findByText(/Check your connection/);
    expect(screen.getByRole("link", { name: "Go to Reply All" })).toBeTruthy();
  });

  it("to a room in a place for members sends them to join that first", async () => {
    signedIn();
    server({
      "/invites/a-link": { body: invite({ type: "ROOM", targetId: "r1", targetName: "Table" }) },
      "/accept": {
        status: 409,
        body: { error: "join_first", lobbyId: "no rth", lobbyName: "North" },
      },
    });
    render(<InvitePage />);
    fireEvent.click(await screen.findByRole("button", { name: "Join Room" }));
    const way = await screen.findByRole("link", { name: "Go to North" });
    expect(way.getAttribute("href")).toBe("/lobby/no%20rth");
    expect(screen.getByRole("status").textContent).toMatch(/for members of North.*this link again/);
    expect(screen.queryByRole("button")).toBeNull();
  });

  describe("a guest's", () => {
    const pass = (more: object = {}) => ({ body: invite({ type: "GUEST", ...more }) });

    it("needs only a name, and keeps what they booked with their visit", async () => {
      const booked = {
        with: "Sam",
        when: "Monday at 10",
        at: "10",
        start: "2027-01-04T14:00:00Z",
        end: "2027-01-04T14:30:00Z",
        room: null,
      };
      server({
        "/invites/a-link": pass({ booked }),
        "/lobbies/north": floor,
        "/auth/guest-lobby": {
          body: { ok: true, lobbyId: "north", user: { id: "g1", isGuest: true }, booked },
        },
      });
      render(<InvitePage />);
      await screen.findByText(/You're booked with/);
      const box = screen.getByLabelText("Your name");
      fireEvent.keyDown(box, { key: "Enter" }); // no name yet: nothing is sent
      expect(sent).toEqual([]);
      fireEvent.change(box, { target: { value: " Dana " } });
      fireEvent.keyDown(box, { key: "Enter" });
      await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/lobby/north"));
      expect(sent[0].body).toEqual({ inviteToken: "a-link", name: "Dana" });
      expect(JSON.parse(localStorage.getItem("weered_guest_booked")!).with).toBe("Sam");
    });

    it("says what went wrong under the button, and lets them press it again", async () => {
      for (const [answer, words] of [
        ["offline", /Check your connection/],
        [{ status: 400, body: { message: "Pick another name." } }, /Pick another name/],
        [{ status: 500 }, /That didn't work/],
      ] as const) {
        server({
          "/invites/a-link": pass(),
          "/lobbies/north": floor,
          "/auth/guest-lobby": answer as Answer,
        });
        render(<InvitePage />);
        fireEvent.change(await screen.findByLabelText("Your name"), { target: { value: "Dana" } });
        press("Join as a guest");
        expect((await screen.findByRole("alert")).textContent).toMatch(words);
        cleanup();
      }
    });

    it("lets someone with an account sign in instead, or go in as themselves", async () => {
      server({ "/invites/a-link": pass(), "/lobbies/north": floor });
      render(<InvitePage />);
      fireEvent.click(await screen.findByRole("button", { name: /Have an account/ }));
      expect(nav.push).toHaveBeenCalledWith("/login?lobby=north&next=%2Flobby%2Fnorth");
      cleanup();
      signedIn();
      render(<InvitePage />);
      await screen.findByText(/you go in as yourself/);
      fireEvent.click(screen.getByRole("button", { name: /^Join/ }));
      await waitFor(() => expect(nav.push).toHaveBeenLastCalledWith("/lobby/north"));
    });

    it("that has run out takes them straight back in while their visit lasts", async () => {
      server({
        "/invites/a-link": {
          status: 410,
          body: { error: "exhausted", stillIn: true, lobbyId: "north" },
        },
      });
      render(<InvitePage />);
      await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/lobby/north"));
    });

    it("that has run out never sends a client to a floor they can't open", async () => {
      onReplyAll();
      const spent = (more: object = {}) => ({
        "/invites/a-link": {
          status: 410,
          body: { error: "expired", lobbyId: "north", lobbyName: "North Benefits", ...more },
        },
      });
      server(spent({ guest: true, books: true }));
      render(<InvitePage />);
      expect(
        (await screen.findByRole("link", { name: "Book another time" })).getAttribute("href"),
      ).toBe("/lobby/north/book");
      cleanup();
      server(spent({ guest: true }));
      render(<InvitePage />);
      await screen.findByText("Ask North Benefits for a new one.");
      expect(screen.getByRole("link").getAttribute("href")).toBe("/");
      cleanup();
      signedIn(); // a member can have a look
      render(<InvitePage />);
      expect(
        (await screen.findByRole("link", { name: "Open North Benefits" })).getAttribute("href"),
      ).toBe("/lobby/north");
    });

    it("that runs out as they type their name says so", async () => {
      for (const [error, words] of [
        ["expired", "This link has run out"],
        ["exhausted", "This link is used up"],
      ]) {
        server({
          "/invites/a-link": pass(),
          "/lobbies/north": floor,
          "/auth/guest-lobby": { status: 410, body: { error } },
        });
        render(<InvitePage />);
        fireEvent.change(await screen.findByLabelText("Your name"), { target: { value: "Dana" } });
        press("Join as a guest");
        await screen.findByText(words);
        cleanup();
      }
    });
  });

  it("unfolds as the site it's on when it's shared, and is never indexed", async () => {
    const card = () => generateMetadata({ params: Promise.resolve({ token: "a-link" }) });
    server({ "/invites/a-link": { body: invite({ type: "GUEST" }) } });
    const w: any = await card();
    expect(w.openGraph.siteName).toBe("Weered");
    expect(w.openGraph.images[0].url).toBe("https://weered.ca/og/lobby/north");
    expect(w.robots).toEqual({ index: false, follow: false });
    host.name = "replyall.group";
    const r: any = await card();
    expect(JSON.stringify(r)).not.toMatch(/weered/i);
    expect(JSON.stringify(r)).toContain("Come into North Benefits");
    expect(r.robots).toMatchObject({ index: false });
    // An answer that isn't an invitation gets the plain card, on either.
    server({ "/invites/a-link": { status: 404 } });
    expect(JSON.stringify(await card())).toContain("/og/lobby/commons");
    host.name = "weered.ca";
    expect(((await card()) as any).openGraph.images[0].url).toBe("https://weered.ca/og");
  });
});

describe("a room that won't let someone in", () => {
  const denied = (room: string, info: object) => {
    weered.value.deniedByRoom = { [room]: info };
    render(<RoomDenied roomIds={[room, `room:${room}`]} />);
    return screen.getByRole("status").textContent;
  };

  it("names the place whose rule it is, and goes back to where they came from", () => {
    weered.value.meta = { lobbyName: "North Benefits" };
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    window.history.pushState({}, "", "#1");
    expect(denied("room1", { reason: "level_required", minLevel: 4 })).toMatch(
      /Staff only.*North Benefits's staff/,
    );
    press("Go back");
    expect(back).toHaveBeenCalled();
    back.mockRestore();
  });

  it("points someone who isn't a member to the page where they can become one", () => {
    weered.value.meta = { lobbyName: "North Benefits" };
    const info = { reason: "join_first", lobbyId: "north" };
    expect(denied("room1", info)).toMatch(/Members only.*members of North Benefits/);
    expect(screen.getByRole("link").textContent).toBe("See how to join");
    expect(screen.getByRole("link").getAttribute("href")).toBe("/lobby/north");
    cleanup();
    denied("room1", { reason: "place_gated", lobbyId: "u-olive" });
    expect(screen.getByRole("link").getAttribute("href")).toBe("/lobby/u-olive");
    cleanup();
    denied("room1", { reason: "level_required", lobbyId: "north" });
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("says when a room has closed, with nothing to press but the way back", () => {
    expect(denied("room1", { reason: "room_closed" })).toMatch(/This room has closed/);
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Go back"]);
  });

  it("lets a client the host couldn't take just now knock again from there", () => {
    document.documentElement.setAttribute("data-pro-host", "1");
    guest(MY);
    expect(denied(MY, { reason: "declined" })).toMatch(/Not just now/);
    press("Knock again");
    expect(weered.value.join).toHaveBeenCalledWith(MY);
    press("Go back"); // their pass is for this office: back to its own front door
    expect(went).toHaveBeenCalledWith("/foyer");
  });

  it("takes a floor's guest back to that floor, and never to a page they can't open", () => {
    guest("", "north");
    const len = vi.spyOn(window.history, "length", "get").mockReturnValue(1);
    goTo("/room/room1");
    denied("room1", {});
    press("Go back");
    expect(went).toHaveBeenLastCalledWith("/lobby/north");
    localStorage.clear();
    press("Go back"); // a tab of its own, and no visit: Home
    expect(went).toHaveBeenLastCalledWith("/home");
    len.mockRestore();
  });
});

describe("before going in", () => {
  const card = (joinStatus: string, roomId = MY, roomName = "") => (
    <PreJoin roomId={roomId} roomName={roomName} joinStatus={joinStatus} />
  );

  it("starts the call with what they picked, and keeps the pick for next time", async () => {
    render(card("joined", "room1", "Renewal talk"));
    expect(screen.getByRole("heading").textContent).toBe("Renewal talk");
    press(/Microphone on/);
    press("Join now");
    await waitFor(() => expect(voice.value.connect).toHaveBeenCalledWith("room1", { mic: false }));
    expect(voice.value.toggleCamera).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem("weered:prejoin")!)).toEqual({ mic: false, cam: false });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("waits with someone at the door, then starts the call the moment they're let in", async () => {
    const view = render(card("knocking"));
    expect(screen.getByRole("heading").textContent).toBe("The office"); // never its id
    press("Ready");
    expect(voice.value.connect).not.toHaveBeenCalled();
    view.rerender(card("denied")); // "not now" first
    view.rerender(card("knocking")); // knocked again
    view.rerender(card("joined"));
    await waitFor(() => expect(voice.value.connect).toHaveBeenCalledWith(MY, { mic: true }));
    expect(voice.value.connect).toHaveBeenCalledTimes(1);
  });

  it("tells the host still choosing who's at the door", () => {
    weered.value.admin = { knocks: [{ name: "Dana" }] };
    const view = render(card("joined"));
    expect(screen.getByRole("status").textContent).toMatch(/Dana is at the door/);
    weered.value = { ...weered.value, admin: { knocks: [{ name: "Dana" }, {}] } };
    view.rerender(card("joined"));
    expect(screen.getByRole("status").textContent).toMatch(/2 people are at the door/);
  });

  it("joins without a camera that won't open, and says why", async () => {
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: vi.fn(async () => {
          throw Object.assign(new Error("denied"), { name: "NotAllowedError" });
        }),
      },
      configurable: true,
    });
    render(card("joined", "room1", "Renewal talk"));
    press(/Camera off/);
    expect((await screen.findByRole("alert")).textContent).toMatch(/You can join without it/);
    expect(screen.getByRole("button", { name: /Camera off/ })).toBeTruthy();
  });

  it("shows the camera's picture, and lets go of it on leaving", async () => {
    guest(MY);
    const stop = vi.fn();
    Object.defineProperty(navigator, "mediaDevices", {
      value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop }] })) },
      configurable: true,
    });
    render(card("knocking"));
    press(/Camera off/);
    await waitFor(() => expect(document.querySelector("video")).toBeTruthy());
    await act(async () => {});
    press("Leave");
    expect(stop).toHaveBeenCalled();
    expect(went).toHaveBeenCalledWith("/foyer");
  });

  it("isn't asked of someone already in this room's call", () => {
    voice.value = { ...voice.value, activeRoomId: "room1", connState: "connected" };
    render(card("joined", "room1"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("goodbye at the office", () => {
  it("thanks a client by name, and the way back is their own office", () => {
    guest(MY);
    render(<OfficeGoodbye />);
    expect(screen.getByRole("heading").textContent).toBe("Thanks for coming by, Dana");
    expect(screen.getByRole("link", { name: "Go back in" }).getAttribute("href")).toBe(
      `/room/${MY}`,
    );
  });

  it("stands on its own for anyone else", () => {
    render(<OfficeGoodbye />);
    expect(screen.getByRole("heading").textContent).toBe("Thanks for coming by");
    expect(screen.getByRole("link").getAttribute("href")).toBe("/foyer");
  });
});

describe("a booked client on the floor", () => {
  const b = {
    with: "Sam",
    when: "Monday, January 4 at 10:00 a.m.",
    at: "10:00 a.m.",
    start: "2027-01-04T14:00:00Z",
    end: "2027-01-04T14:30:00Z",
    room: MY,
    told: true,
  };

  it("is told who and when, and the page keeps up as their time comes", () => {
    vi.useFakeTimers({ now: Date.parse("2027-01-04T12:59:45Z") });
    render(<BookedHere booking={b} />);
    expect(screen.getByText("You're booked with Sam")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toMatch(/You're early/);
    expect(screen.queryByRole("link")).toBeNull();
    act(() => void vi.advanceTimersByTime(30_000));
    expect(screen.getByRole("status").textContent).toMatch(/They know you're here.*knock/);
    expect(screen.getByRole("link", { name: "Go to their office" }).getAttribute("href")).toBe(
      `/room/${MY}`,
    );
  });
});
