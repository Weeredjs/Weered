import { vi } from "vitest";

// A call with no voice server: what our pages ask of livekit-client's Room, and
// what the server would tell them, in the order the real one does it. The names
// of its events and sources are the library's own words.
type Handler = (...a: any[]) => void;
export const named = (name: string, message = name) => Object.assign(new Error(message), { name });

/** Someone in the call. */
export function person(identity: string, name = identity, more: object = {}) {
  return {
    sid: `PA_${identity}`,
    identity,
    name,
    isSpeaking: false,
    trackPublications: new Map<string, any>(),
    ...more,
  } as any;
}

/** A track of theirs, as it's listed and as it arrives. */
export function trackOf(who: any, sid: string, source: string, more: object = {}) {
  const kind = source === "microphone" ? "audio" : "video";
  const track = { sid, kind, attach: () => document.createElement(kind) };
  const pub = { trackSid: sid, kind, source, trackName: "", isMuted: false, track, ...more };
  who.trackPublications.set(sid, pub);
  return { track, pub };
}

export class FakeRoom {
  /** Every call this page started, oldest first. */
  static all: FakeRoom[] = [];
  /** Runs on each new one, before anything is asked of it. */
  static before: (r: FakeRoom) => void = () => {};
  static get last() {
    return FakeRoom.all[FakeRoom.all.length - 1];
  }

  handlers = new Map<string, Set<Handler>>();
  state = "disconnected";
  metadata = "";
  canPlaybackAudio = true;
  remoteParticipants = new Map<string, any>();
  /** Why the mic, camera or screen won't start: thrown the next time it's asked. */
  micFails: Error[] = [];
  camFails: Error | null = null;
  screenFails: Error | null = null;
  /** What this page told the other devices in the call. */
  sent: { to: string[]; topic: string; data: any }[] = [];
  micLabel = "Default - Laptop microphone";
  micDevice = "default";
  startAudio = vi.fn(async () => {});
  connect = vi.fn(async (_url: string, _token: string) => {
    this.state = "connected";
  });
  disconnect = vi.fn(async () => {
    if (this.state === "over") return;
    this.state = "over";
    this.emit("disconnected");
  });
  switchActiveDevice = vi.fn(async (_kind: string, id: string, _exact?: boolean) => {
    this.micDevice = id;
    return true;
  });
  localParticipant: any;

  constructor(readonly options: any) {
    const me = person("me~laptop01", "Me", {
      permissions: { canPublish: true, canPublishSources: [] },
      isMicrophoneEnabled: false,
      isCameraEnabled: false,
      isScreenShareEnabled: false,
      getTrackPublication: (source: string) =>
        [...me.trackPublications.values()].find((p: any) => p.source === source),
      setMicrophoneEnabled: vi.fn((on: boolean) => this.mic(on)),
      setCameraEnabled: vi.fn((on: boolean) => this.camera(on)),
      setScreenShareEnabled: vi.fn((on: boolean, _o?: object, as?: { name: string }) =>
        this.screen(on, as?.name),
      ),
      publishData: vi.fn(async (bytes: Uint8Array, o: any) => {
        const data = JSON.parse(new TextDecoder().decode(bytes));
        this.sent.push({ to: o.destinationIdentities, topic: o.topic, data });
      }),
    });
    this.localParticipant = me;
    FakeRoom.all.push(this);
    FakeRoom.before(this);
  }

  on(e: string, f: Handler) {
    if (!this.handlers.has(e)) this.handlers.set(e, new Set());
    this.handlers.get(e)!.add(f);
    return this;
  }
  off(e: string, f: Handler) {
    this.handlers.get(e)?.delete(f);
    return this;
  }
  emit(e: string, ...a: any[]) {
    for (const f of [...(this.handlers.get(e) || [])]) f(...a);
  }

  async mic(on: boolean) {
    const me = this.localParticipant;
    const had = me.getTrackPublication("microphone");
    if (on) {
      const why = this.micFails.shift();
      if (why) throw why;
      const pub =
        had ||
        trackOf(me, "TR_mic", "microphone", {
          track: {
            sid: "TR_mic",
            kind: "audio",
            mediaStreamTrack: {
              label: this.micLabel,
              getSettings: () => ({ deviceId: this.micDevice }),
            },
            setAudioContext: vi.fn(async () => {}),
            setProcessor: vi.fn(async () => {}),
            stopProcessor: vi.fn(async () => {}),
          },
        }).pub;
      pub.isMuted = false;
      me.isMicrophoneEnabled = true;
      if (had) this.emit("trackUnmuted", pub, me);
      return pub;
    }
    me.isMicrophoneEnabled = false;
    if (had) {
      had.isMuted = true;
      this.emit("trackMuted", had, me);
    }
  }

  async camera(on: boolean) {
    const me = this.localParticipant;
    const had = me.getTrackPublication("camera");
    if (on) {
      if (this.camFails) throw this.camFails;
      me.isCameraEnabled = true;
      if (had) had.isMuted = false;
      const pub = had || trackOf(me, "TR_cam", "camera").pub;
      this.emit(had ? "trackUnmuted" : "localTrackPublished", pub, me);
      return pub;
    }
    me.isCameraEnabled = false;
    if (had) {
      had.isMuted = true;
      this.emit("trackMuted", had, me);
    }
  }

  async screen(on: boolean, name = "") {
    const me = this.localParticipant;
    if (on) {
      if (this.screenFails) throw this.screenFails;
      me.isScreenShareEnabled = true;
      const { pub } = trackOf(me, "TR_screen", "screen_share", { trackName: name });
      this.emit("localTrackPublished", pub, me);
      return pub;
    }
    me.isScreenShareEnabled = false;
    const pub = me.getTrackPublication("screen_share");
    if (!pub) return;
    me.trackPublications.delete("TR_screen");
    this.emit("localTrackUnpublished", pub, me);
  }

  /** The voice server closes this person's mic, camera or screen. */
  serverMutes(source: string) {
    const me = this.localParticipant;
    const pub = me.getTrackPublication(source);
    pub.isMuted = true;
    if (source === "microphone") me.isMicrophoneEnabled = false;
    this.emit("trackMuted", pub, me);
  }

  /** Someone comes in; `mic` is the voice they arrive with. */
  arrives(who: any, mic?: string) {
    this.remoteParticipants.set(who.identity, who);
    this.emit("participantConnected", who);
    if (!mic) return;
    const t = trackOf(who, mic, "microphone");
    this.emit("trackSubscribed", t.track, t.pub, who);
  }
  leaves(who: any) {
    this.remoteParticipants.delete(who.identity);
    this.emit("participantDisconnected", who);
  }
  /** Another device of theirs says something on the call's data line. */
  hears(from: any, data: unknown, topic = "weered-sound") {
    const bytes = new TextEncoder().encode(typeof data === "string" ? data : JSON.stringify(data));
    this.emit("dataReceived", bytes, from, 0, topic);
  }
}
