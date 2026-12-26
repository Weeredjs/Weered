import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  REC_WAIT_MS,
  recordingConsent,
  setRecAsker,
  setRecState,
  type RecState,
} from "../lib/roomRecorder";

// Reply All's Privacy Policy, "Recordings a host makes": anyone who joins while
// one is running is told before their microphone or camera comes on. Someone
// quick to press Join wasn't (2026-12-26): the room hadn't said yet.
const on: RecState = { roomId: "r1", on: true, byId: "host", byName: "Elena" };
const off: RecState = { roomId: "r1", on: false };

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  setRecAsker(null);
  setRecState(null);
  vi.useRealTimers();
});

describe("joining a call that may be being recorded", () => {
  it("waits for the room to say, then asks", async () => {
    const asked = vi.fn(async () => false);
    const room = vi.fn();
    setRecAsker(asked, room);
    let went: boolean | null = null;
    void recordingConsent("r1").then((ok) => (went = ok));
    await vi.advanceTimersByTimeAsync(50);
    expect(room).toHaveBeenCalledTimes(1);
    expect([went, asked.mock.calls.length]).toEqual([null, 0]);
    setRecState(on);
    await vi.advanceTimersByTimeAsync(0);
    expect(asked).toHaveBeenCalledWith(on);
    expect(went).toBe(false);
  });

  it("goes straight in once the room says no one is recording", async () => {
    const asked = vi.fn(async () => false);
    setRecAsker(asked, () => setRecState(off));
    expect(await recordingConsent("r1")).toBe(true);
    // Known now: not asked of the room again.
    const room = vi.fn();
    setRecAsker(asked, room);
    expect(await recordingConsent("r1")).toBe(true);
    expect(room).not.toHaveBeenCalled();
    expect(asked).not.toHaveBeenCalled();
  });

  it("asks the room again while it's quiet, and never holds anyone for good", async () => {
    const room = vi.fn();
    setRecAsker(
      vi.fn(async () => false),
      room,
    );
    let went: boolean | null = null;
    void recordingConsent("r1").then((ok) => (went = ok));
    await vi.advanceTimersByTimeAsync(REC_WAIT_MS - 1);
    expect(went).toBeNull();
    expect(room.mock.calls.length).toBeGreaterThan(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(went).toBe(true);
    const calls = room.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5000);
    expect(room.mock.calls.length).toBe(calls);
  });

  it("holds no one on Weered, where nothing is recorded", async () => {
    expect(await recordingConsent("r1")).toBe(true);
  });
});
