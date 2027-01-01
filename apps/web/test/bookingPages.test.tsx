// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

// Booking a time, and the host's side of it: the office's own pages
// (app/foyer/BookingPanel.tsx), a floor's (components/office/FloorBook.tsx), and
// a floor's events with who's coming.
const nav = vi.hoisted(() => ({ query: "" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(nav.query) }));
vi.mock("../components/build/EventDescribe", () => ({ default: () => null }));

import { BookFollowUp, BookingsDesk } from "../app/foyer/BookingPanel";
import FloorBook from "../components/office/FloorBook";
import LobbyEvents from "../components/LobbyEvents";
import HomeDrip from "../components/HomeDrip";
import { PALETTES } from "../lib/uiPrefs";

type Answer = { status?: number; body?: object } | "offline";
let sent: { how: string; url: string; body: any }[] = [];
/** What the server says to each address: its end, and the method when that matters. */
function server(routes: Record<string, Answer | Answer[]>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = String(url).split("?")[0];
      const how = init?.method || "GET";
      if (how !== "GET")
        sent.push({ how, url: path, body: init?.body && JSON.parse(String(init.body)) });
      const at = Object.keys(routes).find((k) => {
        const [only, end] = k.includes(" ") ? k.split(" ") : ["", k];
        return (!only || only === how) && path.endsWith(end);
      });
      const r = at ? routes[at] : { status: 404 };
      const a = Array.isArray(r) ? (r.length > 1 ? r.shift()! : r[0]) : r;
      if (a === "offline") throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify(a.body || {}), { status: a.status || 200 });
    }),
  );
}
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const fill = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
/** Two open times tomorrow, as the server sends them. */
const SLOTS = ["2027-03-02T14:00:00.000Z", "2027-03-02T15:00:00.000Z"];

beforeEach(() => {
  sent = [];
  nav.query = "";
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute("data-pro-host");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the office's bookings, for its host", () => {
  const asked = {
    id: "b1",
    start: SLOTS[0],
    end: "2027-03-02T14:30:00.000Z",
    name: "Pat Lee",
    email: "pat@example.com",
    note: "Renewal",
    by: "visitor",
    pending: true,
    decide: "https://office.example/decide",
  };
  const settled = { ...asked, id: "b2", name: "Sam Roe", pending: false, decide: undefined };
  const desk = (list: object[], more: Record<string, Answer | Answer[]> = {}) => {
    server({
      "/office/bookings": {
        body: { ok: true, bookings: list, settings: { hours: {}, blocks: [] }, feed: "" },
      },
      ...more,
    });
    render(<BookingsDesk getToken={() => "t"} onClose={() => {}} onBook={() => {}} />);
  };

  it("confirms a request with one press, and says what came of it", async () => {
    desk([asked], {
      "/decide/b1": { body: { ok: true, message: "Confirmed. They have the invite." } },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Confirm" }));
    await screen.findByText("Confirmed. They have the invite.");
    expect(sent).toMatchObject([{ how: "POST", body: { do: "confirm" } }]);
  });

  it("says no only after asking, and the way back leaves it alone", async () => {
    desk([asked], { "/decide/b1": { body: { ok: true } } });
    fireEvent.click(await screen.findByRole("button", { name: "Can't make it" }));
    await screen.findByText("They'll get a note.");
    press("Back");
    press("Can't make it");
    press("Can't make it");
    await screen.findByText("Done.");
    expect(sent.map((s) => s.body)).toEqual([{ do: "decline" }]);
  });

  it("cancels a settled one after asking", async () => {
    desk([settled], { "DELETE /office/booking/b2": { body: { ok: true } } });
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    press("Keep");
    press("Cancel");
    press("Cancel it");
    await screen.findByText("Cancelled.");
    expect(sent.map((s) => s.how)).toEqual(["DELETE"]);
  });

  it("says so when it didn't go through", async () => {
    desk([asked], {
      "/decide/b1": ["offline", { status: 409, body: { message: "That time has passed." } }],
    });
    fireEvent.click(await screen.findByRole("button", { name: "Confirm" }));
    await screen.findByText("That didn't go through. Try again.");
    press("Confirm");
    await screen.findByText("That time has passed.");
  });

  it("is empty when there's nothing, or the list can't be had", async () => {
    desk([]);
    await screen.findByText(/Nothing booked yet/);
    cleanup();
    desk([], { "/office/bookings": "offline" });
    await screen.findByText(/Nothing booked yet/);
  });
});

describe("booking a time at the office", () => {
  const open = (answers: Answer[]) => {
    server({
      "/office/booking/slots": { body: { slots: SLOTS, slotMin: 30 } },
      "/office/booking": answers,
    });
    render(<BookFollowUp host={false} getToken={() => null} onClose={() => {}} page />);
  };
  const book = async () => {
    fireEvent.click(await screen.findByRole("button", { name: /^10:00/ }));
    fill("Your name", "Pat Lee");
    fill("Your email", "pat@example.com");
    press("Book it");
  };

  it("books the time picked, and says when and where the invite went", async () => {
    open([{ body: { ok: true } }]);
    await book();
    await screen.findByText("You're booked");
    expect(document.body.textContent).toContain("pat@example.com");
    expect(sent[0].body).toMatchObject({ start: SLOTS[0], name: "Pat Lee", website: "" });
  });

  it("says a time is only asked for until the host confirms it", async () => {
    open([{ body: { ok: true, pending: true } }]);
    await book();
    await screen.findByText("Requested");
  });

  it("says in words why it couldn't, and a time just taken can't be pressed again", async () => {
    open([
      "offline",
      { status: 429 },
      { status: 400, body: { error: "email_invalid" } },
      { status: 409, body: { error: "slot_taken" } },
    ]);
    await book();
    await screen.findByText(/Couldn't reach the office/);
    press("Book it");
    await screen.findByText(/Too many tries/);
    press("Book it");
    await screen.findByText(/email address doesn't look right/);
    press("Book it");
    await screen.findByText(/just taken/);
    expect(screen.getByRole("button", { name: "Book it" })).toHaveProperty("disabled", true);
  });
});

describe("a floor's booking page", () => {
  const cal = (more: object = {}) => ({
    body: {
      ok: true,
      floor: { id: "north", name: "North Benefits", logoUrl: null, accent: null },
      open: true,
      hostName: "Sam",
      slotMin: 30,
      tz: "America/Halifax",
      zone: "Atlantic",
      slots: SLOTS,
      host: false,
      ...more,
    },
  });
  const page = () => render(<FloorBook lobbyId="north" />);
  const member = () =>
    localStorage.setItem("weered_user", JSON.stringify({ id: "u1", name: "Member" }));
  const book = async () => {
    fireEvent.click(await screen.findByRole("button", { name: /^10:00/ }));
    fill("Your name", "Pat Lee");
    fill("Your email", "pat@example.com");
    press(/^Book/);
  };

  it("tells a client the button in their email lets them in, and never sends them to a sign-in", async () => {
    server({ "/floors/north/calendar": cal(), "/calendar/book": { body: { ok: true } } });
    page();
    await book();
    await screen.findByText("You're booked");
    expect(document.body.textContent).toMatch(/press the button in that email/);
    expect(screen.queryByRole("link", { name: /Go to North/ })).toBeNull();
  });

  it("sends a member to the floor", async () => {
    member();
    server({ "/floors/north/calendar": cal(), "/calendar/book": { body: { ok: true } } });
    page();
    await book();
    expect(
      (await screen.findByRole("link", { name: "Go to North Benefits" })).getAttribute("href"),
    ).toBe("/lobby/north");
  });

  it("says when it isn't taking bookings, with a way on for each", async () => {
    server({ "/floors/north/calendar": cal({ open: false }) });
    page();
    await screen.findByText(/Ask them for a time, or for a link/);
    expect(screen.queryByRole("link")).toBeNull();
    cleanup();
    member();
    page();
    await screen.findByText(/ask at the front desk/);
    expect(screen.getByRole("link", { name: "Go to North Benefits" })).toBeTruthy();
  });

  it("lets its host book the next person without loading the page again", async () => {
    server({
      "/floors/north/calendar": cal({
        host: true,
        settings: { hours: {}, slotMin: 30, leadHours: 2, horizonDays: 21 },
      }),
      "/calendar/book": { body: { ok: true } },
    });
    page();
    fireEvent.click(await screen.findByRole("button", { name: /^10:00/ }));
    fill("Their name", "Pat Lee");
    fill("Their email", "pat@example.com");
    press(/^Book 10/);
    fireEvent.click(await screen.findByRole("button", { name: "Book another" }));
    expect(screen.getByLabelText("Their name")).toHaveProperty("value", "");
  });

  it("says there's no calendar only when there isn't one; otherwise they can try again", async () => {
    server({ "/floors/north/calendar": { status: 404 } });
    page();
    await screen.findByText("There's no calendar here.");
    cleanup();
    server({ "/floors/north/calendar": ["offline", { status: 502 }, cal()] });
    page();
    expect((await screen.findByRole("alert")).textContent).toMatch(/couldn't open the calendar/);
    press("Try again");
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    press("Try again");
    await screen.findByRole("heading", { name: "Book time with Sam" });
  });

  it("keeps the page when a later look at the calendar fails", async () => {
    server({
      "/floors/north/calendar": [cal(), "offline"],
      "/calendar/book": { status: 409, body: { error: "slot_taken" } },
    });
    page();
    await book();
    await screen.findByText(/Someone just took that time/);
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
    expect(screen.getByRole("heading", { name: "Book time with Sam" })).toBeTruthy();
  });

  it("cancels from the link in the email, and says so when it can't", async () => {
    nav.query = "cancel=a-key";
    server({
      "/floors/north/calendar": cal(),
      "/calendar/cancel": ["offline", { body: { ok: true } }],
    });
    page();
    fireEvent.click(await screen.findByRole("button", { name: "Yes, cancel it" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/you're still booked/);
    press("Yes, cancel it");
    await screen.findByText("Cancelled");
    expect(sent.at(-1)!.body).toEqual({ key: "a-key" });
  });

  it("says when a booking is already gone, or its time has passed", async () => {
    nav.query = "cancel=a-key";
    for (const [answer, words] of [
      [{ status: 404 }, /isn't here any more/],
      [{ status: 409, body: { error: "past" } }, /already passed/],
    ] as const) {
      server({ "/floors/north/calendar": cal(), "/calendar/cancel": answer });
      page();
      fireEvent.click(await screen.findByRole("button", { name: "Yes, cancel it" }));
      await screen.findByText(words);
      cleanup();
    }
  });
});

describe("a floor's events", () => {
  const ev = {
    id: "e1",
    title: "Renewal season",
    description: "",
    category: "",
    startsAt: SLOTS[0],
    endsAt: null,
    status: "PUBLISHED",
    promotionStatus: "NONE",
  };
  const list = { body: { ok: true, events: [ev] } };
  const rsvps = (mine: string[] = []) => ({
    body: { ok: true, counts: { e1: mine.length }, mine, invited: {}, mail: true },
  });
  const floor = (routes: Record<string, Answer | Answer[]>, canPost = false) => {
    document.documentElement.setAttribute("data-pro-host", "1");
    server({ ...routes, "GET /lobbies/north/events": list });
    render(<LobbyEvents lobbyId="north" canPost={canPost} />);
  };

  it("puts a member on the list with one press, and takes them off with another", async () => {
    floor({
      "/events/rsvps": [rsvps(), rsvps(["e1"]), rsvps()],
      "POST /events/e1/rsvp": { body: { ok: true } },
      "DELETE /events/e1/rsvp": { body: { ok: true } },
    });
    fireEvent.click(await screen.findByRole("button", { name: "I'm going" }));
    await screen.findByText(/You're on the list. The invite is in your email/);
    fireEvent.click(await screen.findByRole("button", { name: /Going/ }));
    await screen.findByRole("button", { name: "I'm going" });
    expect(sent.map((s) => s.how)).toEqual(["POST", "DELETE"]);
  });

  it("asks someone without an address for one, and says what's wrong with it", async () => {
    floor({
      "/events/rsvps": rsvps(),
      "POST /events/e1/rsvp": [
        { status: 400, body: { error: "email_invalid" } },
        { status: 400, body: { error: "email_invalid" } },
        { status: 400, body: { error: "name_required" } },
        { status: 429 },
        { body: { ok: true } },
      ],
    });
    fireEvent.click(await screen.findByRole("button", { name: "I'm going" }));
    fireEvent.change(await screen.findByPlaceholderText("Your name"), { target: { value: "Pat" } });
    fireEvent.change(screen.getByPlaceholderText(/^Email/), { target: { value: "pat@" } });
    press("Send me the invite");
    await screen.findByText("That email doesn't look right.");
    press("Send me the invite");
    await screen.findByText("Add your name.");
    press("Send me the invite");
    await screen.findByText(/Too many tries/);
    press("Send me the invite");
    await screen.findByText(/You're on the list/);
    expect(sent.at(-1)!.body).toEqual({ name: "Pat", email: "pat@" });
  });

  it("says so when there's no connection, and never leaves a button stuck", async () => {
    floor({
      "/events/rsvps": [rsvps(["e1"]), rsvps(["e1"])],
      "DELETE /events/e1/rsvp": "offline",
    });
    fireEvent.click(await screen.findByRole("button", { name: /Going/ }));
    await screen.findByText(/they still expect you/);
    expect(screen.getByRole("button", { name: /Going/ })).toHaveProperty("disabled", false);
  });

  it("invites the floor once its host says yes, and says how many", async () => {
    const ask = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
    floor(
      {
        "/events/rsvps": rsvps(),
        "/events/e1/invite": [
          { body: { ok: true, invited: 2 } },
          { body: { ok: true, invited: 0 } },
          { status: 409, body: { error: "already_invited" } },
          "offline",
        ],
      },
      true,
    );
    const go = await screen.findByRole("button", { name: "Invite the floor" });
    fireEvent.click(go);
    expect(sent).toEqual([]);
    fireEvent.click(go);
    await screen.findByText("Invited 2 members.");
    fireEvent.click(go);
    await screen.findByText(/Nobody else on the floor/);
    fireEvent.click(go);
    await screen.findByText("The floor was already invited.");
    fireEvent.click(go);
    await screen.findByText("Couldn't send the invites.");
    expect(ask).toHaveBeenCalledTimes(5);
  });

  it("takes someone off the list from their email's link, and clears it from the address", async () => {
    for (const [answer, words, cleared] of [
      [{ body: { ok: true } }, /You're off the list/, true],
      [{ status: 404 }, /You're off the list/, true], // pressed twice
      ["offline", /they still expect you/, false],
    ] as const) {
      window.history.replaceState(null, "", "/lobby/north?unrsvp=a-key");
      floor({ "/events/rsvps": rsvps(), "/events/rsvp/cancel": answer });
      await screen.findByText(words);
      expect(window.location.search === "").toBe(cleared);
      cleanup();
    }
    window.history.replaceState(null, "", "/");
  });

  it("posts one, and says so when it can't", async () => {
    floor(
      {
        "/events/rsvps": rsvps(),
        "POST /lobbies/north/events": [
          { status: 403, body: { error: "forbidden" } },
          "offline",
          { body: { ok: true } },
        ],
      },
      true,
    );
    fireEvent.click(await screen.findByRole("button", { name: "+ Post an event" }));
    fireEvent.change(screen.getByPlaceholderText(/^Event title: Plan review/), {
      target: { value: "Plan review" },
    });
    press("Tomorrow");
    press("Post event");
    await screen.findByText("Floor admins only.");
    press("Post event");
    await screen.findByText("Couldn't post the event.");
    press("Post event");
    await screen.findByRole("button", { name: "+ Post an event" });
    expect(sent.at(-1)!.body).toMatchObject({ title: "Plan review", status: "PUBLISHED" });
  });

  it("isn't 'nothing on' when the list couldn't be had", async () => {
    server({ "/lobbies/north/events": "offline" });
    render(<LobbyEvents lobbyId="north" />);
    await screen.findByText("Couldn't load the events.");
    cleanup();
    server({ "/lobbies/north/events": { body: { ok: true, events: [] } } });
    render(<LobbyEvents lobbyId="north" />);
    await screen.findByText("Nothing on the calendar.");
  });
});

describe("the drip card's picture", () => {
  it("is drawn in real colourways, two to a cut, and says nothing aloud", () => {
    const { container } = render(<HomeDrip />);
    const cuts = [...container.querySelectorAll<HTMLElement>(".home-drip-cut")];
    expect(cuts).toHaveLength(3);
    const real = Object.values(PALETTES).map((p) => p.a);
    for (const cut of cuts) {
      const skins = [...cut.querySelectorAll<HTMLElement>(".home-drip-skin")];
      expect(skins).toHaveLength(2);
      for (const s of skins) expect(real).toContain(s.style.getPropertyValue("--d-a"));
    }
    expect(container.querySelector(".home-drip")!.getAttribute("aria-hidden")).toBe("true");
    expect(within(container).queryByRole("img")).toBeNull();
  });
});
