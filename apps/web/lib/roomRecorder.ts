"use client";

// A meeting recorded in the host's own browser (Reply All). The call's audio
// already plays here; this mixes every voice in it (and the screen, if the host
// picks one) into one file on this computer. Nothing is uploaded: the file is
// the host's, to save or share (components/room/ RoomRecording.tsx). Each voice
// is also kept on its own, so a transcript can say who spoke.
import { Room, RoomEvent, Track, type Participant, type RemoteTrack } from "livekit-client";

export type Voice = { identity: string; name: string; startMs: number; blob: Blob };
export type Recording = {
  file: Blob;
  ext: "webm";
  kind: "audio" | "video";
  startedAt: number;
  durationMs: number;
  voices: Voice[];
};

const VIDEO_TYPES = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
const AUDIO_TYPES = ["audio/webm;codecs=opus", "audio/webm"];

function pick(types: string[]): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  return types.find((t) => MediaRecorder.isTypeSupported(t));
}

/** Whether this browser can record a meeting at all. */
export function canRecordHere(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof MediaRecorder !== "undefined" &&
    typeof AudioContext !== "undefined" &&
    !!pick(AUDIO_TYPES)
  );
}

type Source = {
  identity: string;
  name: string;
  node: MediaStreamAudioSourceNode;
  rec: MediaRecorder | null;
  chunks: Blob[];
  startMs: number;
  done: Promise<void>;
};

export class RoomRecorder {
  private room: Room;
  private ctx: AudioContext | null = null;
  private dest: MediaStreamAudioDestinationNode | null = null;
  /** Everyone's voices meet here, held below full scale so two people
   *  talking at once don't clip. */
  private bus: AudioNode | null = null;
  private main: MediaRecorder | null = null;
  private mainChunks: Blob[] = [];
  private mainDone: Promise<void> = Promise.resolve();
  private display: MediaStream | null = null;
  private sources = new Map<string, Source>();
  private finished: Source[] = [];
  private t0 = 0;
  private off: (() => void)[] = [];
  kind: "audio" | "video" = "audio";
  /** Called when the recording ends on its own (the call or the shared screen ended). */
  onEnded: (() => void) | null = null;

  constructor(room: Room) {
    this.room = room;
  }

  /** Start. `screen` asks the host to pick a screen or tab to record too. */
  async start(screen: boolean): Promise<void> {
    if (screen) {
      // Asked first, while the click still counts as the host's own.
      this.display = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 15 },
        audio: false,
        // Offer this tab first: it shows the room's tiles and shared screen.
        ...({ preferCurrentTab: true, selfBrowserSurface: "include" } as any),
      });
      this.kind = "video";
      this.display.getVideoTracks()[0]?.addEventListener("ended", () => this.onEnded?.());
    }
    this.ctx = new AudioContext();
    if (this.ctx.state === "suspended") await this.ctx.resume().catch(() => {});
    this.dest = this.ctx.createMediaStreamDestination();
    const limit = this.ctx.createDynamicsCompressor();
    limit.threshold.value = -6;
    limit.knee.value = 6;
    limit.ratio.value = 12;
    limit.attack.value = 0.003;
    limit.release.value = 0.25;
    limit.connect(this.dest);
    this.bus = limit;
    this.t0 = performance.now();

    const tracks = [
      ...(this.display ? this.display.getVideoTracks() : []),
      ...this.dest.stream.getAudioTracks(),
    ];
    const mimeType = pick(this.display ? VIDEO_TYPES : AUDIO_TYPES);
    this.main = new MediaRecorder(new MediaStream(tracks), {
      ...(mimeType ? { mimeType } : {}),
      audioBitsPerSecond: 96_000,
      ...(this.display ? { videoBitsPerSecond: 1_500_000 } : {}),
    });
    this.mainDone = new Promise((res) =>
      this.main!.addEventListener("stop", () => res(), { once: true }),
    );
    this.main.addEventListener("dataavailable", (e) => e.data.size && this.mainChunks.push(e.data));
    this.main.start(1000);

    // Everyone's voice now, and whoever speaks up later.
    const all: Participant[] = [
      this.room.localParticipant,
      ...this.room.remoteParticipants.values(),
    ];
    for (const p of all) {
      for (const pub of p.audioTrackPublications.values()) {
        if (pub.track && pub.source !== Track.Source.ScreenShareAudio)
          this.add(pub.track.mediaStreamTrack, p);
      }
    }
    const sub = (track: RemoteTrack, _pub: unknown, p: Participant) => {
      if (track.kind === Track.Kind.Audio) this.add(track.mediaStreamTrack, p);
    };
    const unsub = (track: RemoteTrack) => {
      if (track.kind === Track.Kind.Audio) this.remove(track.mediaStreamTrack.id);
    };
    const mine = () => this.followMine();
    const gone = () => this.onEnded?.();
    this.room.on(RoomEvent.TrackSubscribed, sub);
    this.room.on(RoomEvent.TrackUnsubscribed, unsub);
    this.room.on(RoomEvent.LocalTrackPublished, mine);
    this.room.on(RoomEvent.Disconnected, gone);
    const watch = setInterval(mine, 400);
    this.off.push(
      () => this.room.off(RoomEvent.TrackSubscribed, sub),
      () => this.room.off(RoomEvent.TrackUnsubscribed, unsub),
      () => this.room.off(RoomEvent.LocalTrackPublished, mine),
      () => this.room.off(RoomEvent.Disconnected, gone),
      () => clearInterval(watch),
    );
  }

  /**
   * The host's own microphone, whichever it is now. Picking another one, a
   * headset running flat or a voice effect puts a new microphone behind the same
   * track, with no event the room passes on: the recording stayed on the old one
   * and lost the host from there on (2027-01-01).
   */
  private followMine() {
    const me = this.room.localParticipant;
    const now = new Map<string, MediaStreamTrack>();
    for (const pub of me.audioTrackPublications.values()) {
      const t = pub.source === Track.Source.ScreenShareAudio ? null : pub.track?.mediaStreamTrack;
      if (t) now.set(t.id, t);
    }
    for (const [id, s] of this.sources)
      if (s.identity === me.identity && !now.has(id)) this.remove(id);
    for (const t of now.values()) this.add(t, me);
  }

  /** How long it has run, in ms. */
  elapsed(): number {
    return this.t0 ? performance.now() - this.t0 : 0;
  }

  private add(track: MediaStreamTrack | undefined, p: Participant) {
    if (!track || !this.ctx || !this.bus || this.sources.has(track.id)) return;
    const stream = new MediaStream([track]);
    const node = this.ctx.createMediaStreamSource(stream);
    node.connect(this.bus);
    const type = pick(AUDIO_TYPES);
    let rec: MediaRecorder | null = null;
    const chunks: Blob[] = [];
    let done: Promise<void> = Promise.resolve();
    try {
      rec = new MediaRecorder(stream, {
        ...(type ? { mimeType: type } : {}),
        audioBitsPerSecond: 32_000,
      });
      done = new Promise((res) => rec!.addEventListener("stop", () => res(), { once: true }));
      rec.addEventListener("dataavailable", (e) => e.data.size && chunks.push(e.data));
      rec.start(1000);
    } catch {
      rec = null;
    }
    this.sources.set(track.id, {
      identity: p.identity,
      name: p.name || p.identity,
      node,
      rec,
      chunks,
      startMs: this.elapsed(),
      done,
    });
  }

  private remove(trackId: string) {
    const s = this.sources.get(trackId);
    if (!s) return;
    this.sources.delete(trackId);
    try {
      s.node.disconnect();
    } catch {}
    if (s.rec && s.rec.state !== "inactive") s.rec.stop();
    this.finished.push(s);
  }

  /** Stop, and hand back the file and each voice. */
  async stop(): Promise<Recording> {
    const durationMs = this.elapsed();
    for (const f of this.off.splice(0)) f();
    for (const id of [...this.sources.keys()]) this.remove(id);
    if (this.main && this.main.state !== "inactive") this.main.stop();
    await Promise.all([this.mainDone, ...this.finished.map((s) => s.done)]);
    for (const t of this.display?.getTracks() || []) t.stop();
    await this.ctx?.close().catch(() => {});
    const type = this.main?.mimeType || (this.kind === "video" ? "video/webm" : "audio/webm");
    const voices: Voice[] = this.finished
      .filter((s) => s.chunks.length)
      .map((s) => ({
        identity: s.identity,
        name: s.name,
        startMs: s.startMs,
        blob: new Blob(s.chunks, { type: s.rec?.mimeType || "audio/webm" }),
      }));
    return {
      file: new Blob(this.mainChunks, { type }),
      ext: "webm",
      kind: this.kind,
      startedAt: Date.now() - durationMs,
      durationMs,
      voices,
    };
  }
}

// ---- What the room knows: whether someone is recording, kept for the
// voice connect to ask before a newcomer's microphone opens.

export type RecState = {
  roomId: string;
  on: boolean;
  byId?: string;
  byName?: string;
  since?: number;
};
let current: RecState | null = null;
let asker: ((s: RecState) => Promise<boolean>) | null = null;
let askRoom: (() => void) | null = null;
const waiting: (() => void)[] = [];

export function setRecState(s: RecState | null) {
  current = s;
  if (s) for (const f of waiting.splice(0)) f();
}
/** Who asks a newcomer, and how to ask the room what's being recorded. */
export function setRecAsker(
  fn: ((s: RecState) => Promise<boolean>) | null,
  room: (() => void) | null = null,
) {
  asker = fn;
  askRoom = room;
}

/** How long to wait for a room to say whether it's being recorded. */
export const REC_WAIT_MS = 4000;

/** Someone quick to press Join got in before the room had said anything, so
 *  they were never asked (2026-12-26): hold their microphone until it has. */
async function roomHasSaid(roomId: string): Promise<void> {
  if (!askRoom || current?.roomId === roomId) return;
  const ask = askRoom;
  const again = setInterval(ask, 1000);
  await new Promise<void>((done) => {
    const late = setTimeout(done, REC_WAIT_MS);
    waiting.push(() => {
      clearTimeout(late);
      done();
    });
    ask();
  });
  clearInterval(again);
}

/** Before joining a call: if someone else is recording this room, ask first.
 *  True to go ahead. Anywhere nothing is being recorded, at once. */
export async function recordingConsent(roomId: string, meId?: string | null): Promise<boolean> {
  await roomHasSaid(roomId);
  const s = current;
  if (!s || !s.on || s.roomId !== roomId || (meId && s.byId === meId) || !asker) return true;
  return asker(s);
}

/** A file name a person would recognise later. */
export function recordingName(roomName: string, startedAt: number, ext: string): string {
  const d = new Date(startedAt);
  const pad = (n: number) => String(n).padStart(2, "0");
  const when = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}${pad(d.getMinutes())}`;
  const room = (roomName || "Meeting")
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  return `Reply All - ${room} - ${when}.${ext}`;
}
