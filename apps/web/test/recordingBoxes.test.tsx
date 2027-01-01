// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

// The question before joining a recorded call, and the banner while one runs,
// for someone who can't see them: the question has to be read out, or they wait
// at it for good.
vi.mock("../components/WeeredProvider", () => ({
  useWeered: () => ({ me: { id: "ann" }, metaByRoom: { r1: { name: "Boardroom" } } }),
}));
vi.mock("../components/VoiceContext", () => ({
  useVoice: () => ({ connState: "idle", activeRoomId: null, getRoom: () => null }),
}));
vi.mock("../lib/officeFloors", () => ({ isProHost: () => true }));
import RoomRecording from "../components/room/RoomRecording";
import DoorSays from "../components/room/DoorSays";
import { recordingConsent } from "../lib/roomRecorder";

const roomSays = (detail: object) =>
  act(() => void window.dispatchEvent(new CustomEvent("weered:rec:state", { detail })));
const recording = { roomId: "r1", on: true, byId: "host", byName: "Elena" };

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe("joining a call someone records", () => {
  async function asked() {
    render(
      <>
        <button>Join now</button>
        <RoomRecording roomId="r1" />
      </>,
    );
    screen.getByText("Join now").focus();
    roomSays(recording);
    let said: boolean | null = null;
    await act(async () => void recordingConsent("r1", "ann").then((ok) => (said = ok)));
    return { box: screen.getByRole("alertdialog"), said: () => said };
  }

  it("takes the keyboard, and its sentence goes with its name", async () => {
    const q = await asked();
    expect(document.activeElement).toBe(q.box);
    const about = document.getElementById(q.box.getAttribute("aria-describedby")!);
    expect(about?.textContent).toMatch(/Elena is recording this meeting/);
    await act(async () => void fireEvent.click(screen.getByText("Join")));
    expect(q.said()).toBe(true);
    expect(document.activeElement).toBe(screen.getByText("Join now"));
  });

  it("Escape means not now", async () => {
    const q = await asked();
    await act(async () => void fireEvent.keyDown(window, { key: "Escape" }));
    expect(q.said()).toBe(false);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("the banner", () => {
  it("says who is recording, once", () => {
    render(<RoomRecording roomId="r1" />);
    roomSays(recording);
    expect(screen.getByRole("status").textContent).toBe(
      "Recording Elena is recording this meeting on their computer.",
    );
  });
});

describe("the door, said aloud", () => {
  const said = () => screen.getByRole("status").textContent;
  it("knocking, then being let in with the microphone they chose", () => {
    const v = render(<DoorSays status="idle" />);
    expect(said()).toBe("");
    v.rerender(<DoorSays status="knocking" />);
    expect(said()).toMatch(/You knocked/);
    v.rerender(<DoorSays status="joined" />);
    expect(said()).toMatch(/let in.*microphone on/);
    localStorage.setItem("weered:prejoin", JSON.stringify({ mic: false }));
    v.rerender(<DoorSays status="knocking" />);
    v.rerender(<DoorSays status="joined" />);
    expect(said()).toMatch(/let in.*microphone off/);
  });

  it("walking in through an open door says nothing", () => {
    const v = render(<DoorSays status="idle" />);
    v.rerender(<DoorSays status="joined" />);
    expect(said()).toBe("");
  });
});
