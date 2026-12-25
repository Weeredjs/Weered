// @vitest-environment jsdom
import { afterEach, beforeEach, describe, it, expect, vi, type Mock } from "vitest";
import { RoomEvent, Track } from "livekit-client";
import { BACK_MS, watchCamera } from "../lib/cameraBack";

// James locked his phone in a call (2026-12-24): the voice went on, the camera
// never came back, and its button still said on.
let hidden = false;
let handlers: Record<string, ((...a: any[]) => void)[]> = {};
let me: any;
let show: Mock<(on: boolean) => void>;
let failed: Mock<(e: unknown) => void>;
const room = () =>
  ({
    localParticipant: me,
    on: (e: string, f: any) => (handlers[e] ||= []).push(f),
    off: (e: string, f: any) => (handlers[e] = (handlers[e] || []).filter((x) => x !== f)),
  }) as any;
/** The phone takes the camera: LiveKit gives up and turns it off. */
const phoneTakesIt = () => {
  me.isCameraEnabled = false;
  for (const f of handlers[RoomEvent.TrackMuted] || []) f({ source: Track.Source.Camera }, me);
};
const lock = (on: boolean) => {
  hidden = on;
  document.dispatchEvent(new Event("visibilitychange"));
};
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe("watchCamera", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    hidden = false;
    handlers = {};
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    me = {
      isCameraEnabled: true,
      setCameraEnabled: vi.fn(async (on: boolean) => {
        me.isCameraEnabled = on;
      }),
    };
    show = vi.fn();
    failed = vi.fn();
  });
  afterEach(() => vi.useRealTimers());

  it("brings it back on unlocking, and the button says so", async () => {
    const w = watchCamera(room(), show, failed);
    w.want(true);
    lock(true);
    phoneTakesIt();
    expect(show).toHaveBeenLastCalledWith(false);
    await wait(20_000);
    expect(me.setCameraEnabled).not.toHaveBeenCalled(); // never while locked
    lock(false);
    await wait(BACK_MS[0]);
    expect(me.isCameraEnabled).toBe(true);
    expect(show).toHaveBeenLastCalledWith(true);
  });

  it("tries again if the phone hasn't let go yet, then says why not", async () => {
    const w = watchCamera(room(), show, failed);
    w.want(true);
    lock(true);
    phoneTakesIt();
    const refused = new Error("disabled by policy");
    me.setCameraEnabled.mockRejectedValueOnce(refused);
    lock(false);
    await wait(BACK_MS[0] + BACK_MS[1]);
    expect(show).toHaveBeenLastCalledWith(true);
    expect(failed).not.toHaveBeenCalled();

    lock(true);
    phoneTakesIt();
    me.setCameraEnabled.mockRejectedValue(refused);
    lock(false);
    await wait(10_000);
    expect(failed).toHaveBeenCalledExactlyOnceWith(refused);
    expect(show).toHaveBeenLastCalledWith(false);
  });

  it("leaves it off when its owner turned it off, or it went while they looked", async () => {
    const w = watchCamera(room(), show, failed);
    w.want(true);
    w.want(false);
    lock(true);
    phoneTakesIt();
    lock(false);
    await wait(10_000);
    expect(me.setCameraEnabled).not.toHaveBeenCalled();

    w.want(true);
    phoneTakesIt(); // on screen: unplugged, or a host's doing
    expect(show).toHaveBeenLastCalledWith(false);
    lock(true);
    lock(false);
    await wait(10_000);
    expect(me.setCameraEnabled).not.toHaveBeenCalled();
  });

  it("does nothing once the call is over", async () => {
    const w = watchCamera(room(), show, failed);
    w.want(true);
    lock(true);
    phoneTakesIt();
    lock(false);
    w.stop();
    await wait(10_000);
    expect(me.setCameraEnabled).not.toHaveBeenCalled();
    expect(handlers[RoomEvent.TrackMuted]).toHaveLength(0);
  });
});
