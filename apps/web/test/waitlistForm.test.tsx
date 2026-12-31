// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The waitlist is for when Weered is full. If a place comes free while someone
// is on the form, the API says so (409) and the page lets them in instead of
// telling them they're on a list (api routes/waitlist.ts).
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "test-key";
});
const params = vi.hoisted(() => ({ q: "mode=register" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {} }),
  useSearchParams: () => new URLSearchParams(params.q),
}));
import LoginPage from "../app/login/page";
import SiteClosed from "../components/SiteClosed";

let waitlist = 200;
const robotCheck = vi.fn((_el: HTMLElement, o: any) => {
  o.callback("passed");
  return "w1";
});
beforeEach(() => {
  localStorage.clear();
  waitlist = 200;
  robotCheck.mockClear();
  (window as any).turnstile = { render: robotCheck, remove: () => {}, reset: () => {} };
  Element.prototype.scrollIntoView = () => {};
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: any) => {
      const path = String(url).replace(/^https?:\/\/[^/]+/, "");
      const answer = (status: number, body: object) =>
        new Response(JSON.stringify(body), { status });
      if (path === "/auth/register") return answer(403, { error: "registration_full" });
      if (path === "/waitlist") return answer(waitlist, { ok: waitlist === 200 });
      return answer(404, {});
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function turnedAway() {
  const v = render(<LoginPage />);
  await waitFor(() => expect(robotCheck).toHaveBeenCalledTimes(1));
  const type = (label: string, value: string) =>
    fireEvent.change(v.getByLabelText(label), { target: { value } });
  type("Username", "newcomer");
  type("Email", "newcomer@example.com");
  type("Password", "a-long-test-phrase");
  fireEvent.submit(v.getByLabelText("Username").closest("form")!);
  await v.findByText("Weered is full for now.");
  expect(v.queryByLabelText("Username")).toBeNull();
  fireEvent.click(v.getByText("Tell me when there's room"));
  return v;
}

describe("signing up while Weered is full", () => {
  it("puts them on the list", async () => {
    const v = await turnedAway();
    await v.findByText(/You're on the list/);
    expect(v.queryByLabelText("Username")).toBeNull();
  });

  it("gives the form back, robot check and all, when a place has come free", async () => {
    waitlist = 409;
    const v = await turnedAway();
    await v.findByText("There's room now.");
    expect(v.queryByText("Weered is full for now.")).toBeNull();
    expect((v.getByLabelText("Username") as HTMLInputElement).value).toBe("newcomer");
    await waitFor(() => expect(robotCheck).toHaveBeenCalledTimes(2));
    expect(document.body.contains(robotCheck.mock.calls[1][0])).toBe(true);
  });
});

describe("the page over a shut site", () => {
  it.each([
    [200, 0],
    [409, 1],
  ])("answers %i: reloads %i times", async (status, reloads) => {
    waitlist = status;
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    const v = render(<SiteClosed />);
    fireEvent(
      window,
      new CustomEvent("weered:site-closed", { detail: { door: "capacity", message: "" } }),
    );
    fireEvent.change(await v.findByPlaceholderText("your@email.com"), {
      target: { value: "newcomer@example.com" },
    });
    fireEvent.click(v.getByText("Tell me"));
    if (reloads) await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    else await v.findByText(/You're on the list/);
    expect(reload).toHaveBeenCalledTimes(reloads);
  });
});
