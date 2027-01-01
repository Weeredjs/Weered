import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RoomRecorder } from "../lib/roomRecorder";

// The host's own voice stays in the recording when their microphone changes
// under it: another one picked, a headset gone flat, a voice effect. None of
// those says anything the recorder could listen for.
class FakeStream {
  constructor(readonly tracks: any[] = []) {}
  getAudioTracks = () => this.tracks;
  getTracks = () => this.tracks;
}
class FakeRecorder extends EventTarget {
  static isTypeSupported = () => true;
  static all: FakeRecorder[] = [];
  state = "inactive";
  mimeType = "audio/webm";
  constructor(readonly stream: FakeStream) {
    super();
    FakeRecorder.all.push(this);
  }
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.dispatchEvent(Object.assign(new Event("dataavailable"), { data: new Blob(["x"]) }));
    this.dispatchEvent(new Event("stop"));
  }
}
const node = () => ({ connect: vi.fn(), disconnect: vi.fn() });
class FakeAudio {
  state = "running";
  createMediaStreamDestination = () => ({ ...node(), stream: new FakeStream([{ id: "mix" }]) });
  createDynamicsCompressor = () => ({
    ...node(),
    threshold: {},
    knee: {},
    ratio: {},
    attack: {},
    release: {},
  });
  createMediaStreamSource = node;
  close = async () => {};
}

const mic = { source: "microphone", track: { mediaStreamTrack: { id: "laptop" } } as any };
const heard: Record<string, (...a: any[]) => void> = {};
const room: any = {
  localParticipant: {
    identity: "host",
    name: "Elena",
    audioTrackPublications: new Map([["m", mic]]),
  },
  remoteParticipants: new Map(),
  on: (e: string, f: any) => void (heard[e] = f),
  off: (e: string) => void delete heard[e],
};
/** The microphones being recorded on their own right now. */
const running = () =>
  FakeRecorder.all
    .filter((r) => r.state === "recording" && r.stream.tracks[0].id !== "mix")
    .map((r) => r.stream.tracks[0].id);

beforeEach(() => {
  vi.useFakeTimers();
  FakeRecorder.all = [];
  mic.track = { mediaStreamTrack: { id: "laptop" } };
  vi.stubGlobal("MediaStream", FakeStream);
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  vi.stubGlobal("AudioContext", FakeAudio);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the host's microphone in a recording", () => {
  it("follows the one they're using now, and keeps both parts as one person", async () => {
    const r = new RoomRecorder(room);
    await r.start(false);
    expect(running()).toEqual(["laptop"]);
    mic.track = { mediaStreamTrack: { id: "headset" } };
    vi.advanceTimersByTime(400);
    expect(running()).toEqual(["headset"]);
    // And one published later is heard at once.
    mic.track = { mediaStreamTrack: { id: "phone" } };
    heard.localTrackPublished();
    expect(running()).toEqual(["phone"]);
    const done = await r.stop();
    expect(done.voices.map((v) => v.name)).toEqual(["Elena", "Elena", "Elena"]);
    expect(Object.keys(heard)).toEqual([]);
  });

  it("a mute closes that part, and unmuting starts another", async () => {
    const r = new RoomRecorder(room);
    await r.start(false);
    mic.track = undefined;
    vi.advanceTimersByTime(400);
    expect(running()).toEqual([]);
    mic.track = { mediaStreamTrack: { id: "laptop-2" } };
    vi.advanceTimersByTime(400);
    expect(running()).toEqual(["laptop-2"]);
    await r.stop();
  });
});
