// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { useCaptcha } from "../lib/captcha";

// The check on a sign-up: its answer works once, so a second try needs a fresh
// one. A page that sent the used one again left people unable to sign up.
let check: ReturnType<typeof useCaptcha>;
let drawn: any;
const widget = {
  render: vi.fn((_box: HTMLElement, o: any) => {
    drawn = o;
    return "w1";
  }),
  reset: vi.fn(),
  remove: vi.fn(),
};
const Form = ({ on = true, bare = false }) => {
  check = useCaptcha(on);
  return bare ? null : <div ref={check.box} />;
};
const script = () => document.querySelector("script[data-weered-turnstile]") as HTMLScriptElement;
/** Cloudflare's script arrives (or doesn't). */
const arrives = (ok = true) =>
  act(async () => {
    if (ok) (window as any).turnstile = widget;
    script().dispatchEvent(new Event(ok ? "load" : "error"));
  });
const taken = async (ms: number) => {
  const got = check.take();
  await vi.advanceTimersByTimeAsync(ms);
  return got;
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "site-key");
  vi.clearAllMocks();
  delete (window as any).turnstile;
  document.head.innerHTML = "";
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("the check on a sign-up", () => {
  it("is drawn once its script is here, and gives its answer", async () => {
    render(<Form />);
    expect(check.needed).toBe(true);
    await arrives();
    expect(drawn).toMatchObject({ sitekey: "site-key", appearance: "interaction-only" });
    drawn.callback("answer-1");
    expect(await taken(0)).toBe("answer-1");
  });

  it("waits a little for an answer on its way, then goes without", async () => {
    render(<Form />);
    await arrives();
    const got = check.take();
    await vi.advanceTimersByTimeAsync(600);
    drawn.callback("a-moment-later");
    await vi.advanceTimersByTimeAsync(200);
    expect(await got).toBe("a-moment-later");
    drawn["expired-callback"]();
    expect(await taken(9000)).toBe("");
  });

  it("asks for a fresh one after a try that was turned down", async () => {
    render(<Form />);
    await arrives();
    drawn.callback("used-up");
    check.again();
    expect(widget.reset).toHaveBeenCalledWith("w1");
    drawn.callback("fresh");
    expect(await taken(0)).toBe("fresh");
  });

  it("doesn't keep anyone waiting when it's blocked or turned down", async () => {
    render(<Form />);
    await arrives(false);
    expect(check.broken()).toBe(true);
    expect(await taken(0)).toBe("");
    cleanup();
    document.head.innerHTML = "";
    render(<Form />);
    await arrives();
    drawn.callback("x");
    drawn["error-callback"]();
    expect(check.broken()).toBe(true);
    expect(await taken(0)).toBe("");
  });

  it("goes with the form, uses the script that's already here, and needs somewhere to be", async () => {
    const first = render(<Form />);
    await arrives();
    first.unmount();
    expect(widget.remove).toHaveBeenCalledWith("w1");
    await act(async () => void render(<Form />));
    expect(widget.render).toHaveBeenCalledTimes(2);
    expect(document.querySelectorAll("script[data-weered-turnstile]")).toHaveLength(1);
    cleanup();
    await act(async () => void render(<Form bare />));
    expect(check.broken()).toBe(true);
  });

  it("two forms waiting for one script both get it, and one that closed first is left alone", async () => {
    const gone = render(<Form />);
    render(<Form />);
    expect(document.querySelectorAll("script[data-weered-turnstile]")).toHaveLength(1);
    gone.unmount();
    await arrives();
    expect(widget.render).toHaveBeenCalledTimes(1);
  });

  it("isn't there at all without a key, or while the form is closed", async () => {
    render(<Form on={false} />);
    expect(script()).toBeNull();
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "");
    render(<Form />);
    expect(script()).toBeNull();
    expect(check.needed).toBe(false);
    expect(await taken(0)).toBe("");
    check.again();
  });
});
