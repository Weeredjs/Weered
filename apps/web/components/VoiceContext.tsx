"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Room, RoomEvent, Track, TrackPublication, type LocalAudioTrack } from "livekit-client";
import { VOICE_FX_KEY, savedVoiceFx, voiceFxProcessor, type VoiceFx } from "../lib/voiceFx";
import { streamSettings } from "../lib/streamQuality";
import { recordingConsent } from "../lib/roomRecorder";
import {
  deviceCanShare,
  permitsScreen,
  screenPolicyOf,
  screenStartedAt,
  screenTrackName,
  userOfIdentity,
  type ScreenPolicy,
} from "../lib/screenShare";
import {
  SOUND_TOPIC,
  callDeviceId,
  foldDevices,
  isTwin,
  soundOnJoin,
  soundOnTwinLeft,
} from "../lib/callDevices";
import {
  DEFAULT_PTT,
  isTypingTarget,
  readPtt,
  readVolumes,
  writePtt,
  writeVolume,
  type Ptt,
} from "../lib/voicePrefs";
import { mediaHelp, shareHelp } from "../lib/mediaHelp";
import { keepMic, openMic, otherMicNote, savedMic, switchMic } from "../lib/callMic";
import { CallRefused, callTrouble } from "../lib/callTrouble";
import { watchCamera, type CameraWatch } from "../lib/cameraBack";
import CallNote from "./CallNote";

const API = process.env.NEXT_PUBLIC_API_BASE || "http://127.0.0.1:4000";

export type VoiceConnState = "idle" | "connecting" | "connected" | "error";

export interface ParticipantTile {
  sid: string;
  identity: string;
  name: string;
  isSpeaking: boolean;
  isMuted: boolean;
  isLocal: boolean;
  hasVideo: boolean;
  hasScreenShare: boolean;
  videoTrackSid: string | null;
  screenTrackSid: string | null;
  /** When their share started (lib/screenShare.ts); 0 if unknown. */
  screenAt: number;
}

interface VoiceContextValue {
  connState: VoiceConnState;
  activeRoomId: string | null;
  tiles: ParticipantTile[];
  muted: boolean;
  deafened: boolean;
  cameraOn: boolean;
  screenShareOn: boolean;
  /** May this person share a screen in this call? (The host may keep it to the hosts.) */
  screenAllowed: boolean;
  /** The call's screen rule, as the voice server holds it. */
  screenPolicy: ScreenPolicy;
  /** Can this browser share a screen at all? Phones can't. */
  screenSupported: boolean;
  /** You're in the call on another device too, and that one has the sound. */
  soundElsewhere: boolean;
  /** Why this device's mic or camera didn't start, for the person (lib/mediaHelp.ts). */
  deviceNote: string;
  clearDeviceNote: () => void;
  /** Why the call didn't start, while connState is "error" (lib/callTrouble.ts). */
  errorMsg: string;
  mics: { deviceId: string; label: string }[];
  micId: string | null;
  inputLevel: number;
  connect: (roomId: string, opts?: { mic?: boolean }) => Promise<void>;
  /** A call that didn't start, again, with the mic on or off as first asked. */
  retry: () => void;
  disconnect: () => void;
  toggleMute: () => void;
  toggleDeafen: () => void;
  toggleCamera: () => void;
  toggleScreenShare: () => void;
  /** Camera and screen share off, the voice left on (lib/callStaysHere.ts). */
  stopStreams: () => void;
  setMic: (deviceId: string) => Promise<void>;
  refreshMics: () => Promise<void>;
  getVideoElement: (trackSid: string) => HTMLVideoElement | null;
  /** The voice effect everyone hears (lib/voiceFx.ts); kept on this device. */
  voiceFx: VoiceFx;
  setVoiceFx: (fx: VoiceFx) => void;
  /** How loud each person is to you, by identity (lib/voicePrefs.ts); 1 is full. */
  volumes: Record<string, number>;
  setVolume: (identity: string, v: number) => void;
  /** Push to talk, and whether its key is held right now. */
  ptt: Ptt;
  setPtt: (p: Ptt) => void;
  talking: boolean;
  /** The live call itself, for recording it on this computer (lib/roomRecorder.ts). */
  getRoom: () => Room | null;
}

const VoiceContext = createContext<VoiceContextValue | null>(null);

/** The same person on another device in this call (lib/callDevices.ts). */
const twinsOf = (room: Room) =>
  [...room.remoteParticipants.values()].filter((p) =>
    isTwin(room.localParticipant.identity, p.identity),
  );

export function VoiceProvider({ children }: { children: React.ReactNode }) {
  const roomRef = useRef<Room | null>(null);
  /** Brings the camera back after the phone was locked (lib/cameraBack.ts). */
  const camRef = useRef<CameraWatch | null>(null);
  /** Counts each connect and hang-up: a connect still on its way when another
   *  starts, or when you hang up, stands down instead of going live unseen. */
  const callSeqRef = useRef(0);
  /** What the last connect was asked for, so a retry asks for the same. */
  const askedRef = useRef<{ mic?: boolean }>({});
  /** This call's cam and screen-share quality, from its voice pass (lib/streamQuality.ts). */
  const qualityRef = useRef(streamSettings("standard"));
  const audioRefs = useRef<Map<string, HTMLAudioElement>>(new Map());
  const videoRefs = useRef<Map<string, HTMLVideoElement>>(new Map());

  const [connState, setConnState] = useState<VoiceConnState>("idle");
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [tiles, setTiles] = useState<ParticipantTile[]>([]);
  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const deafenedRef = useRef(false);
  const mutedBeforeDeafenRef = useRef(false);
  const mutedRef = useRef(false);
  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);
  // In the call on another device too (lib/callDevices.ts): only one of them
  // carries the sound. This one went quiet (deafened, mic off) for the other.
  const [soundElsewhere, setSoundElsewhere] = useState(false);
  const soundAwayRef = useRef(false);

  // Per-person volume and push to talk, kept on this device (lib/voicePrefs.ts).
  const [volumes, setVolumes] = useState<Record<string, number>>({});
  const volumesRef = useRef<Record<string, number>>({});
  /** Which person each remote audio track belongs to. */
  const ownerRef = useRef<Map<string, string>>(new Map());
  const [ptt, setPttState] = useState<Ptt>(DEFAULT_PTT);
  const pttRef = useRef<Ptt>(DEFAULT_PTT);
  const heldRef = useRef(false);
  const [talking, setTalking] = useState(false);
  useEffect(() => {
    const v = readVolumes();
    volumesRef.current = v;
    setVolumes(v);
    const p = readPtt();
    pttRef.current = p;
    setPttState(p);
  }, []);
  /** With push to talk on, the mic opens only while its key is held. */
  const pttAllows = () => !pttRef.current.on || heldRef.current;
  const [cameraOn, setCameraOn] = useState(false);
  const [screenShareOn, setScreenShareOn] = useState(false);
  const [screenAllowed, setScreenAllowed] = useState(true);
  const [screenPolicy, setScreenPolicy] = useState<ScreenPolicy>("all");
  const [screenSupported, setScreenSupported] = useState(true);
  useEffect(() => setScreenSupported(deviceCanShare()), []);
  const [errorMsg, setErrorMsg] = useState("");
  // A mic or camera that wouldn't start said so only in the console: a client's
  // camera never came on in a 12-21 meeting and their page gave no reason.
  const [deviceNote, setDeviceNote] = useState("");
  const noteFor = (kind: "mic" | "cam", e: any) =>
    setDeviceNote(mediaHelp(kind, String(e?.name || ""), String(e?.message || "")));
  // The browser is holding the call's sound until the page is tapped. It says so
  // when the first voice arrives, which is after the call connects.
  const [soundHeld, setSoundHeld] = useState(false);
  const [mics, setMics] = useState<{ deviceId: string; label: string }[]>([]);
  const [micId, setMicId] = useState<string | null>(null);
  const [inputLevel, setInputLevel] = useState(0);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const meterRafRef = useRef<number | null>(null);

  // Voice effect: a LiveKit audio processor on the mic track, run in its own
  // AudioContext (the level meter's closes whenever the meter restarts).
  const [voiceFx, setVoiceFxState] = useState<VoiceFx>("off");
  const voiceFxRef = useRef<VoiceFx>("off");
  const fxCtxRef = useRef<AudioContext | null>(null);
  useEffect(() => {
    const fx = savedVoiceFx();
    voiceFxRef.current = fx;
    setVoiceFxState(fx);
  }, []);
  const applyVoiceFx = useCallback(async (room: Room, fx: VoiceFx) => {
    const track = room.localParticipant.getTrackPublication(Track.Source.Microphone)?.track as
      LocalAudioTrack | undefined;
    if (!track) return;
    try {
      if (fx === "off") {
        await track.stopProcessor();
        return;
      }
      if (!fxCtxRef.current || fxCtxRef.current.state === "closed") {
        const AC = window.AudioContext || (window as any).webkitAudioContext;
        if (!AC) return;
        fxCtxRef.current = new AC();
      }
      await track.setAudioContext(fxCtxRef.current);
      await track.setProcessor(voiceFxProcessor(fx));
    } catch (e: any) {
      console.warn("voice effect failed:", e?.message);
    }
  }, []);
  const setVoiceFx = useCallback(
    (fx: VoiceFx) => {
      voiceFxRef.current = fx;
      setVoiceFxState(fx);
      try {
        localStorage.setItem(VOICE_FX_KEY, fx);
      } catch {}
      const room = roomRef.current;
      if (room) void applyVoiceFx(room, fx);
    },
    [applyVoiceFx],
  );

  const stopLevelMeter = useCallback(() => {
    if (meterRafRef.current != null) {
      cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    try {
      void audioCtxRef.current?.close();
    } catch {}
    audioCtxRef.current = null;
    setInputLevel(0);
  }, []);

  const startLevelMeter = useCallback(
    (room: Room) => {
      try {
        stopLevelMeter();
        const pub = room.localParticipant.getTrackPublication(Track.Source.Microphone);
        const mst = (pub?.track as any)?.mediaStreamTrack as MediaStreamTrack | undefined;
        if (!mst) return;
        const AC = window.AudioContext || (window as any).webkitAudioContext;
        if (!AC) return;
        const ctx: AudioContext = new AC();
        audioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(new MediaStream([mst]));
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) {
            const v = (data[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / data.length);
          setInputLevel(Math.min(1, rms * 3.2));
          meterRafRef.current = requestAnimationFrame(tick);
        };
        tick();
      } catch {}
    },
    [stopLevelMeter],
  );

  const refreshMics = useCallback(async () => {
    try {
      const devs = await navigator.mediaDevices.enumerateDevices();
      const ins = devs
        .filter((d) => d.kind === "audioinput")
        .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Microphone ${i + 1}` }));
      setMics(ins);
      const room = roomRef.current;
      const active = room
        ? (
            room.localParticipant.getTrackPublication(Track.Source.Microphone)?.track as any
          )?.mediaStreamTrack?.getSettings?.()?.deviceId
        : null;
      if (active) setMicId(active);
    } catch {}
  }, []);

  /** This page is closing its own mic right now: anything else that mutes it is
   *  the room's host. */
  const closingRef = useRef(0);

  /** Opens or closes the mic, and says whether it's open. One that won't open
   *  says why and shows muted, which is the truth. */
  const micTo = useCallback(
    async (room: Room, on: boolean): Promise<boolean> => {
      if (!on) {
        closingRef.current++;
        await room.localParticipant.setMicrophoneEnabled(false).catch(() => {});
        closingRef.current--;
        return false;
      }
      try {
        const theirs = await openMic(room);
        if (roomRef.current !== room) return false;
        micOpenRef.current = true;
        if (!theirs) {
          setDeviceNote(otherMicNote(room));
          void refreshMics();
        }
        return true;
      } catch (e: any) {
        if (roomRef.current !== room) return false;
        console.warn("Mic unavailable:", e?.message);
        noteFor("mic", e);
        mutedRef.current = true;
        setMuted(true);
        stopLevelMeter();
        return false;
      }
    },
    [refreshMics, stopLevelMeter],
  );

  const rebuildTiles = useCallback((room: Room) => {
    const next: ParticipantTile[] = [];
    const addP = (p: any, isLocal: boolean) => {
      if (!p) return;
      let hasVideo = false;
      let hasScreenShare = false;
      let videoTrackSid: string | null = null;
      let screenTrackSid: string | null = null;
      let screenAt = 0;

      const pubs = [...(p.trackPublications?.values() || [])] as TrackPublication[];
      for (const pub of pubs) {
        if (pub.kind === Track.Kind.Video) {
          const sid = (pub as any).track?.sid || pub.trackSid || null;
          if (pub.source === Track.Source.Camera) {
            hasVideo = !pub.isMuted;
            videoTrackSid = sid;
          } else if (pub.source === Track.Source.ScreenShare) {
            hasScreenShare = !pub.isMuted;
            screenTrackSid = sid;
            screenAt = screenStartedAt(pub.trackName);
          }
        }
      }

      next.push({
        sid: p.sid,
        identity: p.identity,
        name: p.name || p.identity,
        isSpeaking: p.isSpeaking,
        isMuted: isLocal
          ? !p.isMicrophoneEnabled
          : pubs
              .filter((pub: any) => pub.kind === Track.Kind.Audio)
              .every((pub: any) => pub.isMuted),
        isLocal,
        hasVideo,
        hasScreenShare,
        videoTrackSid,
        screenTrackSid,
        screenAt,
      });
    };
    addP(room.localParticipant, true);
    room.remoteParticipants.forEach((p) => addP(p, false));
    setTiles(foldDevices(next));
  }, []);

  /** When this device last took the sound, and the room it went quiet in. */
  const lastClaimRef = useRef(0);
  const soundRoomRef = useRef<string | null>(null);
  /** The other device this one went quiet for ("" when unknown). */
  const soundHolderRef = useRef("");
  /** This device's mic opened in this call: only then may it take the sound. */
  const micOpenRef = useRef(false);

  /** Take the sound from this person's other devices: they go quiet. */
  const claimSound = useCallback((room: Room) => {
    const to = twinsOf(room).map((p) => p.identity);
    if (!to.length) return;
    const at = Date.now();
    lastClaimRef.current = at;
    void room.localParticipant
      .publishData(new TextEncoder().encode(JSON.stringify({ claim: 1, at })), {
        reliable: true,
        topic: SOUND_TOPIC,
        destinationIdentities: to,
      })
      .catch(() => {});
  }, []);

  /** Another device of theirs took the sound: this one goes quiet. */
  const goQuiet = useCallback(
    (room: Room) => {
      if (soundAwayRef.current || deafenedRef.current) return;
      mutedBeforeDeafenRef.current = mutedRef.current;
      deafenedRef.current = true;
      setDeafened(true);
      audioRefs.current.forEach((el) => {
        el.muted = true;
      });
      // The mic itself is asked, not the button: one open while the button said
      // Muted stayed open here, and the call heard both devices.
      if (!mutedRef.current || room.localParticipant.isMicrophoneEnabled) {
        void micTo(room, false);
        mutedRef.current = true;
        setMuted(true);
        stopLevelMeter();
      }
      soundAwayRef.current = true;
      setSoundElsewhere(true);
      rebuildTiles(room);
    },
    [rebuildTiles, stopLevelMeter, micTo],
  );

  /** Their other device left, or this call ended: hear and speak here as before. */
  const soundBack = useCallback(
    (room: Room | null) => {
      if (!soundAwayRef.current) return;
      soundAwayRef.current = false;
      soundRoomRef.current = null;
      soundHolderRef.current = "";
      setSoundElsewhere(false);
      deafenedRef.current = false;
      setDeafened(false);
      audioRefs.current.forEach((el) => {
        el.muted = false;
      });
      if (mutedBeforeDeafenRef.current) return;
      mutedRef.current = false;
      setMuted(false);
      if (!room) return;
      void micTo(room, pttAllows());
      setTimeout(() => startLevelMeter(room), 200);
      rebuildTiles(room);
    },
    [rebuildTiles, startLevelMeter, micTo],
  );
  /** This device takes the sound back by hand (unmute or undeafen). */
  const takeSound = useCallback(
    (room: Room) => {
      if (!soundAwayRef.current) return;
      soundAwayRef.current = false;
      soundRoomRef.current = null;
      soundHolderRef.current = "";
      setSoundElsewhere(false);
      claimSound(room);
    },
    [claimSound],
  );

  const connect = useCallback(
    async (roomId: string, opts?: { mic?: boolean }) => {
      const enableMic = opts?.mic !== false;
      if (connState === "connected" && activeRoomId === roomId && roomRef.current) return;
      askedRef.current = opts || {};
      const seq = ++callSeqRef.current;
      const stale = () => seq !== callSeqRef.current;
      // Someone is recording this room: they're told, and choose, before any
      // microphone or camera of theirs opens (lib/roomRecorder.ts).
      if (!(await recordingConsent(roomId))) return;
      if (stale()) return;
      // Quiet for another device in a different call: that's over.
      if (soundAwayRef.current && soundRoomRef.current !== roomId) soundBack(null);
      if (roomRef.current) {
        void roomRef.current.disconnect();
        roomRef.current = null;
        audioRefs.current.forEach((el) => el.remove());
        audioRefs.current.clear();
        videoRefs.current.forEach((el) => el.remove());
        videoRefs.current.clear();
      }

      setConnState("connecting");
      setErrorMsg("");
      setSoundHeld(false);
      setActiveRoomId(roomId);
      setCameraOn(false);
      setScreenShareOn(false);
      setScreenAllowed(true);
      setScreenPolicy("all");
      try {
        // Auth is the httpOnly session cookie (credentials: include); the API's
        // onRequest hook reads it. The old localStorage bearer was cleared by the
        // cookie migration, so the previous getToken()/throw guard always failed.
        const res = await fetch(`${API}/voice/token`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ roomId, device: callDeviceId() }),
        });
        const pass = await res.json().catch(() => null);
        if (!res.ok || !pass?.token) throw new CallRefused(String(pass?.error || ""));
        const { url, token, quality, canPublish } = pass;
        if (stale()) return;
        const q = streamSettings(quality);
        qualityRef.current = q;

        const room = new Room({
          adaptiveStream: true,
          dynacast: true,
          videoCaptureDefaults: { resolution: q.camera },
          publishDefaults: {
            ...(q.cameraEncoding ? { videoEncoding: q.cameraEncoding } : {}),
            screenShareEncoding: q.screenEncoding,
          },
        });
        roomRef.current = room;
        const cam = watchCamera(
          room,
          (on) => {
            if (roomRef.current !== room) return;
            setCameraOn(on);
            rebuildTiles(room);
          },
          (e) => {
            if (roomRef.current === room) noteFor("cam", e);
          },
        );
        camRef.current = cam;

        // The call's screen rule, and whether this person may share under it
        // (lib/screenShare.ts). The host's "stop" arrives as their share muted
        // by the voice server; a share no longer allowed stops itself.
        const stopOwnScreen = () => {
          setScreenShareOn(false);
          void room.localParticipant.setScreenShareEnabled(false).catch(() => {});
        };
        const readScreenRule = () => {
          setScreenPolicy(screenPolicyOf(room.metadata));
          const ok = permitsScreen(room.localParticipant.permissions as any);
          setScreenAllowed(ok);
          if (!ok && room.localParticipant.isScreenShareEnabled) stopOwnScreen();
        };
        room.on(RoomEvent.RoomMetadataChanged, readScreenRule);
        // What they may do here changes on the live call, and the call goes on.
        // The page used to hang up and dial again, and never got back in
        // (2027-01-01). Back to listening: their mic and camera are off already.
        room.on(RoomEvent.ParticipantPermissionsChanged, (_prev, p) => {
          if (p !== room.localParticipant) return;
          readScreenRule();
          if (p.permissions?.canPublish !== false) return;
          cam.want(false);
          setCameraOn(false);
          mutedRef.current = true;
          setMuted(true);
          stopLevelMeter();
        });
        room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
          if (roomRef.current === room) setSoundHeld(!room.canPlaybackAudio);
        });

        room.on(RoomEvent.TrackSubscribed, (track, _pub, participant) => {
          if (!track.sid) return;
          if (track.kind === Track.Kind.Audio) {
            const who = participant?.identity || "";
            // Your own other device: it's in the room with you. Never played.
            if (isTwin(room.localParticipant.identity, who)) return rebuildTiles(room);
            const el = track.attach();
            el.autoplay = true;
            // Volume is per person, whichever device they speak from.
            const person = userOfIdentity(who);
            ownerRef.current.set(track.sid, person);
            el.volume = volumesRef.current[person] ?? 1;
            el.muted = deafenedRef.current;
            document.body.appendChild(el);
            audioRefs.current.set(track.sid, el);
          } else if (track.kind === Track.Kind.Video) {
            const el = track.attach() as HTMLVideoElement;
            el.autoplay = true;
            el.playsInline = true;
            el.style.display = "none";
            document.body.appendChild(el);
            videoRefs.current.set(track.sid, el);
          }
          rebuildTiles(room);
        });
        room.on(RoomEvent.TrackUnsubscribed, (track) => {
          if (!track.sid) return;
          if (track.kind === Track.Kind.Audio) {
            ownerRef.current.delete(track.sid);
            const el = audioRefs.current.get(track.sid);
            if (el) {
              el.remove();
              audioRefs.current.delete(track.sid);
            }
          } else if (track.kind === Track.Kind.Video) {
            const el = videoRefs.current.get(track.sid);
            if (el) {
              el.remove();
              videoRefs.current.delete(track.sid);
            }
          }
          rebuildTiles(room);
        });
        // A share or camera taken down: its publication is off the list only by
        // now (unsubscribing comes first, while it is still listed), so a
        // stopped screen share used to stay on the stage until someone spoke.
        room.on(RoomEvent.TrackUnpublished, () => rebuildTiles(room));
        room.on(RoomEvent.ParticipantConnected, () => rebuildTiles(room));
        room.on(RoomEvent.ParticipantDisconnected, (p) => {
          // The device that had the sound left: it comes back here, and a
          // device with a mic tells any others still in (lib/callDevices.ts).
          const me = room.localParticipant.identity;
          if (isTwin(me, p.identity)) {
            const next = soundOnTwinLeft({
              away: soundAwayRef.current,
              holder: soundHolderRef.current,
              left: p.identity,
              others: twinsOf(room).filter((t) => t.identity !== p.identity).length,
              micOpen: micOpenRef.current,
            });
            if (next !== "stay") soundBack(room);
            if (next === "claim") claimSound(room);
          }
          rebuildTiles(room);
        });
        // Another device of theirs took the sound. Two claims at once: the
        // later one wins, the same answer on both devices.
        room.on(RoomEvent.DataReceived, (payload, participant, _kind, topic) => {
          if (topic !== SOUND_TOPIC || !participant) return;
          const me = room.localParticipant.identity;
          if (!isTwin(me, participant.identity)) return;
          let at = 0;
          try {
            at = Number(JSON.parse(new TextDecoder().decode(payload))?.at) || 0;
          } catch {
            return;
          }
          const mine = lastClaimRef.current;
          if (
            mine &&
            Date.now() - mine < 4000 &&
            (mine > at || (mine === at && me > participant.identity))
          )
            return;
          soundRoomRef.current = roomId;
          soundHolderRef.current = participant.identity;
          goQuiet(room);
        });
        room.on(RoomEvent.ActiveSpeakersChanged, () => rebuildTiles(room));
        room.on(RoomEvent.TrackMuted, (pub, p) => {
          const own = p === room.localParticipant;
          if (own && pub.source === Track.Source.ScreenShare) stopOwnScreen();
          // The room's host muted them: the buttons say so, and so does a note.
          if (
            own &&
            pub.source === Track.Source.Microphone &&
            !closingRef.current &&
            !mutedRef.current
          ) {
            mutedRef.current = true;
            setMuted(true);
            stopLevelMeter();
            setDeviceNote("The host muted your microphone. Unmute when you want to speak.");
          }
          rebuildTiles(room);
        });
        room.on(RoomEvent.TrackUnmuted, () => rebuildTiles(room));
        room.on(RoomEvent.LocalTrackPublished, (pub) => {
          if (pub.kind === Track.Kind.Video && pub.track) {
            const el = pub.track.attach() as HTMLVideoElement;
            el.autoplay = true;
            el.playsInline = true;
            el.muted = true;
            el.style.display = "none";
            document.body.appendChild(el);

            let attempts = 0;
            const storeBySid = () => {
              const sid = pub.track?.sid || pub.trackSid;
              if (sid) {
                videoRefs.current.set(sid, el);
                rebuildTiles(room);
              } else if (attempts++ < 50) {
                setTimeout(storeBySid, 100);
              }
            };
            storeBySid();
          }
          rebuildTiles(room);
        });
        room.on(RoomEvent.LocalTrackUnpublished, (pub) => {
          // The browser's own "Stop sharing" bar ends a share here too.
          if (pub.source === Track.Source.ScreenShare) setScreenShareOn(false);
          if (pub.kind === Track.Kind.Video) {
            const sids = [pub.track?.sid, pub.trackSid].filter(Boolean);
            for (const sid of sids) {
              const el = videoRefs.current.get(sid!);
              if (el) {
                el.remove();
                videoRefs.current.delete(sid!);
              }
            }
          }
          rebuildTiles(room);
        });
        room.on(RoomEvent.Disconnected, () => {
          cam.stop();
          // An earlier call, closed because you moved to another room: it ends
          // after the new one has started and mustn't wipe it. It did, and the
          // new call went on with this page thinking there was none, so nothing
          // on the page could end it (2026-12-19).
          if (roomRef.current !== room) return;
          roomRef.current = null;
          setConnState("idle");
          setActiveRoomId(null);
          setTiles([]);
          setCameraOn(false);
          setScreenShareOn(false);
          stopLevelMeter();
          audioRefs.current.forEach((el) => el.remove());
          audioRefs.current.clear();
          videoRefs.current.forEach((el) => el.remove());
          videoRefs.current.clear();
        });

        await room.connect(url, token);
        if (stale() || roomRef.current !== room) {
          void room.disconnect();
          return;
        }
        readScreenRule();
        micOpenRef.current = false;
        // Not where only the hosts speak: asking for a mic there ended in "your
        // mic didn't start", with nothing wrong with it.
        if (enableMic && canPublish !== false) {
          if (await micTo(room, true)) {
            // The buttons say what the mic is doing. They kept the last call's
            // Muted, so someone who joined with it on was heard and didn't know
            // (hardening 2026-12-22).
            mutedRef.current = false;
            setMuted(false);
            if (deafenedRef.current && !soundAwayRef.current) {
              deafenedRef.current = false;
              setDeafened(false);
              audioRefs.current.forEach((el) => {
                el.muted = false;
              });
            }
            // Push to talk: the mic is ready (and permitted) but closed until
            // the key is held.
            if (!pttAllows()) await micTo(room, false);
            const usual = savedMic();
            if (usual && !(await switchMic(room, usual))) setDeviceNote(otherMicNote(room));
            void refreshMics();
            startLevelMeter(room);
            if (voiceFxRef.current !== "off") void applyVoiceFx(room, voiceFxRef.current);
          }
        } else {
          mutedRef.current = true;
          setMuted(true);
        }
        if (stale() || roomRef.current !== room) {
          void room.disconnect();
          return;
        }
        // In the call on another device already: with a mic, this one takes
        // the sound (sent twice, as the other may not know this one yet);
        // without one, it goes quiet for the device that has it.
        const join = soundOnJoin(
          micOpenRef.current,
          twinsOf(room).map((p) => p.identity),
        );
        if (join.claim)
          for (const ms of [0, 2000])
            setTimeout(() => {
              if (roomRef.current === room && !deafenedRef.current) claimSound(room);
            }, ms);
        else if (join.quiet) {
          soundRoomRef.current = roomId;
          soundHolderRef.current = join.holder;
          goQuiet(room);
        }
        setConnState("connected");
        rebuildTiles(room);
      } catch (e: any) {
        if (stale()) return;
        console.warn("Call didn't start:", e?.message);
        const failed = roomRef.current;
        roomRef.current = null;
        void failed?.disconnect();
        // The room stays named, so its own page can say why and offer a retry.
        setActiveRoomId(roomId);
        setConnState("error");
        setErrorMsg(callTrouble(e));
      }
    },
    [
      connState,
      activeRoomId,
      rebuildTiles,
      refreshMics,
      micTo,
      startLevelMeter,
      applyVoiceFx,
      claimSound,
      goQuiet,
      soundBack,
      stopLevelMeter,
    ],
  );

  const retry = useCallback(() => {
    if (activeRoomId) void connect(activeRoomId, askedRef.current);
  }, [activeRoomId, connect]);

  const disconnect = useCallback(() => {
    callSeqRef.current++;
    void roomRef.current?.disconnect();
    roomRef.current = null;
    soundBack(null);
    stopLevelMeter();
    audioRefs.current.forEach((el) => el.remove());
    audioRefs.current.clear();
    videoRefs.current.forEach((el) => el.remove());
    videoRefs.current.clear();
    setTiles([]);
    setConnState("idle");
    setActiveRoomId(null);
    setErrorMsg("");
    setDeviceNote("");
    setSoundHeld(false);
    setCameraOn(false);
    setScreenShareOn(false);
  }, [stopLevelMeter, soundBack]);

  // Banned from the site: the call ends here too, not only on the server.
  useEffect(() => {
    window.addEventListener("weered:staff:banned", disconnect);
    return () => window.removeEventListener("weered:staff:banned", disconnect);
  }, [disconnect]);

  const toggleMute = useCallback(() => {
    const room = roomRef.current;
    if (!room) return;
    const next = !muted;
    const open = !next && pttAllows();
    // Unmuting here, while another device of theirs has the sound, moves it
    // here, once this mic is really open. The other device used to go quiet
    // first, and when this one had no mic the call lost their voice altogether.
    if (open && soundAwayRef.current) {
      void micTo(room, true).then((ok) => {
        if (!ok) return;
        takeSound(room);
        mutedRef.current = false;
        setMuted(false);
        deafenedRef.current = false;
        setDeafened(false);
        audioRefs.current.forEach((el) => {
          el.muted = false;
        });
        setTimeout(() => startLevelMeter(room), 200);
        rebuildTiles(room);
      });
      return;
    }
    if (!next) takeSound(room);
    mutedRef.current = next;
    void micTo(room, open);
    setMuted(next);
    rebuildTiles(room);
    if (next) stopLevelMeter();
    else {
      setTimeout(() => startLevelMeter(room), 200);
      // Unmuting lifts deafen — you can't speak-but-not-hear (Discord behaviour).
      if (deafenedRef.current) {
        deafenedRef.current = false;
        setDeafened(false);
        audioRefs.current.forEach((el) => {
          el.muted = false;
        });
      }
    }
  }, [muted, rebuildTiles, startLevelMeter, stopLevelMeter, takeSound, micTo]);

  const toggleDeafen = useCallback(() => {
    const room = roomRef.current;
    const next = !deafenedRef.current;
    if (!next && room) takeSound(room);
    deafenedRef.current = next;
    setDeafened(next);
    audioRefs.current.forEach((el) => {
      el.muted = next;
    });
    if (next) {
      // Deafening also mutes your mic; remember the prior state to restore it.
      mutedBeforeDeafenRef.current = muted;
      if (room && !muted) {
        void micTo(room, false);
        mutedRef.current = true;
        setMuted(true);
        stopLevelMeter();
        rebuildTiles(room);
      }
    } else if (room && !mutedBeforeDeafenRef.current && muted) {
      mutedRef.current = false;
      setMuted(false);
      void micTo(room, pttAllows());
      setTimeout(() => startLevelMeter(room), 200);
      rebuildTiles(room);
    }
  }, [muted, rebuildTiles, startLevelMeter, stopLevelMeter, takeSound, micTo]);

  const setMic = useCallback(
    async (deviceId: string) => {
      setMicId(deviceId);
      const room = roomRef.current;
      if (!room) return keepMic(deviceId);
      const moved = await switchMic(room, deviceId);
      if (roomRef.current !== room) return;
      // Kept for next time only if it worked; the list goes back to the truth.
      if (moved) keepMic(deviceId);
      else setDeviceNote(otherMicNote(room, "That"));
      void refreshMics();
      setTimeout(() => startLevelMeter(room), 200);
    },
    [startLevelMeter, refreshMics],
  );

  const toggleCamera = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    try {
      const next = !cameraOn;
      if (!next) camRef.current?.want(false);
      await room.localParticipant.setCameraEnabled(next);
      if (next) camRef.current?.want(true);
      setCameraOn(next);
      if (next) setDeviceNote("");
      rebuildTiles(room);
    } catch (e: any) {
      console.warn("Camera error:", e?.message);
      noteFor("cam", e);
    }
  }, [cameraOn, rebuildTiles]);

  const toggleScreenShare = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    try {
      const next = !screenShareOn;
      await room.localParticipant.setScreenShareEnabled(
        next,
        next ? { resolution: qualityRef.current.screen } : undefined,
        next ? { name: screenTrackName() } : undefined,
      );
      setScreenShareOn(next);
      if (next) setDeviceNote("");
      rebuildTiles(room);
    } catch (e: any) {
      console.warn("Screen share error:", e?.message);
      setDeviceNote(shareHelp(String(e?.name || ""), String(e?.message || "")));
    }
  }, [screenShareOn, rebuildTiles]);

  // Walking out of the call's room (lib/callStaysHere.ts): nobody keeps showing
  // a camera or a screen they can no longer see. Asks the call itself, not the
  // buttons' state, so a share started any way at all is caught.
  const stopStreams = useCallback(() => {
    const room = roomRef.current;
    if (!room) return;
    const me = room.localParticipant;
    const jobs: Promise<unknown>[] = [];
    camRef.current?.want(false);
    if (me.isScreenShareEnabled) jobs.push(me.setScreenShareEnabled(false));
    if (me.isCameraEnabled) jobs.push(me.setCameraEnabled(false));
    setScreenShareOn(false);
    setCameraOn(false);
    if (jobs.length)
      void Promise.allSettled(jobs).then(() => {
        if (roomRef.current === room) rebuildTiles(room);
      });
  }, [rebuildTiles]);

  const getVideoElement = useCallback((trackSid: string): HTMLVideoElement | null => {
    return videoRefs.current.get(trackSid) || null;
  }, []);

  useEffect(
    () => () => {
      void roomRef.current?.disconnect();
      stopLevelMeter();
      audioRefs.current.forEach((el) => el.remove());
      videoRefs.current.forEach((el) => el.remove());
    },
    [stopLevelMeter],
  );

  const setVolume = useCallback((identity: string, v: number) => {
    const all = writeVolume(identity, v);
    volumesRef.current = all;
    setVolumes(all);
    const level = all[identity] ?? 1;
    audioRefs.current.forEach((el, sid) => {
      if (ownerRef.current.get(sid) === identity) el.volume = level;
    });
  }, []);

  const setPtt = useCallback((p: Ptt) => {
    writePtt(p);
    pttRef.current = p;
    setPttState(p);
  }, []);

  // Push to talk: while connected, the key (or a mouse side button) opens the
  // mic for as long as it's held, unless they muted or deafened. It works while
  // Weered has focus; typing in a field never counts. Turning it off opens the
  // mic again for anyone not muted.
  useEffect(() => {
    if (connState !== "connected" || !ptt.on) return;
    const room = roomRef.current;
    const open = (on: boolean) => {
      heldRef.current = on;
      setTalking(on);
      const r = roomRef.current;
      if (!r) return;
      void micTo(r, on && !mutedRef.current && !deafenedRef.current).then((opened) => {
        // The key was let go while another mic was being found: closed again.
        if (opened && !heldRef.current) void micTo(r, false);
      });
    };
    let release: ReturnType<typeof setTimeout> | undefined;
    const press = (code: string, target: EventTarget | null) => {
      if (code !== pttRef.current.code || isTypingTarget(target)) return false;
      if (release) clearTimeout(release);
      if (!heldRef.current) open(true);
      return true;
    };
    // A short tail, so the end of a word isn't clipped.
    const lift = (code: string) => {
      if (code !== pttRef.current.code) return false;
      if (release) clearTimeout(release);
      release = setTimeout(() => open(false), 150);
      return true;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.repeat) press(e.code, e.target);
    };
    const onKeyUp = (e: KeyboardEvent) => void lift(e.code);
    // Side buttons are 3 and 4; the browser would go back or forward on them.
    const onMouseDown = (e: MouseEvent) => {
      if (e.button >= 3 && press(`Mouse${e.button + 1}`, e.target)) e.preventDefault();
    };
    const onMouseUp = (e: MouseEvent) => {
      if (e.button >= 3 && lift(`Mouse${e.button + 1}`)) e.preventDefault();
    };
    const onBlur = () => heldRef.current && open(false);
    if (room && !heldRef.current) void micTo(room, false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("blur", onBlur);
    return () => {
      if (release) clearTimeout(release);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("blur", onBlur);
      heldRef.current = false;
      setTalking(false);
      const r = roomRef.current;
      if (r && r.state === "connected")
        void micTo(r, !mutedRef.current && !deafenedRef.current && !pttRef.current.on);
    };
  }, [connState, ptt.on, ptt.code, micTo]);

  return (
    <VoiceContext.Provider
      value={{
        connState,
        activeRoomId,
        tiles,
        muted,
        deafened,
        cameraOn,
        screenShareOn,
        screenAllowed,
        screenPolicy,
        screenSupported,
        soundElsewhere,
        deviceNote,
        clearDeviceNote: () => setDeviceNote(""),
        errorMsg,
        mics,
        micId,
        inputLevel,
        connect,
        retry,
        disconnect,
        toggleMute,
        toggleDeafen,
        toggleCamera,
        toggleScreenShare,
        stopStreams,
        setMic,
        refreshMics,
        getVideoElement,
        voiceFx,
        setVoiceFx,
        volumes,
        setVolume,
        ptt,
        setPtt,
        talking,
        getRoom: () => roomRef.current,
      }}
    >
      {children}
      <CallNote
        note={connState === "connected" ? deviceNote : ""}
        onClose={() => setDeviceNote("")}
        trouble={connState === "error" ? errorMsg : ""}
        onRetry={retry}
        onGiveUp={disconnect}
        held={soundHeld && connState === "connected"}
        onHear={() => void roomRef.current?.startAudio().catch(() => {})}
        away={soundElsewhere && connState === "connected"}
        activeRoomId={activeRoomId}
      />
    </VoiceContext.Provider>
  );
}

export function useVoice() {
  const ctx = useContext(VoiceContext);
  if (!ctx) throw new Error("useVoice must be used within VoiceProvider");
  return ctx;
}
