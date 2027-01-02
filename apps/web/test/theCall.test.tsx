// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RoomEvent } from "livekit-client";
import { FakeRoom, named, person, trackOf } from "./fixtures/fakeCall";

// The call itself, as a page runs it: joining, the mic, the camera, a screen,
// being muted or sent back to listening by the host, a second device, and what
// the person is told when something doesn't start.
const say = vi.hoisted(() => ({ consent: true, path: "/room/r1" }));
vi.mock("livekit-client", async (original) => ({
  ...(await original<object>()),
  Room: (await import("./fixtures/fakeCall")).FakeRoom,
}));
vi.mock("next/navigation", () => ({ usePathname: () => say.path }));
vi.mock("../lib/roomRecorder", () => ({ recordingConsent: async () => say.consent }));
import { VoiceProvider, useVoice } from "../components/VoiceContext";

let voice: ReturnType<typeof useVoice>;
const Peek = () => {
  voice = useVoice();
  return null;
};
const room = () => FakeRoom.last;
const me = () => room().localParticipant;
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
/** Something the voice server, or another person, does. */
const then = (f: () => unknown) =>
  act(async () => {
    f();
    await vi.advanceTimersByTimeAsync(0);
  });
const join = (id = "r1", opts?: { mic?: boolean }) => then(() => voice.connect(id, opts));
const voices = () => [...document.querySelectorAll("audio")] as HTMLAudioElement[];
const pictures = () => document.querySelectorAll("video").length;
const note = () => document.querySelector(".wcn-row span")?.textContent || "";

let asked: any[] = [];
let answer: { status: number; body: any };
let devices: { kind: string; deviceId: string; label: string }[];

beforeEach(async () => {
  vi.useFakeTimers();
  localStorage.clear();
  FakeRoom.all = [];
  FakeRoom.before = () => {};
  Object.assign(say, { consent: true, path: "/room/r1" });
  asked = [];
  answer = { status: 200, body: { url: "wss://call", token: "pass", quality: "meeting" } };
  devices = [
    { kind: "audioinput", deviceId: "default", label: "Default" },
    { kind: "audioinput", deviceId: "headset", label: "" },
    { kind: "videoinput", deviceId: "cam", label: "Camera" },
  ];
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { enumerateDevices: async () => devices, getDisplayMedia: async () => null },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: any) => {
      asked.push(JSON.parse(init.body));
      return { ok: answer.status < 400, status: answer.status, json: async () => answer.body };
    }),
  );
  vi.spyOn(console, "warn").mockImplementation(() => {});
  render(
    <VoiceProvider>
      <Peek />
    </VoiceProvider>,
  );
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("joining a call", () => {
  it("asks for a pass as this device, opens the mic and says so", async () => {
    await join();
    expect(asked).toEqual([{ roomId: "r1", device: expect.stringMatching(/^[a-z0-9]{8}$/) }]);
    expect(room().connect).toHaveBeenCalledWith("wss://call", "pass");
    expect(voice.connState).toBe("connected");
    expect(voice.activeRoomId).toBe("r1");
    expect(voice.muted).toBe(false);
    expect(voice.tiles.map((t) => [t.name, t.isLocal, t.isMuted])).toEqual([["Me", true, false]]);
    expect(voice.mics).toEqual([
      { deviceId: "default", label: "Default" },
      { deviceId: "headset", label: "Microphone 2" },
    ]);
    // Pressing Join again in the same call starts nothing new.
    await join();
    expect(FakeRoom.all).toHaveLength(1);
  });

  it("joins muted when asked to, without opening the mic", async () => {
    await join("r1", { mic: false });
    expect(voice.connState).toBe("connected");
    expect(voice.muted).toBe(true);
    expect(me().setMicrophoneEnabled).not.toHaveBeenCalled();
  });

  it("never asks for a mic where only the hosts speak", async () => {
    answer.body.canPublish = false;
    await join();
    expect(voice.muted).toBe(true);
    expect(me().setMicrophoneEnabled).not.toHaveBeenCalled();
    expect(note()).toBe("");
  });

  it("stays out when they'd rather not be recorded", async () => {
    say.consent = false;
    await join();
    expect(asked).toEqual([]);
    expect(voice.connState).toBe("idle");
  });

  it("says why it was refused, and Retry asks for the same again", async () => {
    answer = { status: 403, body: { error: "not_admitted" } };
    await join("r1", { mic: false });
    expect(voice.connState).toBe("error");
    expect(screen.getByRole("alert").textContent).toContain("You're not in the room yet.");
    answer = { status: 200, body: { url: "wss://call", token: "pass" } };
    await then(() => fireEvent.click(screen.getByText("Retry")));
    expect(voice.connState).toBe("connected");
    expect(voice.muted).toBe(true);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says when the voice server can't be reached, and lets go of it", async () => {
    FakeRoom.before = (r) => r.connect.mockRejectedValue(new Error("could not establish"));
    await join();
    expect(note()).toMatch(/Some work networks and VPNs block calls/);
    expect(voice.activeRoomId).toBe("r1");
    await then(() => fireEvent.click(screen.getByLabelText("Dismiss")));
    expect(voice.connState).toBe("idle");
    expect(voice.activeRoomId).toBeNull();
    expect(note()).toBe("");
  });

  it("hanging up while it's still connecting never goes live unseen", async () => {
    let through = () => {};
    FakeRoom.before = (r) =>
      r.connect.mockImplementation(async () => {
        await new Promise<void>((ok) => (through = ok));
        r.state = "connected";
      });
    await join();
    expect(voice.connState).toBe("connecting");
    await then(() => voice.disconnect());
    await then(() => through());
    expect(room().state).toBe("over");
    expect(voice.connState).toBe("idle");
    expect(me().setMicrophoneEnabled).not.toHaveBeenCalled();
  });

  it("moving to another room's call ends the first and keeps the second", async () => {
    await join("r1");
    const first = room();
    await join("r2");
    expect(FakeRoom.all).toHaveLength(2);
    expect(first.state).toBe("over");
    expect(voice.connState).toBe("connected");
    expect(voice.activeRoomId).toBe("r2");
  });
});

describe("the microphone", () => {
  it("one that's gone gives way to the one that works, and says which", async () => {
    FakeRoom.before = (r) => r.micFails.push(named("NotFoundError"));
    await join();
    expect(voice.muted).toBe(false);
    expect(room().switchActiveDevice).toHaveBeenCalledWith("audioinput", "default", false);
    expect(note()).toBe(
      "Your usual microphone isn't available, so this call is using Laptop microphone.",
    );
  });

  it("with none at all they're in the call, shown muted, and told", async () => {
    FakeRoom.before = (r) => r.micFails.push(named("NotAllowedError", "Permission denied"));
    await join();
    expect(voice.connState).toBe("connected");
    expect(voice.muted).toBe(true);
    expect(note()).toMatch(/microphone is blocked in this browser/);
    await then(() => voice.clearDeviceNote());
    expect(note()).toBe("");
  });

  it("the one they picked before is used, or they're told it isn't there", async () => {
    localStorage.setItem("weered:micId", "headset");
    await join();
    expect(room().micDevice).toBe("headset");
    expect(note()).toBe("");
    localStorage.setItem("weered:micId", "left at home");
    await join("r2");
    expect(room().switchActiveDevice).not.toHaveBeenCalled();
    expect(note()).toMatch(/Your usual microphone isn't available/);
  });

  it("is switched mid-call, and kept for next time only if it worked", async () => {
    await then(() => voice.setMic("headset"));
    expect(localStorage.getItem("weered:micId")).toBe("headset");
    localStorage.clear();
    await join();
    await then(() => voice.setMic("headset"));
    expect(voice.micId).toBe("headset");
    expect(localStorage.getItem("weered:micId")).toBe("headset");
    await then(() => voice.setMic("gone"));
    await wait(250);
    expect(localStorage.getItem("weered:micId")).toBe("headset");
    expect(voice.micId).toBe("headset");
    expect(note()).toMatch(/^That microphone isn't available/);
  });

  it("mute and unmute close and open it, and nobody is told the host did it", async () => {
    await join();
    await then(() => voice.toggleMute());
    expect(voice.muted).toBe(true);
    expect(me().isMicrophoneEnabled).toBe(false);
    expect(voice.tiles[0].isMuted).toBe(true);
    expect(note()).toBe("");
    await then(() => voice.toggleMute());
    await wait(250);
    expect(voice.muted).toBe(false);
    expect(me().isMicrophoneEnabled).toBe(true);
  });

  it("muted by the host: the button says so, and so does a note", async () => {
    await join();
    await then(() => room().serverMutes("microphone"));
    expect(voice.muted).toBe(true);
    expect(note()).toBe("The host muted your microphone. Unmute when you want to speak.");
    await then(() => voice.toggleMute());
    expect(me().isMicrophoneEnabled).toBe(true);
  });

  it("sent back to listening: the call goes on, the mic and camera show off", async () => {
    await join();
    await then(() => voice.toggleCamera());
    expect(voice.cameraOn).toBe(true);
    // Someone else's permissions are nothing to do with this page.
    await then(() => room().emit(RoomEvent.ParticipantPermissionsChanged, undefined, person("x")));
    expect(voice.muted).toBe(false);
    await then(() => {
      me().permissions = { canPublish: false };
      room().emit(RoomEvent.ParticipantPermissionsChanged, undefined, me());
    });
    expect(voice.muted).toBe(true);
    expect(voice.cameraOn).toBe(false);
    expect(voice.screenAllowed).toBe(false);
    expect(voice.connState).toBe("connected");
    expect(FakeRoom.all).toHaveLength(1);
  });

  it("the level meter reads the mic while it's open", async () => {
    const closed = vi.fn(async () => {});
    vi.stubGlobal("MediaStream", class {});
    vi.stubGlobal(
      "AudioContext",
      class {
        state = "running";
        close = closed;
        createMediaStreamSource = () => ({ connect: () => {} });
        createAnalyser = () => ({
          fftSize: 0,
          frequencyBinCount: 4,
          getByteTimeDomainData: (d: Uint8Array) => d.fill(160),
        });
      },
    );
    await join();
    await wait(50);
    expect(voice.inputLevel).toBeCloseTo(0.8);
    await then(() => voice.toggleMute());
    expect(voice.inputLevel).toBe(0);
    expect(closed).toHaveBeenCalled();
  });

  it("a voice effect goes on the mic, and comes off it", async () => {
    vi.stubGlobal(
      "AudioContext",
      class {
        state = "running";
      },
    );
    await join();
    const mic = me().getTrackPublication("microphone").track;
    await then(() => voice.setVoiceFx("robot"));
    expect(voice.voiceFx).toBe("robot");
    expect(mic.setProcessor).toHaveBeenCalledTimes(1);
    await then(() => voice.setVoiceFx("off"));
    expect(mic.stopProcessor).toHaveBeenCalledTimes(1);
    mic.setProcessor.mockRejectedValueOnce(new Error("no worklet"));
    await then(() => voice.setVoiceFx("deep"));
    expect(voice.connState).toBe("connected");
  });
});

describe("hearing the others", () => {
  const ana = () => person("ana~phone1", "Ana");

  it("each voice plays at the loudness set for that person, and goes with them", async () => {
    localStorage.setItem("weered:voice-volume:v1", JSON.stringify({ ana: 0.5 }));
    cleanup();
    render(
      <VoiceProvider>
        <Peek />
      </VoiceProvider>,
    );
    await join();
    const a = ana();
    await then(() => room().arrives(a, "TR_ana"));
    expect(voices().map((v) => [v.volume, v.muted])).toEqual([[0.5, false]]);
    expect(voice.tiles.map((t) => t.identity)).toEqual(["me", "ana"]);
    await then(() => voice.setVolume("ana", 0.2));
    expect(voices()[0].volume).toBe(0.2);
    await then(() => room().emit(RoomEvent.TrackUnsubscribed, { sid: "TR_ana", kind: "audio" }));
    expect(voices()).toEqual([]);
    await then(() => room().leaves(a));
    expect(voice.tiles.map((t) => t.identity)).toEqual(["me"]);
  });

  it("deafen silences everyone and closes the mic; undeafen gives both back", async () => {
    await join();
    await then(() => room().arrives(ana(), "TR_ana"));
    await then(() => voice.toggleDeafen());
    expect([voice.deafened, voice.muted, voices()[0].muted]).toEqual([true, true, true]);
    // Someone who starts speaking meanwhile isn't heard either.
    await then(() => room().arrives(person("bo"), "TR_bo"));
    expect(voices()[1].muted).toBe(true);
    await then(() => voice.toggleDeafen());
    await wait(250);
    expect([voice.deafened, voice.muted, voices()[0].muted]).toEqual([false, false, false]);
    expect(me().isMicrophoneEnabled).toBe(true);
  });

  it("unmuting lifts deafen: nobody speaks without hearing", async () => {
    await join();
    await then(() => room().arrives(ana(), "TR_ana"));
    await then(() => voice.toggleDeafen());
    await then(() => voice.toggleMute());
    expect([voice.deafened, voice.muted, voices()[0].muted]).toEqual([false, false, false]);
  });

  it("joining with the mic on ends a deafen left from the last call", async () => {
    await then(() => voice.toggleDeafen());
    expect(voice.deafened).toBe(true);
    await join();
    expect([voice.deafened, voice.muted]).toEqual([false, false]);
  });

  it("a browser holding the sound says so, and one tap lets it out", async () => {
    await join();
    await then(() => {
      room().canPlaybackAudio = false;
      room().emit(RoomEvent.AudioPlaybackStatusChanged);
    });
    await then(() => fireEvent.click(screen.getByText("Hear the call")));
    expect(room().startAudio).toHaveBeenCalled();
    await then(() => {
      room().canPlaybackAudio = true;
      room().emit(RoomEvent.AudioPlaybackStatusChanged);
    });
    expect(screen.queryByText("Hear the call")).toBeNull();
  });

  it("a picture is kept ready under its track, and goes when it's taken down", async () => {
    await join();
    const a = ana();
    await then(() => room().arrives(a));
    const t = trackOf(a, "TR_anacam", "camera");
    await then(() => room().emit(RoomEvent.TrackSubscribed, t.track, t.pub, a));
    expect(voice.getVideoElement("TR_anacam")).not.toBeNull();
    expect(voice.tiles[1]).toMatchObject({ hasVideo: true, videoTrackSid: "TR_anacam" });
    a.trackPublications.delete("TR_anacam");
    await then(() => {
      room().emit(RoomEvent.TrackUnsubscribed, t.track, t.pub, a);
      room().emit(RoomEvent.TrackUnpublished, t.pub, a);
    });
    expect(voice.getVideoElement("TR_anacam")).toBeNull();
    expect(voice.tiles[1].hasVideo).toBe(false);
    expect(pictures()).toBe(0);
  });
});

describe("the camera and the screen", () => {
  it("the camera goes on and off, and says why when it won't start", async () => {
    await then(() => voice.toggleCamera());
    await join();
    await then(() => voice.toggleCamera());
    expect(voice.cameraOn).toBe(true);
    expect(voice.getVideoElement("TR_cam")).not.toBeNull();
    await then(() => voice.toggleCamera());
    expect(voice.cameraOn).toBe(false);
    room().camFails = named("NotReadableError");
    await then(() => voice.toggleCamera());
    expect(voice.cameraOn).toBe(false);
    expect(note()).toMatch(/camera is busy in another app/);
  });

  it("a share carries the time it started, and the browser's own Stop ends it", async () => {
    await then(() => voice.toggleScreenShare());
    await join();
    await then(() => voice.toggleScreenShare());
    expect(voice.screenShareOn).toBe(true);
    expect(voice.tiles[0].hasScreenShare).toBe(true);
    expect(voice.tiles[0].screenAt).toBe(Date.now());
    await then(() => room().screen(false));
    expect(voice.screenShareOn).toBe(false);
    expect(voice.tiles[0].hasScreenShare).toBe(false);
    expect(pictures()).toBe(0);
    room().screenFails = named("NotAllowedError", "Permission denied by system");
    await then(() => voice.toggleScreenShare());
    expect(note()).toMatch(/blocking screen sharing/);
  });

  it("the host's stop, and screens kept to the hosts, end a share", async () => {
    await join();
    await then(() => voice.toggleScreenShare());
    await then(() => room().serverMutes("screen_share"));
    expect(voice.screenShareOn).toBe(false);
    expect(me().isScreenShareEnabled).toBe(false);
    await then(() => voice.toggleScreenShare());
    await then(() => {
      room().metadata = JSON.stringify({ screen: "hosts" });
      me().permissions = { canPublish: true, canPublishSources: [1, 2] };
      room().emit(RoomEvent.RoomMetadataChanged);
    });
    expect([voice.screenPolicy, voice.screenAllowed]).toEqual(["hosts", false]);
    expect(voice.screenShareOn).toBe(false);
  });

  it("walking out of the room turns both off and leaves the voice on", async () => {
    await then(() => voice.stopStreams());
    await join();
    await then(() => voice.toggleCamera());
    await then(() => voice.toggleScreenShare());
    await then(() => voice.stopStreams());
    expect([me().isCameraEnabled, me().isScreenShareEnabled]).toEqual([false, false]);
    expect([voice.cameraOn, voice.screenShareOn, voice.muted]).toEqual([false, false, false]);
    expect(me().isMicrophoneEnabled).toBe(true);
  });
});

describe("the same person on two devices", () => {
  const phone = () => person("me~phone001", "Me");

  it("with a mic, this one takes the sound, and never plays the other", async () => {
    FakeRoom.before = (r) => r.remoteParticipants.set("me~phone001", phone());
    await join();
    await wait(2100);
    expect(room().sent.map((s) => [s.to, s.topic, s.data.claim])).toEqual([
      [["me~phone001"], "weered-sound", 1],
      [["me~phone001"], "weered-sound", 1],
    ]);
    const other = room().remoteParticipants.get("me~phone001");
    const t = trackOf(other, "TR_phone", "microphone");
    await then(() => room().emit(RoomEvent.TrackSubscribed, t.track, t.pub, other));
    expect(voices()).toEqual([]);
    expect(voice.tiles).toHaveLength(1);
  });

  it("without one it goes quiet for the other, and hears again when that one leaves", async () => {
    const other = phone();
    FakeRoom.before = (r) => r.remoteParticipants.set(other.identity, other);
    await join("r1", { mic: false });
    expect(voice.soundElsewhere).toBe(true);
    expect(voice.deafened).toBe(true);
    expect(document.body.textContent).toContain("Your sound is on your other device.");
    await then(() => room().leaves(other));
    expect([voice.soundElsewhere, voice.deafened]).toEqual([false, false]);
  });

  it("the other device taking it closes this mic; unmuting here takes it back", async () => {
    const other = phone();
    await join();
    await then(() => room().arrives(other));
    // Nothing else on that line counts: another person, or words we can't read.
    await then(() => room().hears(person("ana"), { claim: 1, at: Date.now() }));
    await then(() => room().hears(other, "not ours"));
    await then(() => room().hears(other, { claim: 1 }, "another-topic"));
    expect(voice.soundElsewhere).toBe(false);
    await then(() => room().hears(other, { claim: 1, at: Date.now() }));
    expect([voice.soundElsewhere, voice.muted, voice.deafened]).toEqual([true, true, true]);
    expect(me().isMicrophoneEnabled).toBe(false);
    await then(() => voice.toggleMute());
    await wait(250);
    expect([voice.soundElsewhere, voice.muted, voice.deafened]).toEqual([false, false, false]);
    expect(room().sent).toHaveLength(1);
    // Theirs was sent first and arrives late: ours, the later one, stands.
    await then(() => room().hears(other, { claim: 1, at: Date.now() - 1000 }));
    expect(voice.soundElsewhere).toBe(false);
  });

  it("a mic that won't open here leaves the sound where it is", async () => {
    const other = phone();
    await join();
    await then(() => room().arrives(other));
    await then(() => room().hears(other, { claim: 1, at: Date.now() }));
    room().micFails = [named("NotReadableError")];
    await then(() => voice.toggleMute());
    expect([voice.soundElsewhere, voice.muted]).toEqual([true, true]);
    expect(room().sent).toHaveLength(0);
    expect(note()).toMatch(/microphone is busy in another app/);
  });

  it("the sound comes back with the mic as it was", async () => {
    const other = phone();
    await join();
    await then(() => room().arrives(other));
    await then(() => room().hears(other, { claim: 1, at: Date.now() }));
    await then(() => room().leaves(other));
    await wait(250);
    expect([voice.soundElsewhere, voice.muted, voice.deafened]).toEqual([false, false, false]);
    expect(me().isMicrophoneEnabled).toBe(true);
  });
});

describe("push to talk", () => {
  const hold = (on: boolean, o: object = { code: "KeyV" }, at: Element | Window = window) =>
    then(() => (on ? fireEvent.keyDown(at, o) : fireEvent.keyUp(at, o)));
  const isOpen = () => me().isMicrophoneEnabled;

  it("the mic opens while the key is held, and a moment after", async () => {
    await then(() => voice.setPtt({ on: true, code: "KeyV", label: "V" }));
    await join();
    expect(isOpen()).toBe(false);
    expect(voice.muted).toBe(false);
    await hold(true);
    expect([isOpen(), voice.talking]).toEqual([true, true]);
    await hold(false);
    expect(isOpen()).toBe(true);
    await wait(160);
    expect([isOpen(), voice.talking]).toEqual([false, false]);
    // Another key, or the same one in a text box, is only typing.
    await hold(true, { code: "KeyB" });
    const box = document.body.appendChild(document.createElement("input"));
    await hold(true, { code: "KeyV" }, box);
    expect(isOpen()).toBe(false);
    // Leaving the page with the key down closes it.
    await hold(true);
    await then(() => fireEvent.blur(window));
    expect(isOpen()).toBe(false);
    // Off again: an open mic, as for everyone.
    await then(() => voice.setPtt({ on: false, code: "KeyV", label: "V" }));
    expect(isOpen()).toBe(true);
  });

  it("a mouse's side button does the same, and the browser doesn't go back", async () => {
    await then(() => voice.setPtt({ on: true, code: "Mouse4", label: "Mouse 4" }));
    await join();
    let stayed = true;
    await then(() => (stayed = fireEvent.mouseDown(window, { button: 3 })));
    expect(stayed).toBe(false);
    expect(isOpen()).toBe(true);
    await then(() => fireEvent.mouseUp(window, { button: 3 }));
    await wait(160);
    expect(isOpen()).toBe(false);
  });

  it("muted stays muted whatever is pressed", async () => {
    await then(() => voice.setPtt({ on: true, code: "KeyV", label: "V" }));
    await join();
    await then(() => voice.toggleMute());
    await hold(true);
    expect(isOpen()).toBe(false);
  });
});

describe("the end of a call", () => {
  it("leaving clears it all away", async () => {
    await join();
    await then(() => room().arrives(person("ana"), "TR_ana"));
    await then(() => voice.toggleCamera());
    await then(() => voice.disconnect());
    expect(room().state).toBe("over");
    expect([voice.connState, voice.activeRoomId, voice.tiles]).toEqual(["idle", null, []]);
    expect([voices().length, pictures()]).toEqual([0, 0]);
    expect(voice.getRoom()).toBeNull();
    // Buttons pressed a moment late do nothing.
    await then(() => voice.toggleMute());
    await then(() => voice.retry());
    expect(FakeRoom.all).toHaveLength(1);
  });

  it("closed by the server, the page says it's over", async () => {
    await join();
    await then(() => room().arrives(person("ana"), "TR_ana"));
    await then(() => room().disconnect());
    expect([voice.connState, voice.activeRoomId, voices().length]).toEqual(["idle", null, 0]);
  });

  it("someone banned from the site is out of their call too", async () => {
    await join();
    await then(() => window.dispatchEvent(new Event("weered:staff:banned")));
    expect(voice.connState).toBe("idle");
    expect(room().state).toBe("over");
  });
});

it("only works inside its provider", () => {
  const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
  cleanup();
  expect(() => render(<Peek />)).toThrow("useVoice must be used within VoiceProvider");
  quiet.mockRestore();
});
