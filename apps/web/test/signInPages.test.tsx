// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

// The pages an account is made, opened and got back with, on both sites.
const nav = vi.hoisted(() => ({ query: "", replace: vi.fn() }));
vi.mock("next/navigation", () => {
  const router = { replace: nav.replace, push: vi.fn() };
  let was = "";
  let params = new URLSearchParams();
  return {
    useRouter: () => router,
    useSearchParams: () => {
      if (was !== nav.query) params = new URLSearchParams((was = nav.query));
      return params;
    },
  };
});

import LoginPage from "../app/login/page";
import ForgotPage from "../app/forgot-password/page";
import ResetPage from "../app/reset-password/page";
import VerifyPage from "../app/verify-email/page";
import OnboardingPage from "../app/onboarding/page";
import ForgotBox from "../app/net/forgot-password/ForgotBox";
import ResetBox from "../app/net/reset-password/ResetBox";
import VerifyBox from "../app/net/verify-email/VerifyBox";

type Answer = { status?: number; body?: object } | "offline";
let sent: { url: string; body: any }[] = [];
/** What the server says to each route; anything else gets an empty yes. */
function server(routes: Record<string, Answer | Answer[]>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const at = Object.keys(routes).find((k) => String(url).endsWith(k));
      if (init?.body) sent.push({ url: String(url), body: JSON.parse(String(init.body)) });
      const r = at ? routes[at] : {};
      const a = Array.isArray(r) ? (r.length > 1 ? r.shift()! : r[0]) : r;
      if (a === "offline") throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify(a.body || {}), { status: a.status || 200 });
    }),
  );
}
const went = vi.fn();
const onReplyAll = () => document.documentElement.setAttribute("data-pro-host", "1");
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = () => fireEvent.click(document.querySelector(".wa-go")!);

beforeEach(() => {
  sent = [];
  nav.query = "";
  nav.replace.mockClear();
  went.mockClear();
  localStorage.clear();
  Element.prototype.scrollIntoView = () => {};
  Object.defineProperty(window, "location", {
    value: { ...window.location, replace: went, hash: "" },
    configurable: true,
  });
  vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "");
});
afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute("data-pro-host");
  delete (window as any).turnstile;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("making an account", () => {
  /** Cloudflare's widget: a new answer each time it's asked. */
  function widget() {
    let n = 0;
    let give: (t: string) => void = () => {};
    const ts = {
      render: vi.fn((_el: unknown, o: any) => {
        give = o.callback;
        give(`answer-${++n}`);
        return "w1";
      }),
      reset: vi.fn(() => give(`answer-${++n}`)),
      remove: vi.fn(),
    };
    (window as any).turnstile = ts;
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "a-site-key");
    return ts;
  }

  it("says a name is taken, and sends a fresh check with the next one", async () => {
    nav.query = "mode=register";
    const ts = widget();
    server({
      "/auth/register": [
        { status: 409, body: { error: "Username already exists" } },
        { body: { user: { id: "u1", name: "robin2", usernameKey: "robin2" } } },
      ],
    });
    render(<LoginPage />);
    await waitFor(() => expect(ts.render).toHaveBeenCalled());
    type("Username", "robin");
    type("Email", "robin@example.com");
    type("Password", "long enough");
    press();
    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "That username is taken. Try another.",
    );
    type("Username", "robin2");
    press();
    await waitFor(() => expect(went).toHaveBeenCalledWith("/home"));
    expect(sent.map((s) => s.body.captchaToken)).toEqual(["answer-1", "answer-2"]);
    expect(localStorage.getItem("weered:returning")).toBe("robin2");
  });

  it("says so when the check can't load", async () => {
    nav.query = "mode=register";
    const ts = widget();
    ts.render.mockImplementation((_el: unknown, o: any) => {
      o["error-callback"]();
      return "w1";
    });
    server({});
    render(<LoginPage />);
    await waitFor(() => expect(ts.render).toHaveBeenCalled());
    type("Username", "robin");
    type("Email", "robin@example.com");
    type("Password", "long enough");
    press();
    expect((await screen.findByRole("alert")).textContent).toMatch(/didn't load here/);
    expect(sent).toEqual([]);
  });

  it("asks for what's missing before it asks the server", () => {
    nav.query = "mode=register";
    server({});
    render(<LoginPage />);
    press();
    expect(screen.getByRole("alert").textContent).toBe("Pick a username and a password.");
    type("Username", "robin");
    type("Password", "long enough");
    press();
    expect(screen.getByRole("alert").textContent).toBe("Type your email address.");
    expect(sent).toEqual([]);
  });

  it("keeps the address on Reply All, where a name is typed", async () => {
    onReplyAll();
    nav.query = "mode=register&next=%2Flobby%2Fcommons";
    server({ "/auth/register": { body: { user: { id: "u1", usernameKey: "robin_vale" } } } });
    render(<LoginPage />);
    type("Your name", "Robin Vale");
    type("Email", "robin@example.com");
    type("Password", "long enough");
    press();
    await waitFor(() => expect(went).toHaveBeenCalledWith("/lobby/commons"));
    expect(localStorage.getItem("weered:returning")).toBe("robin@example.com");
  });

  it("shows the list when Weered is full, and who to write to when Reply All is", async () => {
    nav.query = "error=registration_full&mode=register";
    server({});
    const { unmount } = render(<LoginPage />);
    expect(screen.getByText("Weered is full for now.")).toBeTruthy();
    unmount();
    onReplyAll();
    render(<LoginPage />);
    expect(screen.getByText("Reply All is full for now.")).toBeTruthy();
    expect(screen.queryByText(/Weered/)).toBeNull();
  });
});

describe("picking a name, after signing in with Discord or Google", () => {
  const box = () => screen.getByPlaceholderText("your_handle");
  const named = (v: string) => fireEvent.change(box(), { target: { value: v } });
  const go = () => document.querySelector(".wo-btn") as HTMLButtonElement;
  const sentNames = () => sent.filter((s) => s.url.endsWith("/auth/onboarding"));

  it("says what's wrong with it, or takes them in under it", async () => {
    nav.query = `user=${encodeURIComponent(JSON.stringify({ id: "u1", name: "Robin" }))}`;
    server({
      "username=robin": { body: { available: false } },
      "username=robin2": { body: { available: true } },
      "/auth/onboarding": [
        { status: 409, body: { error: "Username already exists" } },
        { body: { user: { id: "u1", name: "robin2" } } },
      ],
    });
    render(<OnboardingPage />);
    expect(JSON.parse(localStorage.getItem("weered_user")!).id).toBe("u1");
    named("r");
    expect(await screen.findByText("at least 2 characters")).toBeTruthy();
    named("robin");
    expect(await screen.findByText(/robin is taken/)).toBeTruthy();
    expect(go().disabled).toBe(true);
    named("robin2");
    expect(await screen.findByText(/robin2 is available/)).toBeTruthy();
    // Someone else took it in the meantime: said, and nothing lost.
    fireEvent.click(go());
    expect(await screen.findByText("That username is taken. Try another.")).toBeTruthy();
    fireEvent.click(go());
    await waitFor(() => expect(went).toHaveBeenCalled());
    expect(sentNames().map((s) => s.body)).toEqual([
      { username: "robin2" },
      { username: "robin2" },
    ]);
    expect(JSON.parse(localStorage.getItem("weered_user")!).name).toBe("robin2");
  });

  it("says so when the site couldn't be reached", async () => {
    localStorage.setItem("weered_user", JSON.stringify({ id: "u1" }));
    server({
      "username=robin": { body: { available: true } },
      "/auth/onboarding": "offline",
    });
    render(<OnboardingPage />);
    named("robin");
    await screen.findByText(/robin is available/);
    fireEvent.click(go());
    expect(await screen.findByText(/reach/i)).toBeTruthy();
    expect(went).not.toHaveBeenCalled();
  });

  it("sends someone who never signed in to sign in, and doesn't guess when it can't ask", async () => {
    server({ "username=robin": "offline" });
    render(<OnboardingPage />);
    expect(nav.replace).toHaveBeenCalledWith("/login");
    named("robin");
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText("checking...")).toBeNull());
    expect(go().disabled).toBe(true);
  });
});

describe("signing in", () => {
  it("gives the pause after too many wrong tries in words", async () => {
    const message = "Too many tries for this name. Wait a few minutes, or reset your password.";
    server({ "/auth/login": { status: 429, body: { error: "too_many_tries", message } } });
    render(<LoginPage />);
    type("Username", "robin");
    type("Password", "wrong");
    press();
    expect((await screen.findByRole("alert")).textContent).toBe(message);
  });

  it("says when the site couldn't be reached", async () => {
    server({ "/auth/login": "offline" });
    render(<LoginPage />);
    type("Username", "robin");
    type("Password", "right");
    press();
    expect((await screen.findByRole("alert")).textContent).toMatch(/couldn't reach the site/);
    expect(localStorage.getItem("weered_user")).toBeNull();
  });

  it("moves the address between the two boxes on Reply All", () => {
    onReplyAll();
    localStorage.setItem("weered:returning", "robin@example.com");
    server({});
    render(<LoginPage />);
    expect((screen.getByLabelText("Email or username") as HTMLInputElement).value).toBe(
      "robin@example.com",
    );
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect((screen.getByLabelText("Your name") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("robin@example.com");
  });

  it("sends a suspended member to people on Reply All, and to the appeal on Weered", () => {
    nav.query = "error=account_suspended";
    (window.location as any).hash = "#appeal=a-pass";
    server({});
    const { unmount } = render(<LoginPage />);
    expect(screen.getByText("Appeal it").getAttribute("href")).toMatch(/ban-court#appeal=a-pass$/);
    unmount();
    onReplyAll();
    render(<LoginPage />);
    expect(screen.queryByText("Appeal it")).toBeNull();
    expect(screen.getByText("Write to us").getAttribute("href")).toBe("/contact");
  });
});

describe("a lost password", () => {
  const ask = (label: string | RegExp, button: string) => {
    type(label, "robin@example.com");
    fireEvent.click(screen.getByRole("button", { name: button }));
  };

  it("says a mail is on its way only when it was asked for", async () => {
    const full = { status: 429, body: { error: "rate_limited", retryAfterSec: 1200 } };
    server({ "/auth/forgot-password": [full, {}] });
    render(<ForgotPage />);
    ask(/username or email/i, "send reset link");
    expect((await screen.findByRole("alert")).textContent).toMatch(/in about 20 minutes/);
    ask(/username or email/i, "send reset link");
    expect((await screen.findByRole("status")).textContent).toMatch(/on its way/);
  });

  it("has Reply All's own page, with the same answers", async () => {
    server({ "/auth/forgot-password": ["offline", {}] });
    render(<ForgotBox />);
    fireEvent.click(screen.getByRole("button", { name: "Email me a link" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/address you joined with/);
    ask(/email address you joined with/i, "Email me a link");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/couldn't reach/));
    ask(/email address you joined with/i, "Email me a link");
    expect((await screen.findByRole("status")).textContent).toMatch(/LinkedIn or Google/);
    expect(document.body.textContent).not.toMatch(/Weered/i);
  });

  it("names the username once the new one is saved, and fills it in at sign-in", async () => {
    nav.query = "token=a-code";
    server({ "/auth/reset-password": { body: { ok: true, username: "robin_vale" } } });
    render(<ResetPage />);
    const boxes = document.querySelectorAll("input");
    for (const b of boxes) fireEvent.change(b, { target: { value: "long enough" } });
    fireEvent.click(screen.getByRole("button", { name: "update password" }));
    expect(await screen.findByText("Your username is robin_vale.")).toBeTruthy();
    expect(localStorage.getItem("weered:returning")).toBe("robin_vale");
  });

  it("says a link is spent, and where to get another", async () => {
    nav.query = "token=a-code";
    server({
      "/auth/reset-password": { status: 400, body: { error: "Invalid or expired token" } },
    });
    render(<ResetBox />);
    type("New password", "long enough");
    type("The same again", "long enough");
    fireEvent.click(screen.getByRole("button", { name: "Save my new password" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/expired or was already used/);
    expect(screen.getByText("Get a new link").getAttribute("href")).toBe("/forgot-password");
  });
});

describe("confirming an address", () => {
  it("says it worked to someone who is suspended, and why they can't go in", async () => {
    nav.query = "token=a-code";
    const message = "Your account has been suspended. You can appeal by writing to us.";
    server({ "/auth/verify-email": { status: 403, body: { error: "banned", message } } });
    render(<VerifyBox />);
    expect(await screen.findByText("Your email is confirmed.")).toBeTruthy();
    expect(screen.getByText(message)).toBeTruthy();
  });

  it("says a used link in words on both sites", async () => {
    nav.query = "token=a-code";
    server({ "/auth/verify-email": { status: 400, body: { error: "Token expired" } } });
    const { unmount } = render(<VerifyBox />);
    expect(await screen.findByText(/expired or was already used/)).toBeTruthy();
    unmount();
    render(<VerifyPage />);
    expect(await screen.findByText(/expired or was already used/)).toBeTruthy();
  });
});
