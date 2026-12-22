import { beforeEach, describe, expect, it } from "vitest";
import {
  callDeviceId,
  foldDevices,
  isTwin,
  soundOnJoin,
  soundOnTwinLeft,
  type DeviceTile,
} from "../lib/callDevices";

// One account on a phone and a PC in the same call (James 2026-12-12).

const tile = (identity: string, over: Partial<DeviceTile> = {}): DeviceTile => ({
  sid: `PA_${identity}`,
  identity,
  name: identity.split("~")[0],
  isSpeaking: false,
  isMuted: true,
  isLocal: false,
  hasVideo: false,
  hasScreenShare: false,
  videoTrackSid: null,
  screenTrackSid: null,
  screenAt: 0,
  ...over,
});

describe("callDeviceId", () => {
  beforeEach(() => {
    // The web tests run in node: a stand-in for the browser's storage.
    const kept = new Map<string, string>();
    (globalThis as any).localStorage = {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, String(v)),
    };
  });

  it("is kept, so a reload rejoins as the same device", () => {
    const a = callDeviceId();
    expect(a).toMatch(/^[a-z0-9]{8}$/);
    expect(callDeviceId()).toBe(a);
  });

  it("replaces a kept value the voice server would refuse", () => {
    localStorage.setItem("weered:callDevice", "no~good");
    expect(callDeviceId()).toMatch(/^[a-z0-9]{8}$/);
  });
});

describe("isTwin", () => {
  it("is another device of the same person, never yourself or someone else", () => {
    expect(isTwin("ann~pc1", "ann~ph1")).toBe(true);
    expect(isTwin("ann~pc1", "ann")).toBe(true);
    expect(isTwin("ann~pc1", "ann~pc1")).toBe(false);
    expect(isTwin("ann~pc1", "anna~ph1")).toBe(false);
    expect(isTwin("", "ann")).toBe(false);
  });
});

describe("foldDevices", () => {
  it("shows a person once, as you, with the phone's camera and their voice", () => {
    const out = foldDevices([
      tile("ann~pc1", { isLocal: true }),
      tile("bob~x1"),
      tile("ann~ph1", {
        hasVideo: true,
        videoTrackSid: "TR_cam",
        isMuted: false,
        isSpeaking: true,
      }),
    ]);
    expect(out.map((t) => t.identity)).toEqual(["ann", "bob"]);
    expect(out[0]).toMatchObject({
      sid: "PA_ann~pc1",
      isLocal: true,
      hasVideo: true,
      videoTrackSid: "TR_cam",
      isMuted: false,
      isSpeaking: true,
    });
  });

  it("prefers this device's own camera, and the newest share", () => {
    const out = foldDevices([
      tile("ann~ph1", {
        hasVideo: true,
        videoTrackSid: "TR_ph",
        hasScreenShare: true,
        screenTrackSid: "TR_s1",
        screenAt: 100,
      }),
      tile("ann~pc1", {
        isLocal: true,
        hasVideo: true,
        videoTrackSid: "TR_pc",
        hasScreenShare: true,
        screenTrackSid: "TR_s2",
        screenAt: 200,
      }),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      sid: "PA_ann~pc1",
      videoTrackSid: "TR_pc",
      screenTrackSid: "TR_s2",
      screenAt: 200,
    });
  });

  it("leaves one device alone, under the person's id", () => {
    const one = tile("bob~x1", { hasVideo: true, videoTrackSid: "TR_b" });
    expect(foldDevices([one])).toEqual([{ ...one, identity: "bob" }]);
    expect(foldDevices([tile("carl")])[0].identity).toBe("carl");
  });
});

// Which device carries the sound (2026-12-21: James's PC, with no mic, took it
// from his phone, and a client meeting lost his voice).
describe("soundOnJoin", () => {
  it("alone in the call: nothing to settle", () => {
    expect(soundOnJoin(true, [])).toEqual({ claim: false, quiet: false, holder: "" });
    expect(soundOnJoin(false, [])).toEqual({ claim: false, quiet: false, holder: "" });
  });
  it("a device whose mic opened takes the sound", () => {
    expect(soundOnJoin(true, ["u~phone"]).claim).toBe(true);
  });
  it("a device with no mic goes quiet for the one already in", () => {
    expect(soundOnJoin(false, ["u~phone"])).toEqual({
      claim: false,
      quiet: true,
      holder: "u~phone",
    });
    expect(soundOnJoin(false, ["u~a", "u~b"])).toEqual({ claim: false, quiet: true, holder: "" });
  });
});

describe("soundOnTwinLeft", () => {
  const base = { away: true, holder: "u~phone", left: "u~phone", others: 0, micOpen: false };
  it("a device with the sound keeps it", () => {
    expect(soundOnTwinLeft({ ...base, away: false })).toBe("stay");
  });
  it("the last other device left: the sound comes back, mic or not", () => {
    expect(soundOnTwinLeft(base)).toBe("back");
  });
  it("the holder left and two remain: one with a mic takes it and says so", () => {
    expect(soundOnTwinLeft({ ...base, others: 1, micOpen: true })).toBe("claim");
    // Without a mic it hears again; one with a mic claims it straight after. Two
    // with none both stayed silent (hardening 2026-12-22).
    expect(soundOnTwinLeft({ ...base, others: 1, micOpen: false })).toBe("back");
  });
  it("a device that didn't hold the sound left: nothing changes", () => {
    expect(soundOnTwinLeft({ ...base, left: "u~laptop", others: 1, micOpen: true })).toBe("stay");
    expect(soundOnTwinLeft({ ...base, holder: "", others: 1, micOpen: true })).toBe("stay");
  });
});
