// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const said = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("../lib/toast", () => ({ weeredToast: said }));

import { endSessionHere } from "../lib/pushHere";

// Signing out. Only the server can end the session: a page that said "signed
// out" while the server never heard it left the next person at the computer
// signed in as the last one.
describe("signing out here", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    said.error.mockClear();
    localStorage.setItem("weered_user", '{"id":"u1"}');
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function out(...answers: (number | "offline")[]) {
    const f = vi.fn(async () => {
      const a = answers.length > 1 ? answers.shift()! : answers[0];
      if (a === "offline") throw new TypeError("Failed to fetch");
      return new Response("{}", { status: a });
    });
    vi.stubGlobal("fetch", f);
    const done = endSessionHere();
    await vi.advanceTimersByTimeAsync(4000);
    return { left: await done, tries: f.mock.calls.length };
  }

  it("forgets who was here once the server has ended it", async () => {
    expect(await out(200)).toEqual({ left: true, tries: 1 });
    expect(localStorage.getItem("weered_user")).toBeNull();
    expect(said.error).not.toHaveBeenCalled();
  });

  it("tries again when the site is restarting", async () => {
    expect(await out(502, 200)).toEqual({ left: true, tries: 2 });
    expect(localStorage.getItem("weered_user")).toBeNull();
  });

  it("says so, and stays, when it never got through", async () => {
    expect(await out("offline")).toEqual({ left: false, tries: 2 });
    expect(localStorage.getItem("weered_user")).not.toBeNull();
    expect(said.error.mock.calls[0][0]).toMatch(/still signed in here/);
  });
});
