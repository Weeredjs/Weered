import { beforeEach, describe, expect, it, vi } from "vitest";
import { keepMic, openMic, otherMicNote, savedMic, switchMic } from "../lib/callMic";

// A headset picked for calls and then left at home: the call shut the working
// microphone off to look for it, and the person was silent without knowing.
const named = (name: string) => Object.assign(new Error(name), { name });

function call(open: () => Promise<void> = async () => {}) {
  const asked: [string, string, unknown][] = [];
  return {
    asked,
    room: {
      switchActiveDevice: vi.fn(async (kind: string, id: string, exact?: boolean) => {
        asked.push([kind, id, exact]);
      }),
      localParticipant: {
        setMicrophoneEnabled: vi.fn(open),
        getTrackPublication: () => ({
          track: { mediaStreamTrack: { label: "Default - Laptop microphone" } },
        }),
      },
    } as any,
  };
}
const devices = (...ids: string[]) =>
  vi.stubGlobal("navigator", {
    mediaDevices: {
      enumerateDevices: async () => ids.map((deviceId) => ({ kind: "audioinput", deviceId })),
    },
  });

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
  });
});

describe("switchMic", () => {
  it("moves to one that's there", async () => {
    devices("default", "headset");
    const c = call();
    expect(await switchMic(c.room, "headset")).toBe(true);
    expect(c.asked).toEqual([["audioinput", "headset", undefined]]);
  });

  it("never asks for one that isn't: the working one stays on", async () => {
    devices("default");
    const c = call();
    expect(await switchMic(c.room, "headset")).toBe(false);
    expect(c.asked).toEqual([]);
  });

  it("goes back to the device's own when the one picked won't open", async () => {
    devices("default", "headset");
    const c = call();
    c.room.switchActiveDevice.mockRejectedValueOnce(named("NotReadableError"));
    expect(await switchMic(c.room, "headset")).toBe(false);
    expect(c.asked).toEqual([["audioinput", "default", false]]);
  });
});

describe("openMic", () => {
  it("opens it, and says it's the usual one", async () => {
    expect(await openMic(call().room)).toBe(true);
  });

  it("one that has gone gives way to the device's own", async () => {
    let tries = 0;
    const c = call(async () => {
      if (!tries++) throw named("OverconstrainedError");
    });
    expect(await openMic(c.room)).toBe(false);
    expect(tries).toBe(2);
    expect(c.asked).toEqual([["audioinput", "default", false]]);
  });

  it("anything else is the caller's to say (blocked, busy)", async () => {
    const c = call(async () => {
      throw named("NotAllowedError");
    });
    await expect(openMic(c.room)).rejects.toThrow("NotAllowedError");
    expect(c.asked).toEqual([]);
  });
});

describe("the microphone kept for next time", () => {
  it("is the one they last picked, and none where the browser keeps nothing", () => {
    expect(savedMic()).toBe("");
    keepMic("headset");
    expect(savedMic()).toBe("headset");
    vi.stubGlobal("localStorage", undefined);
    keepMic("other");
    expect(savedMic()).toBe("");
  });

  it("when it isn't there, the note names the one in use", () => {
    expect(otherMicNote(call().room)).toBe(
      "Your usual microphone isn't available, so this call is using Laptop microphone.",
    );
    const none = { localParticipant: { getTrackPublication: () => undefined } } as any;
    expect(otherMicNote(none, "That")).toBe(
      "That microphone isn't available, so this call is using this device's own.",
    );
  });
});
