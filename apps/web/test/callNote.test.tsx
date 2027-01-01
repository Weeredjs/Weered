// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import React from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { mediaHelp } from "../lib/mediaHelp";

// In one meeting a client's camera never came on and their page said nothing
// (the reason went to the console); the host's phone went quiet for their
// computer and, on the room page, said nothing either.
const nav = vi.hoisted(() => ({ path: "/room/my-26ed1eb3d731" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path }));
import CallNote, { AWAY_NOTE, onCallPage } from "../components/CallNote";

const src = (p: string) => readFileSync(join(__dirname, "..", p), "utf8");

describe("mediaHelp: why a mic or camera didn't start", () => {
  it("a browser block says where to allow it", () => {
    const t = mediaHelp("cam", "NotAllowedError", "Permission denied");
    expect(t).toMatch(/camera is blocked in this browser/);
    expect(t).not.toMatch(/System Settings/);
  });
  it("a computer's block (a Mac's privacy settings) says where that is", () => {
    const cam = mediaHelp("cam", "NotAllowedError", "Permission denied by system");
    expect(cam).toMatch(/System Settings, Privacy & Security, Camera/);
    expect(cam).toMatch(/Windows/);
    const mic = mediaHelp("mic", "NotAllowedError", "Permission denied by system");
    expect(mic).toMatch(/Privacy & Security, Microphone/);
  });
  it("no device, a busy device, and anything else each get their own words", () => {
    expect(mediaHelp("mic", "NotFoundError")).toMatch(/No microphone found/);
    expect(mediaHelp("cam", "NotFoundError")).toBe("No camera found on this device.");
    expect(mediaHelp("cam", "NotReadableError")).toMatch(/busy in another app/);
    expect(mediaHelp("mic", "")).toMatch(/didn't start/);
  });
});

describe("CallNote", () => {
  afterEach(() => cleanup());

  it("knows the call's own room page", () => {
    expect(onCallPage("/room/my-26ed1eb3d731", "my-26ed1eb3d731")).toBe(true);
    expect(onCallPage("/room/other", "my-26ed1eb3d731")).toBe(false);
    expect(onCallPage("/home", "my-26ed1eb3d731")).toBe(false);
    expect(onCallPage("/room/%E0%A4%A", "x")).toBe(false);
    expect(onCallPage("/room/x", null)).toBe(false);
  });

  it("shows a device note anywhere, and closes", () => {
    nav.path = "/home";
    const onClose = vi.fn();
    render(<CallNote note="Camera blocked." onClose={onClose} away={false} activeRoomId="r1" />);
    expect(screen.getByRole("alert").textContent).toContain("Camera blocked.");
    fireEvent.click(screen.getByLabelText("Dismiss"));
    expect(onClose).toHaveBeenCalled();
  });

  it("shows the away note on the call's room page, where a phone hides the dock", () => {
    nav.path = "/room/r1";
    render(<CallNote note="" onClose={() => {}} away={true} activeRoomId="r1" />);
    // Hidden at a computer's width by its own style (the dock says it there).
    expect(screen.getByRole("status", { hidden: true }).textContent).toContain(AWAY_NOTE);
  });

  it("says nothing when there's nothing to say", () => {
    nav.path = "/home";
    const { container } = render(
      <CallNote note="" onClose={() => {}} away={true} activeRoomId="r1" />,
    );
    expect(container.innerHTML).toBe("");
  });

  it("says why a call didn't start, offers it again, and lets go once they move on", () => {
    nav.path = "/room/r1";
    const retry = vi.fn();
    const giveUp = vi.fn();
    const note = (trouble: string) => (
      <CallNote
        note=""
        onClose={() => {}}
        trouble={trouble}
        onRetry={retry}
        onGiveUp={giveUp}
        away={false}
        activeRoomId="r1"
      />
    );
    const { container, rerender } = render(note("The call couldn't connect."));
    expect(screen.getByRole("alert").textContent).toContain("The call couldn't connect.");
    fireEvent.click(screen.getByText("Retry"));
    expect(retry).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByLabelText("Dismiss"));
    expect(giveUp).toHaveBeenCalledTimes(1);
    nav.path = "/home";
    rerender(note("The call couldn't connect."));
    expect(container.innerHTML).toBe("");
  });

  it("offers the sound when the browser is holding it, on any page", () => {
    nav.path = "/home";
    const hear = vi.fn();
    render(
      <CallNote note="" onClose={() => {}} held onHear={hear} away={false} activeRoomId="r1" />,
    );
    fireEvent.click(screen.getByText("Hear the call"));
    expect(hear).toHaveBeenCalledTimes(1);
  });
});

describe("the call says why, not just the console", () => {
  const voice = src("components/VoiceContext.tsx");
  it("a camera that won't start, a mic at join, and a mic at unmute all give a note", () => {
    expect(voice).toMatch(/Camera error:[^\n]*\n\s*noteFor\("cam", e\)/);
    expect(voice).toMatch(/Mic unavailable:[^\n]*\n\s*noteFor\("mic", e\)/);
    // Every way the mic opens or closes goes through the one place that says so.
    expect(voice.match(/setMicrophoneEnabled\(/g)).toHaveLength(1);
    expect(voice).toMatch(/<CallNote/);
  });
  it("the foyer and the pre-join card use the same list", () => {
    expect(src("app/foyer/page.tsx")).toMatch(/import \{ mediaHelp \} from "@\/lib\/mediaHelp"/);
    expect(src("app/foyer/page.tsx")).not.toMatch(/function mediaHelp\(/);
    expect(src("components/room/PreJoin.tsx")).toMatch(/mediaHelp\("cam"/);
  });
});
