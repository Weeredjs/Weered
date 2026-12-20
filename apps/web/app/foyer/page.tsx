"use client";

// Standalone white-label office-hours foyer (v2). Served at meet.<host>/foyer.
// Two modes, selected by URL:
//   CLIENT: ?invite=<token>  -> POST /api/auth/guest -> { token, scope:{ office, foyer, lobbyId } }
//   HOST:   ?host=<jwt>      -> the jwt IS the token (decoded client-side for name/scope only).
//
// Same-origin /api + /ws (Caddy proxies them on meet.*), so the global api.weered.ca
// fetch-patch never strips the Authorization header and the .weered.ca cookie is irrelevant.
// No upstream branding anywhere. Reuses the PROVEN v1 tile/audio/LiveKit helpers.

import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Room, RoomEvent, Track, VideoPresets } from "livekit-client";
import { PlanModule, PresentedPlanViewer } from "./PlanModule";
import OfficeWindow from "./OfficeWindow";
import OfficeWall, { officeYt, resetOfficeYt } from "./OfficeWall";
import { BookFollowUp, BookingsDesk } from "./BookingPanel";
import { Faces } from "./Faces";
import { ScreenStage, type ScreenShareItem } from "./ScreenStage";
import {
  deviceCanShare,
  permitsScreen,
  pickShare,
  screenPolicyOf,
  screenStartedAt,
  screenTrackName,
  SHARE_NOTE,
  shownShare,
  sortShares,
  userOfIdentity,
  type ScreenPolicy,
  type SharePick,
} from "@/lib/screenShare";
import { FloorMark } from "@/components/office/OfficeDirectory";
import { goToFloor, loadFloors, type OfficeFloor } from "@/lib/officeFloors";

const YT_FRAMES = new Set([
  "youtube:state",
  "youtube:load",
  "youtube:play",
  "youtube:pause",
  "youtube:stop",
]);

const API = "/api";

/** Why a sign-in came back to the door without finishing, in plain words. */
const SIGNIN_WHY: Record<string, string> = {
  cancelled: "The sign-in was cancelled. Nothing was changed.",
  oauth_state: "That sign-in was started somewhere else or took too long. Try again from here.",
  account_suspended: "That account is suspended.",
  linkedin_unavailable: "Signing in with LinkedIn isn't switched on yet.",
  google_unavailable: "Signing in with Google isn't switched on yet.",
  registration_closed: "New accounts are closed for the moment.",
  session_ended: "Your sign-in ran out. Sign in again to carry on where you were.",
  guest_ended: "Your visit ended. Come back in whenever you like.",
};
const wsBase = () => `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`;

// --- Review Room design tokens (visual only; no behavior lives here) ---
const EASE = "cubic-bezier(0.22,0.61,0.36,1)";
/** The office on a phone (James 2026-11-16, the host view on his phone):
 *  one column, the header's buttons in a row that scrolls, the plan and the
 *  wall left to the PC. Also used by the visitor's view. */
const HOST_MOBILE_CSS = `
.fx-hbtns button{white-space:nowrap}
@media (max-width: 760px){
  .fx-hlive{height:auto!important;min-height:100vh;padding:8px!important;gap:10px!important}
  .fx-hbar{flex-direction:column;align-items:stretch!important;gap:10px;padding:10px 12px!important}
  .fx-hbar img{height:40px!important}
  .fx-hbtns{overflow-x:auto;flex-wrap:nowrap;padding-bottom:4px;-webkit-overflow-scrolling:touch}
  .fx-hbtns button{flex:0 0 auto}
  .fx-hbody{flex-direction:column!important;min-height:0}
  .fx-hside{width:auto!important;max-height:none!important;overflow:visible!important}
  .fx-hdesk{display:none!important}
  .fx-hcomp{display:none!important}
}
`;
const GOLD_GRAD = "linear-gradient(180deg,#D9B878,#C6A15B 55%,#A8853F)";
const SERIF = "Georgia, 'Iowan Old Style', Cambria, 'Times New Roman', serif";
const UIFONT = "'Segoe UI', Inter, system-ui, -apple-system, sans-serif";
const INK_TEXT = "rgba(236,242,250,.95)";
const MUTED_TEXT = "rgba(163,180,202,.72)";
const PAPER_INK = "#10233F";

// --- shared types ---
type Scope = { office?: string; foyer?: string; lobbyId?: string | null };
type Msg = { id: string; name: string; body: string };
/** guest: a visitor (not the host); only visitors can be stepped back out. */
type Person = { id: string; name: string; guest?: boolean };
type Knock = { id: string; name: string };

/** What a client is sent: the office's address, which opens on this door. */
const GUEST_LINK = "https://office.eastcoastemployeebenefits.com";

/** Where this tab keeps the host pass (see Foyer). */
const HOST_PASS_KEY = "eceb_host_pass";

// The "-office" suffix convention lives in exactly one place for both views.
function buildOfficeRoom(scope: Scope): string {
  return scope.office ? `${scope.office}-office` : "";
}

// decode a JWT payload client-side (name/scope only; NEVER trusted for security)
function decodeJwt(jwt: string): any {
  try {
    const seg = jwt.split(".")[1];
    if (!seg) return {};
    const b64 = seg.replaceAll("-", "+").replaceAll("_", "/");
    const pad = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    return JSON.parse(atob(pad));
  } catch {
    return {};
  }
}

// monotonically-increasing id for per-connection media namespacing
let _connSeq = 0;

// ============================================================================
// LiveKit room connection. Self-contained, idempotent, cleanly torn down.
// Tiles render into `tilesEl`. Audio <audio> els are tagged data-lk-conn=<connId>
// so a hard disconnect()-based room switch can purge only THIS conn's media even
// if two Rooms transiently coexist (StrictMode remount, host+preview, etc.).
// TrackUnsubscribed may not fire per-track on a hard disconnect, hence the tag.
// ============================================================================
/** What to tell someone whose mic or camera didn't start, from the browser's
 *  reason. On 11-18 the host's phone joined a client meeting and sent nothing,
 *  with no word on the page about why (James 2026-11-21: "Ok sound good"). */
function mediaHelp(kind: "mic" | "cam", reason: string): string {
  const what = kind === "mic" ? "microphone" : "camera";
  if (
    reason === "NotAllowedError" ||
    reason === "SecurityError" ||
    reason === "PermissionDeniedError"
  )
    return `Your ${what} is blocked in this browser. Tap the lock or \u24D8 beside the address, then Permissions, allow the ${what}, and reload the page.`;
  if (
    reason === "NotFoundError" ||
    reason === "OverconstrainedError" ||
    reason === "DevicesNotFoundError"
  )
    return `No ${what} found on this device.${kind === "mic" ? " Plug one in, or use your phone for camera and mic." : ""}`;
  if (reason === "NotReadableError" || reason === "TrackStartError" || reason === "AbortError")
    return `Your ${what} is busy in another app (Teams, Zoom or a call). Close it there, then try again.`;
  return `Your ${what} didn't start. Check this site's permissions in the browser, then reload the page.`;
}

function MediaNote({ text, onClose }: { text: string; onClose: () => void }) {
  if (!text) return null;
  return (
    <div role="alert" style={MEDIA_NOTE}>
      <span style={{ flex: 1 }}>{text}</span>
      <button style={MEDIA_NOTE_X} onClick={onClose} aria-label="Dismiss">
        {"\u00D7"}
      </button>
    </div>
  );
}
const MEDIA_NOTE: React.CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  gap: 10,
  margin: "0 0 10px",
  padding: "10px 14px",
  borderRadius: 8,
  border: "1px solid #C0533F",
  background: "rgba(122, 32, 20, 0.92)",
  color: "#FBEDE6",
  fontSize: 14,
  lineHeight: 1.45,
};
const MEDIA_NOTE_X: React.CSSProperties = {
  background: "transparent",
  border: 0,
  color: "#FBEDE6",
  fontSize: 20,
  lineHeight: 1,
  cursor: "pointer",
  padding: 0,
};

/** The host's other device in the call (the phone, seen from the PC). */
type Twin = { present: boolean; mic: boolean; cam: boolean };
const NO_TWIN: Twin = { present: false, mic: false, cam: false };
// The PC tells the phone to turn its mic or camera on/off over the call's data
// channel (James 2026-11-24: "Those top buttons do not control the phone. I
// have to use them on the phone."). Only a device on the same host pass is
// heard: LiveKit sets every identity from its server-issued token, and only a
// host pass gets the `<id>~<device>` form.
const CTL_TOPIC = "eceb-ctl";
const hostOf = (identity: string) => (identity.includes("~") ? identity.split("~")[0] : "");

function makeRoomConn(opts: {
  getToken: () => string;
  tilesEl: () => HTMLDivElement | null;
  screenEl: () => HTMLDivElement | null; // large featured container for a screen-share
  selfLabel: () => string;
  onRoster: () => void;
  // unexpected disconnect of the CURRENTLY-active room (not an intentional teardown)
  onDropped: () => void;
  // local screen-share ended (incl. the browser's native "Stop sharing")
  onLocalScreenEnd: () => void;
  /** Every share in the call, newest first, and the one on this screen. */
  onScreens?: (shares: ScreenShareItem[], shownId: string | null) => void;
  /** Whether this person may share now, under the call's rule (lib/screenShare.ts). */
  onScreenRule?: (rule: { allowed: boolean; policy: ScreenPolicy }) => void;
  leavingRef: { current: boolean };
  /** The host's device (a phone beside the PC): its own participant. */
  device?: string;
  /** Companion mode: this device plays nothing (the phone carries the sound). */
  silent?: () => boolean;
  /** The host's other device asked this one to turn its mic or camera on/off. */
  onControl?: (cmd: { mic?: boolean; cam?: boolean }) => void;
  /** The host's other device came, went, or changed its mic or camera. */
  onTwin?: (t: Twin) => void;
}) {
  const ref: { current: Room | null } = { current: null };
  const connId = `c${++_connSeq}`;
  // Why the mic or camera last failed to start (the browser's error name), so
  // the page can say so instead of quietly joining listen-only.
  const lastErr: { mic?: string; cam?: string } = {};
  const errName = (e: unknown) => String((e as any)?.name || (e as any)?.message || "Error");
  // Connection generation. Every connect() and disconnect() bumps it; an in-flight
  // connect() re-checks it after each await and ABORTS if superseded. Without this,
  // disconnect() during connect()'s token fetch is a no-op (ref not yet assigned) and
  // the stale connect survives to stomp ref.current / linger as a zombie Room — the
  // exact race behind "guest drops right after a fast admit" (the arrival knock can
  // now be answered while the foyer connect is still in flight).
  let gen = 0;

  // A camera or screen that is already on when we join arrives during
  // connect(), before the call view (and its tile area) is on the page. It used
  // to be dropped, so whoever joined second never saw it (found 2026-11-21: a
  // PC joining after the phone saw no picture). Wait for the area instead, for
  // as long as the track is still live.
  function whenMounted(
    el: () => HTMLDivElement | null,
    video: HTMLVideoElement,
    put: (host: HTMLDivElement) => void,
    tries = 0,
  ) {
    const host = el();
    if (host) return put(host);
    const live = (video.srcObject as MediaStream | null)
      ?.getVideoTracks()
      .some((t) => t.readyState === "live");
    if (tries >= 75 || !ref.current || live === false) return;
    setTimeout(() => whenMounted(el, video, put, tries + 1), 200);
  }

  function addTile(pid: string, label: string, video: HTMLVideoElement) {
    whenMounted(opts.tilesEl, video, (host) => putTile(host, pid, label, video));
  }
  function putTile(host: HTMLDivElement, pid: string, label: string, video: HTMLVideoElement) {
    removeTile(pid);
    const wrap = document.createElement("div");
    wrap.setAttribute("data-pid", pid);
    wrap.style.cssText =
      "position:relative;aspect-ratio:4/3;background:#0A1D35;border:1px solid #1E3A5F;border-radius:6px;overflow:hidden";
    video.autoplay = true;
    video.playsInline = true;
    video.style.cssText = "width:100%;height:100%;object-fit:cover";
    const tag = document.createElement("div");
    tag.textContent = label;
    tag.style.cssText =
      "position:absolute;left:8px;bottom:8px;font:600 11px 'Segoe UI',sans-serif;color:rgba(236,242,250,.95);background:rgba(10,29,53,.72);padding:2px 8px;border-radius:4px";
    wrap.appendChild(video);
    wrap.appendChild(tag);
    host.appendChild(wrap);
  }
  function removeTile(pid: string) {
    opts
      .tilesEl()
      ?.querySelector(`[data-pid="${CSS.escape(pid)}"]`)
      ?.remove();
  }

  // A screen-share renders LARGE (the focus of a consult), not as a grid tile.
  // One screen at a time: the newest share, for everyone (James 2026-12-12,
  // lib/screenShare.ts). When it ends, the screen goes back to whoever is
  // still sharing, and a viewer may switch to another share for themselves.
  const screens = new Map<
    string,
    {
      video: HTMLVideoElement;
      name: string;
      label: string;
      at: number;
      local: boolean;
      muted: boolean;
    }
  >();
  let pick: SharePick = null;
  const liveShares = () =>
    [...screens].filter(([, s]) => !s.muted).map(([id, s]) => ({ id, at: s.at }));
  function renderScreen() {
    const live = liveShares();
    const shown = shownShare(live, pick);
    const s = shown ? screens.get(shown.id) : undefined;
    if (s) setScreenVideo(s.video, s.label);
    else clearScreen();
    opts.onScreens?.(
      sortShares(live).map(({ id }) => {
        const x = screens.get(id)!;
        return { id, name: x.name, local: x.local };
      }),
      shown?.id ?? null,
    );
  }
  function showShare(id: string) {
    pick = pickShare(liveShares(), id);
    renderScreen();
  }
  function setScreenVideo(video: HTMLVideoElement, label: string) {
    whenMounted(opts.screenEl, video, (host) => putScreen(host, video, label));
  }
  function putScreen(host: HTMLDivElement, video: HTMLVideoElement, label: string) {
    // Already on the screen: leave it playing.
    if (host.contains(video)) return;
    host.innerHTML = "";
    video.autoplay = true;
    video.playsInline = true;
    video.style.cssText =
      "width:100%;max-height:62vh;object-fit:contain;background:#000;border-radius:6px;display:block";
    const wrap = document.createElement("div");
    wrap.style.cssText = "position:relative";
    const tag = document.createElement("div");
    tag.textContent = label;
    tag.style.cssText =
      "position:absolute;left:8px;top:8px;font:600 11px 'Segoe UI',sans-serif;color:rgba(236,242,250,.95);background:rgba(10,29,53,.72);padding:2px 8px;border-radius:4px";
    wrap.appendChild(video);
    wrap.appendChild(tag);
    host.appendChild(wrap);
    void video.play?.().catch(() => {});
  }
  function clearScreen() {
    const host = opts.screenEl();
    if (host) host.innerHTML = "";
  }

  // Detach old listeners and disconnect the given room without touching ref/media.
  function teardownRoom(r: Room | null) {
    if (!r) return;
    try {
      r.removeAllListeners();
    } catch {
      /* noop */
    }
    // disconnect() is async; fire-and-forget with its own rejection handler (teardown is best-effort)
    void r.disconnect().catch(() => {});
  }

  // returns the real mic state after connect (false if mic was denied/absent)
  async function connect(roomId: string, micWanted: boolean): Promise<{ micOn: boolean }> {
    const myGen = ++gen; // supersedes any older in-flight connect
    const vr = await fetch(`${API}/voice/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${opts.getToken()}` },
      body: JSON.stringify({ roomId, ...(opts.device ? { device: opts.device } : {}) }),
    });
    if (!vr.ok) throw new Error("Couldn't start audio/video.");
    const { url, token: lkToken } = await vr.json();
    // A disconnect()/newer connect() won while we fetched the token: abort BEFORE
    // creating a Room or touching ref (the ref-stomp half of the fast-admit race).
    if (myGen !== gen) throw new Error("superseded");
    // Camera quality (James 11-26: "HD on my phone", soft on the PC). With the
    // defaults a ~300px tile on a 1x screen asked for the 320x180 copy. Ask for
    // twice the tile's size, and send no copy smaller than 640x360: an office
    // call is two or three people, so the bandwidth is there.
    const r = new Room({
      adaptiveStream: { pixelDensity: 2 },
      dynacast: true,
      videoCaptureDefaults: { resolution: VideoPresets.h720.resolution },
      publishDefaults: { videoSimulcastLayers: [VideoPresets.h360, VideoPresets.h540] },
    });
    ref.current = r;

    // Every handler captures its own `r` and ignores events once this room is no
    // longer the active one — livekit emits trailing events AFTER disconnect().
    r.on(RoomEvent.TrackSubscribed, (track, pub, participant) => {
      if (ref.current !== r) return;
      const el = track.attach();
      if (track.kind === Track.Kind.Audio) {
        const a = el as HTMLAudioElement;
        a.autoplay = true;
        a.volume = 1;
        a.muted = !!opts.silent?.();
        a.style.display = "none";
        a.setAttribute("data-lk-audio", participant.identity);
        a.setAttribute("data-lk-conn", connId);
        document.body.appendChild(a);
        a.play?.().catch(() => {});
      } else if (pub?.source === Track.Source.ScreenShare) {
        screens.set(participant.identity, {
          video: el as HTMLVideoElement,
          name: participant.name || "Guest",
          label: `${participant.name || "Guest"} · screen`,
          at: screenStartedAt(pub.trackName),
          local: false,
          muted: !!pub.isMuted,
        });
        renderScreen();
      } else if (track.kind === Track.Kind.Video) {
        addTile(participant.identity, participant.name || "Guest", el as HTMLVideoElement);
      }
      opts.onRoster();
    });
    r.on(RoomEvent.TrackUnsubscribed, (track, pub, participant) => {
      track.detach().forEach((e) => e.remove());
      if (ref.current !== r) return;
      if (pub?.source === Track.Source.ScreenShare) {
        screens.delete(participant.identity);
        renderScreen();
      } else if (track.kind === Track.Kind.Video) removeTile(participant.identity);
      opts.onRoster();
    });
    r.on(RoomEvent.ParticipantConnected, () => {
      if (ref.current !== r) return;
      opts.onRoster();
    });
    r.on(RoomEvent.ParticipantDisconnected, (p) => {
      if (ref.current !== r) return;
      removeTile(p.identity);
      if (screens.delete(p.identity)) renderScreen();
      document
        .querySelectorAll(
          `audio[data-lk-conn="${connId}"][data-lk-audio="${CSS.escape(p.identity)}"]`,
        )
        .forEach((e) => e.remove());
      opts.onRoster();
    });
    r.on(RoomEvent.Disconnected, () => {
      // Only route a drop for the CURRENTLY-active room. A trailing Disconnected
      // from an already-superseded room (foyer->office switch) is ignored.
      if (ref.current !== r) return;
      purgeMedia(); // reclaim DOM media on a remote/server-driven drop too
      if (!opts.leavingRef.current) opts.onDropped();
    });
    // Self-view: drive off the publish event (the synchronous getter races publish-lag).
    r.on(RoomEvent.LocalTrackPublished, (pub) => {
      if (ref.current !== r || !pub.track) return;
      if (pub.source === Track.Source.ScreenShare) {
        screens.set(r.localParticipant.identity, {
          video: pub.track.attach() as HTMLVideoElement,
          name: "you",
          label: "Your screen",
          at: screenStartedAt(pub.trackName) || Date.now(),
          local: true,
          muted: false,
        });
        renderScreen();
      } else if (pub.kind === Track.Kind.Video) {
        addTile(
          r.localParticipant.identity,
          `${opts.selfLabel()} (you)`,
          pub.track.attach() as HTMLVideoElement,
        );
      }
    });
    r.on(RoomEvent.LocalTrackUnpublished, (pub) => {
      // Detach the local track (not just its wrapper) to release the sink.
      try {
        pub.track?.detach().forEach((e) => e.remove());
      } catch {
        /* noop */
      }
      if (ref.current !== r) return;
      if (pub.source === Track.Source.ScreenShare) {
        screens.delete(r.localParticipant.identity);
        renderScreen();
        opts.onLocalScreenEnd(); // incl. the browser's native "Stop sharing" control
      } else if (pub.kind === Track.Kind.Video) {
        removeTile(r.localParticipant.identity);
      }
    });

    // A share muted by the voice server is one the host stopped: off the
    // screen for everyone, and the sharer's own page ends it.
    const screenMuted = (on: boolean) => (pub: any, p: any) => {
      if (ref.current !== r || pub?.source !== Track.Source.ScreenShare) return;
      if (p === r.localParticipant) {
        if (on) void setScreen(false).then(() => opts.onLocalScreenEnd());
        return;
      }
      const s = screens.get(p.identity);
      if (s && s.muted !== on) {
        s.muted = on;
        renderScreen();
      }
    };
    r.on(RoomEvent.TrackMuted, screenMuted(true));
    r.on(RoomEvent.TrackUnmuted, screenMuted(false));
    // The call's screen rule (the host's "only me"), and this person's own
    // permission under it. A share no longer allowed ends itself.
    const readScreenRule = () => {
      if (ref.current !== r) return;
      const allowed = permitsScreen(r.localParticipant.permissions as any);
      opts.onScreenRule?.({ allowed, policy: screenPolicyOf(r.metadata) });
      if (!allowed && r.localParticipant.isScreenShareEnabled)
        void setScreen(false).then(() => opts.onLocalScreenEnd());
    };
    r.on(RoomEvent.RoomMetadataChanged, readScreenRule);
    r.on(RoomEvent.ParticipantPermissionsChanged, (_prev, p) => {
      if (p === r.localParticipant) readScreenRule();
    });

    // The host's two devices: commands from the other one, and its state.
    r.on(RoomEvent.DataReceived, (payload, participant, _kind, topic) => {
      if (ref.current !== r || topic !== CTL_TOPIC || !participant) return;
      const me = r.localParticipant.identity;
      if (!hostOf(me) || hostOf(participant.identity) !== hostOf(me) || participant.identity === me)
        return;
      try {
        const m = JSON.parse(new TextDecoder().decode(payload));
        const cmd: { mic?: boolean; cam?: boolean } = {};
        if (typeof m?.mic === "boolean") cmd.mic = m.mic;
        if (typeof m?.cam === "boolean") cmd.cam = m.cam;
        if ("mic" in cmd || "cam" in cmd) opts.onControl?.(cmd);
      } catch {
        /* not ours */
      }
    });
    const twinChanged = () => {
      if (ref.current === r) opts.onTwin?.(twin());
    };
    for (const ev of [
      RoomEvent.ParticipantConnected,
      RoomEvent.ParticipantDisconnected,
      RoomEvent.TrackPublished,
      RoomEvent.TrackUnpublished,
      RoomEvent.TrackMuted,
      RoomEvent.TrackUnmuted,
    ])
      r.on(ev as any, twinChanged);

    await r.connect(url, lkToken);
    // Superseded while LiveKit connected: hand the zombie straight back. Null ref
    // only if it is still ours (a newer connect may already own it).
    if (myGen !== gen) {
      if (ref.current === r) ref.current = null;
      teardownRoom(r);
      throw new Error("superseded");
    }
    // Mic-deny is non-fatal: a participant with no/denied mic still joins listen/watch-only.
    let micOn = false;
    if (micWanted) {
      try {
        await r.localParticipant.setMicrophoneEnabled(true);
        micOn = true;
        lastErr.mic = "";
      } catch (e) {
        lastErr.mic = errName(e); // listen-only; the page says why
      }
    }
    if (myGen !== gen) throw new Error("superseded"); // torn down by whoever superseded us
    readScreenRule();
    opts.onRoster();
    opts.onTwin?.(twin());
    return { micOn };
  }

  // The host's other devices in this call (the phone, seen from the PC).
  function twins() {
    const r = ref.current;
    if (!r) return [];
    const me = r.localParticipant.identity;
    const h = hostOf(me);
    if (!h) return [];
    return [...r.remoteParticipants.values()].filter(
      (p) => p.identity !== me && hostOf(p.identity) === h,
    );
  }
  function twin(): Twin {
    const t = twins();
    if (!t.length) return NO_TWIN;
    return {
      present: true,
      mic: t.some((p) => p.isMicrophoneEnabled),
      cam: t.some((p) => p.isCameraEnabled),
    };
  }
  // Ask the other device to turn its mic or camera on/off. False when there's none.
  async function control(cmd: { mic?: boolean; cam?: boolean }): Promise<boolean> {
    const r = ref.current;
    const to = twins().map((p) => p.identity);
    if (!r || !to.length) return false;
    try {
      await r.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(cmd)), {
        reliable: true,
        topic: CTL_TOPIC,
        destinationIdentities: to,
      });
      return true;
    } catch {
      return false;
    }
  }

  // Purge ONLY this connection's body-appended <audio> + clear the tile host.
  function purgeMedia() {
    const host = opts.tilesEl();
    if (host) host.innerHTML = "";
    const sh = opts.screenEl();
    if (sh) sh.innerHTML = "";
    screens.clear();
    pick = null;
    opts.onScreens?.([], null);
    document.querySelectorAll(`audio[data-lk-conn="${connId}"]`).forEach((e) => e.remove());
  }

  function disconnect() {
    gen++; // abort any in-flight connect at its next checkpoint
    const r = ref.current;
    ref.current = null; // do this first so trailing events early-return
    teardownRoom(r);
    purgeMedia();
  }

  function roster(self: string): Person[] {
    const r = ref.current;
    if (!r) return [];
    const out: Person[] = [
      {
        id: r.localParticipant.identity,
        name: `${r.localParticipant.name || self || "You"} (you)`,
      },
    ];
    r.remoteParticipants.forEach((p) => out.push({ id: p.identity, name: p.name || "Guest" }));
    return out;
  }

  // returns the actual resulting state (false if the enable was rejected)
  async function setMic(on: boolean): Promise<boolean> {
    const r = ref.current;
    if (!r) return on;
    try {
      await r.localParticipant.setMicrophoneEnabled(on);
      if (on) lastErr.mic = "";
      return on;
    } catch (e) {
      // mic blocked/absent: stay off regardless of requested state
      if (on) lastErr.mic = errName(e);
      return false;
    }
  }
  async function setCam(on: boolean): Promise<boolean> {
    const r = ref.current;
    if (!r) return on;
    try {
      // A camera turned off is only muted, so turning it back on fires no
      // LocalTrackPublished and the self-view never came back (James 11-26: the
      // PC saw the phone's camera again, the phone showed nothing). Put it back.
      const had = !!r.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
      await r.localParticipant.setCameraEnabled(on);
      // setCameraEnabled(false) may NOT fire LocalTrackUnpublished — clear the tile manually.
      if (!on) removeTile(r.localParticipant.identity);
      const cam = r.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
      if (on && had && cam)
        addTile(
          r.localParticipant.identity,
          `${opts.selfLabel()} (you)`,
          cam.attach() as HTMLVideoElement,
        );
      if (on) lastErr.cam = "";
      return on;
    } catch (e) {
      if (!on) removeTile(r.localParticipant.identity);
      if (on) lastErr.cam = errName(e);
      return false;
    }
  }
  // Screen share. Browser shows its own picker on enable; cancel/deny -> stays off.
  async function setScreen(on: boolean): Promise<boolean> {
    const r = ref.current;
    if (!r) return false;
    const dropOwn = () => {
      if (screens.delete(r.localParticipant.identity)) renderScreen();
    };
    try {
      // Published under the time it started, so every viewer agrees which
      // share is the newest.
      await r.localParticipant.setScreenShareEnabled(
        on,
        undefined,
        on ? { name: screenTrackName() } : undefined,
      );
      if (!on) dropOwn();
      return on;
    } catch {
      dropOwn();
      return false;
    }
  }

  const lastError = (k: "mic" | "cam") => lastErr[k] || "";
  return {
    ref,
    connect,
    disconnect,
    roster,
    setMic,
    setCam,
    setScreen,
    showShare,
    addTile,
    removeTile,
    lastError,
    twin,
    control,
  };
}

// dedupe-on-append helper shared by every chat:new handler
function pushMsg(prev: Msg[], m: any): Msg[] {
  if (!m || !m.msg || !m.msg.id) return prev;
  if (prev.some((p) => p.id === m.msg.id)) return prev;
  return [
    ...prev.slice(-199),
    {
      id: m.msg.id,
      name: (m.msg.user && m.msg.user.name) || m.msg.userName || "Guest",
      body: String(m.msg.body || ""),
    },
  ];
}

// Build a roster from the AUTHORITATIVE WS presence:state users[] (NOT LiveKit, which
// only lists people who connected A/V — unreliable, the source of the host's empty
// office). Drops the AI operator + system rows. Self is pinned first + labelled, or
// excluded entirely (the host must not appear in his own waiting room).
/** A visitor to the office: a guest session, not a Weered account. */
const isVisitor = (u: any) => !!u?.isGuest || String(u?.id || "").startsWith("guest_");

function toPeople(users: any[], selfId: string, excludeSelf: boolean): Person[] {
  const out: Person[] = [];
  for (const u of users || []) {
    if (!u || !u.id) continue;
    if (u.id === "operator" || (u.name || "") === "The Operator" || u.role === "SYSTEM") continue;
    if (u.id === selfId) {
      if (!excludeSelf) out.unshift({ id: u.id, name: `${u.name || "You"} (you)` });
    } else {
      out.push({ id: u.id, name: u.name || "Guest", guest: isVisitor(u) });
    }
  }
  return out;
}

// ============================================================================
// Top-level component: branches into client vs host on mount.
// ============================================================================
type Mode = "loading" | "client" | "host";

export default function Foyer() {
  const [mode, setMode] = useState<Mode>("loading");
  const [invite, setInvite] = useState<string | null>(null);
  const [hostJwt, setHostJwt] = useState<string | null>(null);
  const [title, setTitle] = useState("The Review Room");
  // ECEB satin brass by default (the office is ECEB's until per-domain branding lands);
  // still overridable via ?accent= for future white-label tenants.
  const [accent, setAccent] = useState("#C6A15B");

  useEffect(() => {
    const p = new URLSearchParams(location.search);
    // The host pass: from Weered's "ECEB office" (api /office/host-pass, in the
    // fragment, which no server or referrer sees) or an old ?host= link. It's
    // kept for this tab, so a reload stays in the office, and the address bar
    // is cleaned so it never sits on screen during a presentation.
    const fromHash = new URLSearchParams(location.hash.replace(/^#/, "")).get("host");
    let h = fromHash || p.get("host");
    if (h) {
      try {
        sessionStorage.setItem(HOST_PASS_KEY, h);
      } catch {}
      p.delete("host");
      const q = p.toString();
      history.replaceState(null, "", `/foyer${q ? `?${q}` : ""}`);
    } else {
      try {
        const kept = sessionStorage.getItem(HOST_PASS_KEY) || "";
        const exp = Number(decodeJwt(kept)?.exp || 0) * 1000;
        if (kept && exp > Date.now() + 60_000) h = kept;
        else if (kept) sessionStorage.removeItem(HOST_PASS_KEY);
      } catch {}
    }
    const i = p.get("invite") || p.get("i");
    const t = p.get("title");
    if (t) {
      setTitle(t);
      document.title = t + " · East Coast Employee Benefits";
    } else {
      document.title = "The Review Room · East Coast Employee Benefits";
    }
    // Validate accent is an actual hex color before use; otherwise keep default.
    const a = p.get("accent");
    if (a && /^#?[0-9a-fA-F]{3,8}$/.test(a)) setAccent("#" + a.replace(/^#/, ""));
    if (h) {
      setHostJwt(h);
      setMode("host");
    } else {
      setInvite(i || "");
      setMode("client");
    }
  }, []);

  // One office for the client and the advisor alike (James 2026-11-11: "Let's
  // combine the two spaces"), every screen of it in front of the window.
  return (
    <>
      <OfficeWindow />
      <div style={{ position: "relative", zIndex: 1 }}>
        {mode === "loading" ? (
          <div style={S.center} />
        ) : mode === "host" ? (
          <HostView jwt={hostJwt || ""} title={title} accent={accent} />
        ) : (
          <ClientView invite={invite} title={title} accent={accent} />
        )}
      </div>
    </>
  );
}

// ============================================================================
// CLIENT VIEW — waiting room -> knock -> admitted -> private consult.
// ============================================================================
type ClientPhase = "enter" | "connecting" | "foyer" | "knocking" | "office" | "error";

function ClientView({
  invite,
  title,
  accent,
}: {
  invite: string | null;
  title: string;
  accent: string;
}) {
  const [phase, setPhase] = useState<ClientPhase>("enter");
  const [name, setName] = useState("");
  // Book a follow-up (BookingPanel.tsx; James 2026-11-16).
  const [bookOpen, setBookOpen] = useState(false);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState(""); // transient non-fatal notice (e.g. denied knock)
  const [roster, setRoster] = useState<Person[]>([]);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(false);
  const [mediaNote, setMediaNote] = useState("");
  const [screenOn, setScreenOn] = useState(false);
  // The call's screen shares, and whether this person may share (James
  // 2026-12-12, lib/screenShare.ts). A phone's browser can't share at all.
  const [shares, setShares] = useState<ScreenShareItem[]>([]);
  const [shownId, setShownId] = useState<string | null>(null);
  const [screenRule, setScreenRule] = useState<{ allowed: boolean; policy: ScreenPolicy }>({
    allowed: true,
    policy: "all",
  });
  const [canShareHere, setCanShareHere] = useState(true);
  useEffect(() => setCanShareHere(deviceCanShare()), []);
  // The host's Door open: a visitor walks straight in instead of knocking
  // (James 2026-11-12: "Have it like a space people can walk into").
  const [doorOpen, setDoorOpen] = useState(false);
  // The building (James 2026-11-29): the Commons, the office's open lobby,
  // and partner firms' suites, each a floor anyone with a name can walk into
  // (api routes/guestJoin.ts, lib/officeFloors.ts). A suite's own link,
  // /suite/<id>, puts its door first (?suite=, set by the middleware).
  const [floors, setFloors] = useState<OfficeFloor[]>([]);
  const [suiteId, setSuiteId] = useState("");
  // A member's way in (2026-11-30): sign in with the LinkedIn or Google
  // account they already have, where a visitor gives a name. Offered only
  // while its keys are set (api routes/officeAuth.ts, GET /office/signin).
  const [ways, setWays] = useState({ linkedin: false, google: false });
  const [signinErr, setSigninErr] = useState("");
  // Someone already signed in here doesn't type a name: they carry on.
  const [memberName, setMemberName] = useState("");
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    setSuiteId(q.get("suite") || "");
    void loadFloors().then(setFloors);
    fetch(`${API}/office/signin`)
      .then((r) => r.json())
      .then((j) => j?.ok && setWays({ linkedin: !!j.linkedin, google: !!j.google }))
      .catch(() => {});
    try {
      const u = JSON.parse(localStorage.getItem("weered_user") || "null");
      if (u?.id && !u.isGuest && typeof u.name === "string") setMemberName(u.name);
    } catch {}
    const why = q.get("signin");
    if (why) {
      setSigninErr(SIGNIN_WHY[why] || "That sign-in didn't finish. Try again.");
      q.delete("signin");
      const rest = q.toString();
      history.replaceState(null, "", `/foyer${rest ? `?${rest}` : ""}`);
    }
  }, []);
  const commons = floors.find((f) => f.kind === "commons") || null;
  const suites = floors.filter((f) => f.kind === "suite");
  const suite = suites.find((f) => f.id === suiteId) || null;
  useEffect(() => {
    if (suite) document.title = `${suite.name} · East Coast Employee Benefits`;
  }, [suite]);
  // Reply All is accounts only (James 2026-12-05): a floor is reached signed
  // in, or with a guest link from its owner, never with a name at this door.
  // James's own room still takes a name (the knock), and his "Take everyone
  // to…" still brings his visitors along (api routes/guestJoin.ts).
  const signInTo = (f: OfficeFloor) =>
    window.location.assign(`/login?next=${encodeURIComponent(`/lobby/${f.id}`)}`);
  // Not here for the suite: the office's own door, as anyone else gets it.
  const leaveSuiteDoor = () => {
    setSuiteId("");
    history.replaceState(null, "", "/foyer");
    document.title = `${title} · East Coast Employee Benefits`;
  };
  useEffect(() => {
    fetch(`${API}/office/status`, { cache: "no-store" })
      .then((r) => r.json())
      // "Walk in" only when it's true: the door open AND the office receiving
      // (James in, or the hours sign up). Otherwise the button leads to the
      // hours card, so it keeps the knock's wording.
      .then((st) => setDoorOpen(!!st?.doorOpen && !!(st?.receiving ?? st?.open)))
      .catch(() => {});
  }, []);

  const ws = useRef<WebSocket | null>(null);
  const token = useRef("");
  const scope = useRef<Scope>({});
  const selfId = useRef(""); // our own user id (from /auth/guest) — to label "(you)"
  const foyerRoom = useRef("");
  const officeRoom = useRef("");
  const currentRoom = useRef(""); // which LiveKit room we are connected to
  // last authoritative presence:state per room, so a foyer->office switch shows the
  // office roster immediately (its presence:state arrives BEFORE room:admitted).
  const lastUsers = useRef<Record<string, any[]>>({});
  const tilesEl = useRef<HTMLDivElement | null>(null);
  const screenEl = useRef<HTMLDivElement | null>(null);
  const joining = useRef(false);
  const leaving = useRef(false);
  // walk-in support: a self-minted invite (bare /foyer with the office open)
  const mintedInvite = useRef("");
  const switchEpoch = useRef(0); // guards against interleaved/concurrent switches
  const phaseRef = useRef<ClientPhase>("enter");
  phaseRef.current = phase;
  // name is entered on the gate screen AFTER mount; the once-created conn closures
  // must read the latest value, so drive labels through a ref.
  const nameRef = useRef("");
  nameRef.current = name;
  // mirror cam state into a ref so switchTo can re-assert it without a stale closure.
  const camOnRef = useRef(false);
  camOnRef.current = camOn;
  const micOnRef = useRef(true);
  micOnRef.current = micOn;

  // Receiving choreography (parlour -> receiving -> in). PURELY visual: the
  // LiveKit switch in room:admitted starts immediately; only the cross-fade is
  // held (~700ms door, then a 420ms settle on the easing token).
  const [entry, setEntry] = useState<"hold" | "fading" | "in">("in");
  const entryTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const clearEntryTimers = () => {
    entryTimers.current.forEach(clearTimeout);
    entryTimers.current = [];
  };
  const beginEntry = () => {
    clearEntryTimers();
    setEntry("hold");
    entryTimers.current.push(setTimeout(() => setEntry("fading"), 700));
    entryTimers.current.push(setTimeout(() => setEntry("in"), 1140));
  };
  // The gate button reads "Let James know you're here": the knock is part of
  // arrival, sent once the WS authenticates (auth:ok), so it can never race auth.
  const autoKnock = useRef(false);
  const knockTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The arrival knock goes once the foyer seat is confirmed (the foyer's
  // presence:state), or after 2.5 s if that never comes. The server runs one
  // socket's messages side by side, and through an open door a foyer join that
  // finished second would pull the visitor straight back out of the office.
  function sendArrivalKnock() {
    if (knockTimer.current) {
      clearTimeout(knockTimer.current);
      knockTimer.current = null;
    }
    if (!autoKnock.current || !officeRoom.current) return;
    autoKnock.current = false;
    sendWS({ type: "presence:join", roomId: officeRoom.current });
  }

  // Into the office: admitted after a knock (room:admitted), or seated straight
  // away through an open door (the office's presence:state lists us). The
  // server sends no room:admitted for an open door, so a walk-in sat on the
  // knock card while already inside. Once per visit.
  const entered = useRef(false);
  function enterOffice() {
    const first = !entered.current;
    entered.current = true;
    setInfo("");
    if (first && phaseRef.current !== "office") beginEntry(); // visual held-door only
    setPhase("office");
    switchTo(officeRoom.current).catch(() => {
      setErr("Couldn't connect to the review.");
      setPhase("error");
    });
  }

  const conn = useRef(
    makeRoomConn({
      getToken: () => token.current,
      tilesEl: () => tilesEl.current,
      screenEl: () => screenEl.current,
      selfLabel: () => nameRef.current || "You",
      onScreens: (list, id) => {
        setShares(list);
        setShownId(id);
      },
      onScreenRule: setScreenRule,
      onRoster: () => {}, // roster comes from WS presence:state, not LiveKit
      onDropped: () => {
        if (!leaving.current) {
          setErr("The connection dropped.");
          setPhase("error");
        }
      },
      onLocalScreenEnd: () => setScreenOn(false),
      leavingRef: leaving,
    }),
  ).current;

  const sendWS = (m: any) => {
    try {
      ws.current?.send(JSON.stringify(m));
    } catch {
      /* noop */
    }
  };

  // Recompute the visible roster from the cached presence of the CURRENT room.
  function refreshClientRoster() {
    setRoster(toPeople(lastUsers.current[currentRoom.current] || [], selfId.current, false));
  }

  // Foyer -> office (or back). Keeps drop-detection armed across the whole
  // teardown+reconnect critical section, and is guarded against concurrent calls.
  async function switchTo(roomId: string) {
    if (currentRoom.current === roomId && conn.ref.current) return;
    const epoch = ++switchEpoch.current;
    leaving.current = true; // suppress the dropped-error for the WHOLE switch
    conn.disconnect();
    setRoster([]);
    setScreenOn(false); // a local share doesn't carry across a room switch
    currentRoom.current = roomId;
    try {
      const res = await conn.connect(roomId, micOnRef.current);
      if (epoch !== switchEpoch.current) {
        // a newer switch superseded us; this room is now orphaned — drop it.
        conn.disconnect();
        return;
      }
      // sync mic UI to reality (denied mic -> listen-only)
      setMicOn(res.micOn);
      if (micOnRef.current && !res.micOn) setMediaNote(mediaHelp("mic", conn.lastError("mic")));
      // re-enable camera if it was on before the switch (LiveKit does not carry it).
      if (camOnRef.current) {
        const cam = await conn.setCam(true);
        if (epoch === switchEpoch.current) setCamOn(cam);
      }
      if (epoch === switchEpoch.current) refreshClientRoster();
    } catch (e: any) {
      // A superseded connect (a newer switch/disconnect won) is expected and silent;
      // anything else keeps its previous behavior (propagates).
      if (epoch !== switchEpoch.current || String(e?.message || "").includes("superseded")) return;
      throw e;
    } finally {
      if (epoch === switchEpoch.current) leaving.current = false;
    }
  }

  // A dropped socket (a server restart: every deploy) comes back on its own and
  // takes its seat again. Before, the page looked fine while the server had
  // forgotten the visitor, so a walk-in office could open its door mid-meeting
  // (found 2026-11-16).
  const reconnectTries = useRef(0);
  function scheduleReconnect(dead: WebSocket) {
    const wait = Math.min(15000, 1000 * 2 ** Math.min(reconnectTries.current++, 4));
    setTimeout(() => {
      if (ws.current !== dead || leaving.current) return;
      if (!["foyer", "knocking", "office"].includes(phaseRef.current)) return;
      connectWS(true).catch(() => scheduleReconnect(dead));
    }, wait);
  }

  async function connectWS(rejoin = false) {
    const tr = await fetch(`${API}/auth/ws-ticket`, {
      headers: { Authorization: `Bearer ${token.current}` },
    });
    if (!tr.ok) throw new Error("Couldn't connect to the room.");
    const { ticket } = await tr.json();
    const sock = new WebSocket(wsBase());
    ws.current = sock;
    sock.onopen = () => sock.send(JSON.stringify({ type: "auth:hello", token: ticket }));
    sock.onmessage = (ev) => {
      let m: any;
      try {
        m = JSON.parse(ev.data);
      } catch {
        return;
      }
      switch (m.type) {
        case "auth:ok":
          reconnectTries.current = 0;
          // Back after a drop, seated: straight back into the office.
          if (rejoin && phaseRef.current === "office" && officeRoom.current) {
            sock.send(JSON.stringify({ type: "presence:join", roomId: officeRoom.current }));
            break;
          }
          sock.send(JSON.stringify({ type: "presence:join", roomId: foyerRoom.current }));
          if (rejoin) break;
          // Arrival knock: the client already asked for James at the gate. It
          // follows the foyer seat (sendArrivalKnock), never races it.
          if (autoKnock.current && officeRoom.current) {
            setPhase("knocking"); // optimistic; confirmed by room:knock:queued
            if (knockTimer.current) clearTimeout(knockTimer.current);
            knockTimer.current = setTimeout(sendArrivalKnock, 2500);
          }
          break;
        case "auth:fail":
          try {
            sock.close();
          } catch {}
          setErr("This meeting session has ended. Please rejoin.");
          setPhase("error");
          break;
        case "chat:new":
          setMessages((x) => pushMsg(x, m));
          break;
        case "presence:state":
          if (m.roomId) {
            lastUsers.current[m.roomId] = m.users || [];
            if (m.roomId === currentRoom.current) refreshClientRoster();
            // Seated in the foyer: now the arrival knock can go.
            if (m.roomId === foyerRoom.current) sendArrivalKnock();
            // Walked in through an open door: we're on the office's list.
            if (
              m.roomId === officeRoom.current &&
              !entered.current &&
              selfId.current &&
              (m.users || []).some((u: any) => u && u.id === selfId.current)
            )
              enterOffice();
          }
          break;
        case "presence:join":
          if (m.roomId && m.user && m.user.id) {
            const arr = lastUsers.current[m.roomId] || [];
            if (!arr.some((u: any) => u.id === m.user.id))
              lastUsers.current[m.roomId] = [...arr, m.user];
            if (m.roomId === currentRoom.current) refreshClientRoster();
          }
          break;
        case "presence:leave":
          if (m.roomId) {
            lastUsers.current[m.roomId] = (lastUsers.current[m.roomId] || []).filter(
              (u: any) => u.id !== m.userId,
            );
            if (m.roomId === currentRoom.current) refreshClientRoster();
          }
          break;
        case "room:knock:queued":
          // server acknowledged our knock on the office; keep waiting to be admitted.
          if (m.roomId === officeRoom.current) {
            setInfo("");
            setPhase("knocking");
          }
          break;
        case "room:admitted":
          // Server already doJoin'd us to the office. Switch LiveKit foyer -> office.
          if (m.roomId === officeRoom.current) enterOffice();
          break;
        case "room:denied":
          // Overloaded: a mod-deny has NO reason; a scope/meeting rejection has one.
          // Only treat as the soft "advisor not free" while we are still KNOCKING.
          // An already-admitted (phase 'office') guest must NOT be silently bounced
          // to the foyer label while still A/V-connected to the office.
          if (phaseRef.current === "knocking") {
            setInfo("James is with someone just now. He'll come to the door when he's free.");
            setPhase("foyer");
          } else if (phaseRef.current === "office") {
            // a real ejection from an active consult: tear the office down, return to foyer.
            entered.current = false;
            resetOfficeYt();
            clearEntryTimers();
            setEntry("in");
            // released: the host stepped them back out (room:release); they may knock again.
            setInfo(
              m.reason === "released"
                ? "You're back in the waiting room. Knock when you'd like to come in again."
                : "The review has ended.",
            );
            setPhase("foyer");
            switchTo(foyerRoom.current).catch(() => {
              setErr("The review has ended.");
              setPhase("error");
            });
          } else {
            setErr("You don't have access to this meeting room.");
            setPhase("error");
          }
          break;
        case "room:lead":
          // The host is taking everyone in the office to a floor of the
          // building (api sockets/roomMod.ts): walk in there under the name we
          // came with, landing in the room they named (its Boardroom).
          if (m.roomId === officeRoom.current && m.lobby) {
            setInfo(`Taking you to ${m.lobbyName || "the next floor"}…`);
            leaving.current = true;
            void goToFloor(String(m.lobby), String(m.room || ""), name).then((problem) => {
              if (!problem) return;
              leaving.current = false;
              setInfo(problem);
            });
          }
          break;
        case "room:locked":
          // informational; the office may toggle while we wait.
          break;
        case "room:banned":
          setErr("You have been removed from this meeting.");
          setPhase("error");
          break;
        default:
          // The screen on the office wall (OfficeWall).
          if (YT_FRAMES.has(m.type) && m.roomId === officeRoom.current) officeYt(m);
          break;
      }
    };
    // A dropped chat socket must not kill a live LiveKit meeting; only a revoke (4001) ends it.
    sock.onclose = (e) => {
      if (e.code === 4001 && !leaving.current) {
        setErr("This guest session was revoked.");
        setPhase("error");
        return;
      }
      if (!leaving.current && ws.current === sock) scheduleReconnect(sock);
    };
  }

  const join = useCallback(async () => {
    if (joining.current) return;
    let inviteCode = invite || mintedInvite.current;
    // One office (James 2026-12-19): every way in leads to his own office on
    // Reply All, a coded link too (the website's badge hands those out). A
    // coded link once went on to the Review Room, where nobody was, and the
    // visitor waited there for good (2026-12-20). A name, then his office,
    // where they knock or walk in; the link still opens it out of hours.
    setPhase("connecting");
    setErr("");
    let st: any = null;
    try {
      st = await (await fetch(`${API}/office/status`)).json();
    } catch {}
    if (st?.doorRoom) {
      joining.current = true;
      try {
        const dr = await fetch(`${API}/office/door`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: name.trim(), invite: invite || undefined }),
        });
        const dj = await dr.json().catch(() => null);
        if (!dr.ok || !dj?.ok || !dj.roomId) {
          joining.current = false;
          setErr(
            dj?.message ||
              (dr.status === 429
                ? "Too many tries from here. Give it a few minutes."
                : "Couldn't open the door. Try again in a moment."),
          );
          setPhase("error");
          return;
        }
        try {
          localStorage.setItem("weered_user", JSON.stringify(dj.user));
          localStorage.setItem("weered_guest_lobby", String(dj.lobbyId || ""));
        } catch {}
        window.location.assign(`/room/${encodeURIComponent(String(dj.roomId))}`);
      } catch {
        joining.current = false;
        setErr("Couldn't reach the office. Try again in a moment.");
        setPhase("error");
      }
      return;
    }
    if (!inviteCode) {
      // No coded link: treat bare /foyer as a WALK-IN. While the office is open,
      // self-mint the same single-use invite the ECEB-site badge mints — the
      // foyer IS the door. Closed office = a polite hours card, not a dead end.
      try {
        if (!st) throw new Error("unreachable");
        // receiving: the hours, or James is in the office right now.
        if (!(st?.receiving ?? st?.open)) {
          setErr(
            st?.schedule
              ? `The office is receiving by appointment. Walk-in hours: ${st.schedule}.`
              : "The office is receiving by appointment just now.",
          );
          setPhase("error");
          return;
        }
        const wr = await fetch(`${API}/office/walkin`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: name.trim() || "Visitor" }),
        });
        const wj = await wr.json().catch(() => null);
        const m = String(wj?.url || "").match(/invite=([^&]+)/);
        if (!wr.ok || !m) {
          setErr("Couldn't open the door. Try again in a moment.");
          setPhase("error");
          return;
        }
        inviteCode = decodeURIComponent(m[1]);
        mintedInvite.current = inviteCode;
      } catch {
        setErr("Couldn't reach the office. Try again in a moment.");
        setPhase("error");
        return;
      }
    }
    joining.current = true;
    leaving.current = false;
    setPhase("connecting");
    setErr("");
    setInfo("");
    let joinEpoch = switchEpoch.current; // re-captured just before conn.connect
    try {
      const gr = await fetch(`${API}/auth/guest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteToken: inviteCode, name: name.trim() }),
      });
      if (!gr.ok) {
        throw new Error(
          gr.status === 410
            ? "This meeting link has expired."
            : gr.status === 409
              ? "This meeting link has already been used."
              : "This meeting link isn't valid.",
        );
      }
      const gd = await gr.json();
      token.current = gd.token;
      scope.current = gd.scope || {};
      selfId.current = (gd.user && gd.user.id) || "";
      // Mirror the host guard: a guest whose scope lacks foyer/office can never
      // correlate room:admitted (officeRoom would be the literal "-office").
      if (!scope.current.foyer || !scope.current.office) {
        throw new Error("This meeting link is missing its room scope.");
      }
      foyerRoom.current = scope.current.foyer || "";
      officeRoom.current = buildOfficeRoom(scope.current);
      // Persist under a neutral, host-agnostic key only (white-label surface).
      try {
        sessionStorage.setItem("foyer_guest", gd.token);
      } catch {}
      autoKnock.current = true; // knock as soon as the socket authenticates
      await connectWS();
      currentRoom.current = foyerRoom.current;
      setPhase("foyer"); // mount the stage so tiles have a container before tracks arrive
      // The arrival knock can be answered while this foyer connect is still in
      // flight (a fast admit calls switchTo -> conn.disconnect on the in-flight
      // Room, rejecting this await). That rejection must not kick an
      // already-admitted guest to the error gate: capture the switch epoch and
      // swallow the abort when a newer switch superseded us.
      joinEpoch = switchEpoch.current;
      const res = await conn.connect(foyerRoom.current, micOnRef.current);
      setMicOn(res.micOn); // reflect a denied mic in the toolbar
      if (micOnRef.current && !res.micOn) setMediaNote(mediaHelp("mic", conn.lastError("mic")));
      // roster now arrives via WS presence:state for the foyer
    } catch (e: any) {
      if (joinEpoch !== switchEpoch.current || phaseRef.current === "office") {
        // superseded by an admit-driven room switch: the office connection owns
        // the session now; this foyer abort is expected and non-fatal.
        return;
      }
      // a spent self-minted walk-in invite must not wedge retries: mint fresh next time
      if (!invite) mintedInvite.current = "";
      setErr(e?.message || "Could not join the meeting.");
      setPhase("error");
    } finally {
      joining.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invite, name]);

  const knock = () => {
    if (!officeRoom.current) return;
    setInfo("");
    setPhase("knocking"); // optimistic; confirmed by room:knock:queued
    sendWS({ type: "presence:join", roomId: officeRoom.current });
  };
  const cancelKnock = () => {
    // If the arrival knock hasn't been sent yet (auth still in flight), disarm it
    // so auth:ok doesn't knock on behalf of a guest who just cancelled.
    autoKnock.current = false;
    if (knockTimer.current) clearTimeout(knockTimer.current);
    knockTimer.current = null;
    // Leaving the office clears our pending knock (else leaves current room) per WS contract.
    sendWS({ type: "presence:leave", roomId: officeRoom.current });
    setInfo("");
    setPhase("foyer");
  };

  const toggleMic = async () => {
    const next = !micOn;
    const actual = await conn.setMic(next); // guarded: rejects when mic blocked
    setMicOn(actual);
    if (next && !actual) setMediaNote(mediaHelp("mic", conn.lastError("mic")));
    else if (actual) setMediaNote("");
  };
  const toggleCam = async () => {
    const next = !camOn;
    const actual = await conn.setCam(next);
    setCamOn(actual);
    if (next && !actual) setMediaNote(mediaHelp("cam", conn.lastError("cam")));
    else if (actual) setMediaNote("");
  };
  const toggleScreen = async () => {
    const next = !screenOn;
    const actual = await conn.setScreen(next);
    setScreenOn(actual);
    if (next && !actual) setInfo("Screen share was cancelled or blocked.");
  };
  const leave = () => {
    leaving.current = true;
    joining.current = false;
    autoKnock.current = false;
    if (knockTimer.current) clearTimeout(knockTimer.current);
    knockTimer.current = null;
    entered.current = false;
    resetOfficeYt();
    clearEntryTimers();
    setEntry("in");
    switchEpoch.current++; // invalidate any in-flight switch
    conn.disconnect();
    try {
      ws.current?.close();
    } catch {}
    currentRoom.current = "";
    setPhase("enter");
    setRoster([]);
    setMessages([]);
    setInfo("");
    setScreenOn(false);
    setCamOn(false);
  };
  const sendChat = () => {
    const b = chatInput.trim();
    if (!b || !ws.current) return;
    sendWS({ type: "chat:send", roomId: currentRoom.current, body: b });
    setChatInput("");
  };

  useEffect(
    () => () => {
      leaving.current = true;
      switchEpoch.current++;
      clearEntryTimers();
      if (knockTimer.current) clearTimeout(knockTimer.current);
      conn.disconnect();
      try {
        ws.current?.close();
      } catch {}
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // ---- gate screens (enter / connecting / error) ----
  if (phase === "enter" || phase === "connecting" || phase === "error") {
    return (
      <div style={S.center}>
        <div style={S.card}>
          {suite ? (
            <div style={{ display: "flex", justifyContent: "center", marginBottom: 14 }}>
              <FloorMark floor={suite} size={54} />
            </div>
          ) : (
            <svg
              width="26"
              height="26"
              viewBox="0 0 24 24"
              fill="none"
              stroke="rgba(163,180,202,.8)"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              style={{ display: "block", margin: "0 auto 14px" }}
            >
              <circle cx="12" cy="5" r="2.4" />
              <line x1="12" y1="7.4" x2="12" y2="21" />
              <line x1="7.5" y1="10.5" x2="16.5" y2="10.5" />
              <path d="M5 16a7 5 0 0 0 14 0" />
            </svg>
          )}
          <div style={S.kicker}>
            {suite ? "A suite at East Coast Employee Benefits" : "East Coast Employee Benefits"}
          </div>
          <h1 style={S.serifH}>{suite ? suite.name : title}</h1>
          {suite?.demo && (
            <div style={S.demoTag}>Demo suite · a made-up firm, to show what yours could be</div>
          )}
          {phase === "error" ? (
            <>
              <p style={{ ...S.err, marginTop: 14 }}>{err}</p>
              {/* Closed: book a time instead of a dead end (2026-11-16). */}
              {/appointment/.test(err) && (
                <a
                  href="/foyer/book"
                  style={{
                    ...S.btn,
                    display: "block",
                    textDecoration: "none",
                    textAlign: "center",
                    boxSizing: "border-box",
                    marginBottom: 8,
                  }}
                >
                  Book a time with James
                </a>
              )}
              <button
                style={/appointment/.test(err) ? { ...S.textBtn, width: "100%" } : S.btn}
                onClick={() => setPhase("enter")}
              >
                Try again
              </button>
            </>
          ) : phase === "connecting" ? (
            <p style={{ ...S.muted, marginTop: 16 }}>Showing you in…</p>
          ) : (
            <>
              <input
                style={S.input}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                maxLength={40}
                onKeyDown={(e) => e.key === "Enter" && (suite ? signInTo(suite) : join())}
                autoFocus
              />
              {suite ? (
                <button style={S.btn} onClick={() => signInTo(suite)}>
                  Sign in to go up
                </button>
              ) : (
                <button
                  style={{ ...S.btn, opacity: name.trim() ? 1 : 0.55 }}
                  onClick={join}
                  disabled={!name.trim()}
                >
                  {doorOpen ? "Walk in" : "Let James know you're here"}
                </button>
              )}
              {/* Two doors (James 2026-11-29: the line under the knock went
                  unseen). The gold one is James's private room; this one is
                  the open lobby, as plain to see. */}
              {commons && !memberName && (
                <>
                  <div style={S.orRule}>
                    <span style={S.orLine} />
                    or
                    <span style={S.orLine} />
                  </div>
                  <button style={S.ghostBtn} onClick={() => signInTo(commons)}>
                    {`Sign in to ${commons.name}`}
                    <span style={S.ghostSub}>Reply All: free, for people in the trade</span>
                  </button>
                </>
              )}
              {memberName && (commons || suite) && (
                <div style={S.members}>
                  <div style={S.orRule}>
                    <span style={S.orLine} />
                    members
                    <span style={S.orLine} />
                  </div>
                  <a style={S.memberBtn} href={`/lobby/${(suite || commons)!.id}`}>
                    Carry on as {memberName}
                  </a>
                </div>
              )}
              {!memberName && (ways.linkedin || ways.google || signinErr) && (
                <div style={S.members}>
                  <div style={S.orRule}>
                    <span style={S.orLine} />
                    members
                    <span style={S.orLine} />
                  </div>
                  <div style={S.membersRow}>
                    {ways.linkedin && (
                      <a
                        style={S.memberBtn}
                        href={`${API}/auth/linkedin${suite ? `?next=${encodeURIComponent(`/lobby/${suite.id}`)}` : ""}`}
                      >
                        Sign in with LinkedIn
                      </a>
                    )}
                    {ways.google && (
                      <a
                        style={S.memberBtn}
                        href={`${API}/auth/office/google${suite ? `?next=${encodeURIComponent(`/lobby/${suite.id}`)}` : ""}`}
                      >
                        Sign in with Google
                      </a>
                    )}
                  </div>
                  {signinErr && (
                    <p role="alert" style={S.membersErr}>
                      {signinErr}
                    </p>
                  )}
                </div>
              )}
              {/* The rest of the building, quietly: a suite is mostly reached
                  by its own link, and this is a client's door too. */}
              {!suite && memberName && suites.length > 0 && (
                <p style={S.alsoLine}>
                  Also in the building:{" "}
                  {suites.map((f, i) => (
                    <span key={f.id}>
                      {i > 0 && ", "}
                      <button
                        type="button"
                        style={S.inlineLink}
                        title={`Go up to ${f.name}`}
                        onClick={() => window.location.assign(`/lobby/${encodeURIComponent(f.id)}`)}
                      >
                        {f.name}
                      </button>
                      {f.demo ? " (demo suite)" : ""}
                    </span>
                  ))}
                </p>
              )}
              {suite && (
                <button
                  type="button"
                  style={{ ...S.textBtn, marginTop: 8 }}
                  onClick={leaveSuiteDoor}
                >
                  Here to see James Stirling? This way
                </button>
              )}
            </>
          )}
          <p style={S.foot}>
            {suite
              ? "East Coast Employee Benefits · Halifax, Nova Scotia"
              : "Private advisory office · Halifax, Nova Scotia"}
          </p>
        </div>
      </div>
    );
  }

  // ---- live stage (foyer / knocking / office) ----
  const inOffice = phase === "office";
  return (
    <div style={S.live} className="fx-hlive">
      <style>{HOST_MOBILE_CSS}</style>
      <style>{`
        .fx-ctl:hover{background:rgba(16,35,63,.07)!important;border-color:rgba(16,35,63,.42)!important}
        .fx-leave:hover{background:rgba(181,74,68,.1)!important;border-color:rgba(181,74,68,.45)!important;color:#9B3B36!important}
        .fx-row{transition:background-color 200ms}
        .fx-row:hover{background:rgba(255,255,255,.035)}
        .fx-send:hover{filter:brightness(1.06)}
        .fx-send:active{filter:brightness(.97)}
        .fx-input:focus{outline:none;border-color:rgba(198,161,91,.5)!important}
        @keyframes fxpulse{0%,100%{opacity:1}50%{opacity:.4}}
      `}</style>
      {/* Receiving: a ~700ms held door, then a single settled cross-fade. Visual only. */}
      {inOffice && entry !== "in" && (
        <div style={{ ...S.overlay, opacity: entry === "hold" ? 1 : 0 }}>
          <div style={{ textAlign: "center" }}>
            <div style={S.kicker}>East Coast Employee Benefits</div>
            <div style={S.serifH}>Welcome{name.trim() ? `, ${name.trim()}` : ""}.</div>
            <p style={S.parlourLine}>{doorOpen ? "Come on in." : "James will see you now."}</p>
          </div>
        </div>
      )}
      <div
        style={{
          ...S.fadeWrap,
          opacity: inOffice && entry === "hold" ? 0 : 1,
          // While the held-door overlay is up, the invisible room UI beneath must
          // not be clickable or tab-focusable.
          pointerEvents: inOffice && entry === "hold" ? "none" : "auto",
        }}
      >
        <header style={inOffice ? S.paperBar : S.bar} className="fx-hbar">
          {inOffice ? (
            <div style={S.letterhead}>
              <span style={S.seal}>
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#A8853F"
                  strokeWidth={1.6}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  style={{ display: "block" }}
                >
                  <circle cx="12" cy="5" r="2.4" />
                  <line x1="12" y1="7.4" x2="12" y2="21" />
                  <line x1="7.5" y1="10.5" x2="16.5" y2="10.5" />
                  <path d="M5 16a7 5 0 0 0 14 0" />
                </svg>
              </span>
              <div>
                <div style={S.lhKicker}>East Coast Employee Benefits</div>
                <div style={S.lhTitle}>
                  The Review Room
                  <span style={S.livePill}>
                    <span style={S.liveDot} />
                    Live
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div>
              <div style={S.kicker}>East Coast Employee Benefits</div>
              <div style={{ ...S.serifH, fontSize: 17, margin: "2px 0 0" }}>{title}</div>
            </div>
          )}
          <div style={{ display: "flex", gap: 8, alignItems: "center" }} className="fx-hbtns">
            <button
              className="fx-ctl"
              style={inOffice ? S.ctlPaper : S.ctl}
              onClick={toggleMic}
              title={micOn ? "Mute microphone" : "Unmute microphone"}
            >
              <IcMic on={micOn} />
              {micOn ? "Mute" : "Unmute"}
            </button>
            <button
              className="fx-ctl"
              style={inOffice ? S.ctlPaper : S.ctl}
              onClick={toggleCam}
              title={camOn ? "Stop your camera" : "Start your camera"}
            >
              <IcVideo on={camOn} />
              {camOn ? "Stop video" : "Start video"}
            </button>
            {screenOn || (canShareHere && screenRule.allowed) ? (
              <button
                className="fx-ctl"
                style={
                  inOffice
                    ? screenOn
                      ? { ...S.ctlPaper, ...S.ctlActive }
                      : S.ctlPaper
                    : { ...S.ctl, background: screenOn ? "#1E3A5F" : "#122A4A" }
                }
                onClick={toggleScreen}
                title={screenOn ? "Stop sharing your screen" : "Share your screen"}
              >
                <IcScreen />
                {screenOn ? "Stop sharing" : "Share screen"}
              </button>
            ) : (
              <span
                className="fx-ctl"
                style={{ ...(inOffice ? S.ctlPaper : S.ctl), opacity: 0.6, cursor: "help" }}
                title={canShareHere ? SHARE_NOTE.hostsTitle : SHARE_NOTE.phoneTitle}
              >
                <IcScreen />
                {canShareHere ? SHARE_NOTE.hosts : SHARE_NOTE.phone}
              </span>
            )}
            <button
              className="fx-ctl fx-leave"
              style={inOffice ? S.ctlPaper : S.ctl}
              onClick={leave}
              title="Leave the review"
            >
              <IcExit />
              Leave
            </button>
          </div>
        </header>
        <MediaNote text={mediaNote} onClose={() => setMediaNote("")} />

        <div style={S.body} className="fx-hbody">
          <main style={S.stage}>
            {!inOffice && (
              // The waiting room, full screen over a dimmed window (James
              // 2026-11-16: "make the Welcome Dan thing full screen. Have our
              // logo on it ... a faded overlay so you can see out the window").
              <div style={S.welcome} role="dialog" aria-label="Waiting for James">
                <style>{`@keyframes fx-knock{0%,80%,100%{opacity:.25;transform:translateY(0)}40%{opacity:1;transform:translateY(-3px)}}`}</style>
                <div style={S.welcomeInner}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/brand/eceb-logo-white.png?v=2"
                    alt="East Coast Employee Benefits"
                    style={{ height: 96, width: "auto", marginBottom: 26 }}
                  />
                  <div style={S.welcomeH}>Welcome{name.trim() ? `, ${name.trim()}` : ""}.</div>
                  <div style={S.welcomeRule} />
                  {(phase === "knocking" || autoKnock.current) && doorOpen ? (
                    /* An open door: the "knock" seats them; this shows for a beat. */
                    <p style={S.parlourLine}>{"The door's open. Walking you in…"}</p>
                  ) : phase === "knocking" || autoKnock.current ? (
                    /* autoKnock armed counts as knocking: the knock IS the arrival, so
                       the manual-button parlour must never flash during the WS
                       handshake window before auth:ok confirms it. */
                    <>
                      <p style={S.parlourLine}>{"We've let James know you're here."}</p>
                      <p style={S.parlourLine}>{"When he's ready, the door opens on its own."}</p>
                      <p style={S.parlourLine}>Your review is prepared and waiting.</p>
                      {info && <p style={{ ...S.parlourLine, color: INK_TEXT }}>{info}</p>}
                      <div style={S.knockDots} aria-hidden>
                        {[0, 1, 2].map((i) => (
                          <span
                            key={i}
                            style={{
                              ...S.knockDot,
                              animation: `fx-knock 1.4s ${i * 0.18}s infinite ease-in-out`,
                            }}
                          />
                        ))}
                      </div>
                      <div
                        style={{
                          display: "flex",
                          gap: 10,
                          justifyContent: "center",
                          marginTop: 8,
                          flexWrap: "wrap",
                        }}
                      >
                        <button
                          className="fx-ctl"
                          style={S.welcomeGhost}
                          onClick={() => setBookOpen(true)}
                        >
                          Book a time instead
                        </button>
                        <button style={S.textBtn} onClick={cancelKnock}>
                          Cancel
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p style={S.parlourLine}>{"Take a seat. Whenever you're ready:"}</p>
                      {info && <p style={{ ...S.parlourLine, color: INK_TEXT }}>{info}</p>}
                      <button style={{ ...S.btn, marginTop: 10, maxWidth: 340 }} onClick={knock}>
                        {"Let James know you're here"}
                      </button>
                      <div
                        style={{
                          display: "flex",
                          gap: 10,
                          justifyContent: "center",
                          marginTop: 14,
                          flexWrap: "wrap",
                        }}
                      >
                        <button
                          className="fx-ctl"
                          style={S.welcomeGhost}
                          onClick={() => setBookOpen(true)}
                        >
                          Book a time instead
                        </button>
                        <button style={S.textBtn} onClick={leave}>
                          Leave
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
            {inOffice && <PresentedPlanViewer getToken={() => token.current} accent={accent} />}
            <ScreenStage
              screenEl={screenEl}
              shares={shares}
              shownId={shownId}
              onShow={conn.showShare}
            />
            <Faces tilesEl={tilesEl} people={roster} selfId={selfId.current} show={inOffice} />
            {inOffice && <OfficeWall host={false} getToken={() => token.current} send={() => {}} />}
          </main>
          <aside style={S.side} className="fx-hside">
            <div style={{ padding: "12px 14px 4px" }}>
              <button
                className="fx-ctl"
                style={{ ...S.ctl, width: "100%", justifyContent: "center", borderColor: accent }}
                onClick={() => setBookOpen(true)}
              >
                Book a follow-up
              </button>
            </div>
            <div style={S.sideHead}>
              {inOffice ? "In the room" : "Reception"} ({roster.length})
            </div>
            <ul style={S.roster}>
              {roster.map((p) => {
                const nm = (p.name || "Guest").replace(/\(you\)/i, "").trim();
                const isYou = p.id === selfId.current;
                const initial = nm.trim().charAt(0).toUpperCase() || "·";
                return (
                  <li key={p.id} className="fx-row" style={S.rosterItem}>
                    <span style={S.medallion}>{initial}</span>
                    <span style={S.rosterName}>{nm}</span>
                    {isYou && <span style={S.youTag}>You</span>}
                    <span style={S.presDot} />
                  </li>
                );
              })}
            </ul>
            <div style={S.sideHead}>Chat</div>
            <div style={S.chat}>
              {messages.length === 0 && <div style={S.chatEmpty}>No messages yet.</div>}
              {messages.map((m) => (
                <div key={m.id} style={S.msg}>
                  <span style={S.msgName}>{m.name}</span>
                  <span style={S.msgBody}>{m.body}</span>
                </div>
              ))}
            </div>
            <div style={S.chatBar}>
              <input
                className="fx-input"
                style={S.chatInput}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Message"
                onKeyDown={(e) => e.key === "Enter" && sendChat()}
              />
              <button className="fx-send" style={S.send} onClick={sendChat}>
                Send
              </button>
            </div>
          </aside>
        </div>
      </div>
      {bookOpen && (
        <BookFollowUp
          host={false}
          getToken={() => token.current}
          defaultName={name}
          onClose={() => setBookOpen(false)}
        />
      )}
    </div>
  );
}

// ============================================================================
// HOST VIEW — two WS sockets (foyer presence + office ownership), one LiveKit
// room (the office). No name modal: name is decoded from the host jwt.
// ============================================================================
type HostPhase = "connecting" | "live" | "error";

function HostView({ jwt, title, accent }: { jwt: string; title: string; accent: string }) {
  const payload = decodeJwt(jwt);
  const scope: Scope = (payload && payload.scope) || {};
  const hostName: string = (payload && (payload.name || payload.sub)) || "Advisor";
  const hostId: string = (payload && payload.sub) || "eceb-host";
  const foyerRoom = scope.foyer || "";
  const officeRoom = buildOfficeRoom(scope);

  const [phase, setPhase] = useState<HostPhase>("connecting");
  const [err, setErr] = useState("");
  const [locked, setLocked] = useState(true); // host owns a locked office by default
  const [waiting, setWaiting] = useState<Person[]>([]); // foyer roster
  const [foyerMessages, setFoyerMessages] = useState<Msg[]>([]);
  const [knocks, setKnocks] = useState<Knock[]>([]);
  const [officeRoster, setOfficeRoster] = useState<Person[]>([]);
  // The participants list's open menu (James 2026-11-16: "No participants
  // list? Not even to navigate through a menu to?").
  const [menuFor, setMenuFor] = useState<string | null>(null);
  // Bookings (BookingPanel.tsx): the desk, and a follow-up for someone.
  const [deskOpen, setDeskOpen] = useState(false);
  // "Take everyone to a floor" (James 2026-12-05): the building's floors,
  // previews included (api GET /office/floors/all), and the one being led to.
  const [leadOpen, setLeadOpen] = useState(false);
  const [leadFloors, setLeadFloors] = useState<
    { id: string; name: string; preview: boolean; kind: string }[] | null
  >(null);
  const [leading, setLeading] = useState("");
  const [bookFor, setBookFor] = useState<{ name: string } | null>(null);
  useEffect(() => {
    if (!menuFor) return;
    const close = (e: MouseEvent) => {
      if (!(e.target as HTMLElement)?.closest?.("[data-person-menu]")) setMenuFor(null);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenuFor(null);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [menuFor]);
  const [officeMessages, setOfficeMessages] = useState<Msg[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(false);
  const [mediaNote, setMediaNote] = useState("");
  const [screenOn, setScreenOn] = useState(false);
  // The call's screen shares, and whether this person may share (James
  // 2026-12-12, lib/screenShare.ts). A phone's browser can't share at all.
  const [shares, setShares] = useState<ScreenShareItem[]>([]);
  const [shownId, setShownId] = useState<string | null>(null);
  const [screenRule, setScreenRule] = useState<{ allowed: boolean; policy: ScreenPolicy }>({
    allowed: true,
    policy: "all",
  });
  const [canShareHere, setCanShareHere] = useState(true);
  useEffect(() => setCanShareHere(deviceCanShare()), []);

  const foyerWS = useRef<WebSocket | null>(null);
  const officeWS = useRef<WebSocket | null>(null);
  const tilesEl = useRef<HTMLDivElement | null>(null);
  const screenEl = useRef<HTMLDivElement | null>(null);
  const leaving = useRef(false);
  const started = useRef(false);

  // Phone for camera and mic, the PC to run the meeting (James 2026-11-16:
  // "I'll just want to be using my phone for cam and mic like I do for
  // teams"). Each tab is its own device in the call; on the PC, companion
  // mode turns its mic, camera and speakers off so the phone's mic never
  // hears the client back out of the PC (no echo).
  const device = useRef(
    (() => {
      try {
        let d = sessionStorage.getItem("eceb_device");
        if (!d) {
          d = Math.random().toString(36).slice(2, 10);
          sessionStorage.setItem("eceb_device", d);
        }
        return d;
      } catch {
        return Math.random().toString(36).slice(2, 10);
      }
    })(),
  );
  // Companion is for the PC. On a phone it would silence the very device that
  // carries the camera and mic, and the setting sticks, so a phone never has it
  // (and loses one left over from before; its button is hidden there too).
  const [companion, setCompanion] = useState(() => {
    try {
      if (window.matchMedia("(max-width: 760px)").matches) {
        localStorage.removeItem("eceb_companion");
        return false;
      }
      return localStorage.getItem("eceb_companion") === "1";
    } catch {
      return false;
    }
  });
  const companionRef = useRef(companion);
  // The phone, as the PC sees it, and the phone's handler for the PC's asks.
  const [twin, setTwin] = useState<Twin>(NO_TWIN);
  const twinRef = useRef<Twin>(NO_TWIN);
  const onControlRef = useRef<(cmd: { mic?: boolean; cam?: boolean }) => void>(() => {});

  const conn = useRef(
    makeRoomConn({
      getToken: () => jwt,
      tilesEl: () => tilesEl.current,
      screenEl: () => screenEl.current,
      device: device.current,
      silent: () => companionRef.current,
      onControl: (cmd) => onControlRef.current(cmd),
      onTwin: (t) => {
        twinRef.current = t;
        setTwin(t);
      },
      selfLabel: () => hostName,
      onScreens: (list, id) => {
        setShares(list);
        setShownId(id);
      },
      onScreenRule: setScreenRule,
      onRoster: () => {}, // office roster comes from WS presence:state, not LiveKit
      onDropped: () => {
        if (!leaving.current) {
          setErr("The consult connection dropped.");
          setPhase("error");
        }
      },
      onLocalScreenEnd: () => setScreenOn(false),
      leavingRef: leaving,
    }),
  ).current;

  const sendOffice = (m: any) => {
    try {
      officeWS.current?.send(JSON.stringify(m));
    } catch {}
  };
  const sendFoyer = (m: any) => {
    try {
      foyerWS.current?.send(JSON.stringify(m));
    } catch {}
  };
  void sendFoyer; // reserved for host->foyer broadcasts; keep the symmetric helper

  const openLead = async () => {
    setLeadOpen((o) => !o);
    if (leadFloors) return;
    try {
      const r = await fetch(`${API}/office/floors/all`, {
        headers: { Authorization: `Bearer ${jwt}` },
        credentials: "include",
      });
      const j = await r.json();
      setLeadFloors(j?.ok && Array.isArray(j.floors) ? j.floors : []);
    } catch {
      setLeadFloors([]);
    }
  };
  const leadTo = (id: string) => {
    if (leading) return;
    setLeading(id);
    setLeadOpen(false);
    sendOffice({ type: "room:lead", roomId: officeRoom, lobby: id });
  };

  // Track foyer roster from presence:state / presence:join / presence:leave.
  function applyFoyerState(users: any[]) {
    setWaiting(toPeople(users, hostId, true)); // exclude the host himself from his waiting room
  }

  // The host's sockets come back on their own after a drop (a server restart:
  // every deploy) and rejoin their room. Before, the page looked fine while the
  // server had James out of the office: the ECEB site said "Office closed" and
  // knocks went nowhere until a reload (James 2026-11-16).
  async function openSocket(
    roomId: string,
    handlers: (sock: WebSocket, m: any) => void,
    ref: { current: WebSocket | null },
    tries = 0,
  ): Promise<WebSocket> {
    const tr = await fetch(`${API}/auth/ws-ticket`, {
      headers: { Authorization: `Bearer ${jwt}` },
    });
    if (!tr.ok) throw new Error("Couldn't connect.");
    const { ticket } = await tr.json();
    const sock = new WebSocket(wsBase());
    sock.onopen = () => sock.send(JSON.stringify({ type: "auth:hello", token: ticket }));
    sock.onmessage = (ev) => {
      let m: any;
      try {
        m = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (m.type === "auth:ok") {
        sock.send(JSON.stringify({ type: "presence:join", roomId }));
        return;
      }
      if (m.type === "auth:fail") {
        try {
          sock.close();
        } catch {}
        setErr("This host session has ended. Please reopen the office.");
        setPhase("error");
        return;
      }
      handlers(sock, m);
    };
    sock.onclose = (e) => {
      if (e.code === 4001 && !leaving.current) {
        setErr("This host session was revoked.");
        setPhase("error");
        return;
      }
      if (leaving.current || ref.current !== sock) return;
      const again = (n: number) =>
        setTimeout(
          () => {
            if (leaving.current || ref.current !== sock) return;
            openSocket(roomId, handlers, ref, n)
              .then((next) => {
                if (ref.current === sock) ref.current = next;
              })
              .catch(() => again(n + 1));
          },
          Math.min(15000, 1000 * 2 ** Math.min(n, 4)),
        );
      again(tries);
    };
    ref.current = sock;
    return sock;
  }

  const start = useCallback(async () => {
    if (started.current) return;
    started.current = true;
    leaving.current = false;
    setPhase("connecting");
    setErr("");
    if (!foyerRoom || !scope.office) {
      setErr("This host link is missing its room scope.");
      setPhase("error");
      return;
    }
    try {
      // FOYER socket: see who is waiting (roster + chat). Presence only.
      await openSocket(
        foyerRoom,
        (_sock, m) => {
          switch (m.type) {
            case "presence:state":
              if (m.roomId === foyerRoom) applyFoyerState(m.users);
              break;
            case "presence:join":
              // reject synthetic/system users + the host himself.
              if (
                m.roomId === foyerRoom &&
                m.user &&
                m.user.id &&
                m.user.id !== "operator" &&
                m.user.id !== hostId &&
                m.user.role !== "SYSTEM"
              )
                setWaiting((w) =>
                  w.some((x) => x.id === m.user.id)
                    ? w
                    : [...w, { id: m.user.id, name: m.user.name || "Guest" }],
                );
              break;
            case "presence:leave":
              if (m.roomId === foyerRoom) setWaiting((w) => w.filter((x) => x.id !== m.userId));
              break;
            case "chat:new":
              setFoyerMessages((x) => pushMsg(x, m));
              break;
            default:
              break;
          }
        },
        foyerWS,
      );

      // OFFICE socket: host OWNS it -> joins the locked room directly. Receives knocks;
      // sends admit/deny/lock/unlock here.
      //
      // LOAD-BEARING SERVER ASSUMPTION: the ?host= identity must be seeded as
      // OWNER/mod of `<office>-office` so presence:join resolves to doJoin (not a
      // knock) and isModOrOwner is true for admit/deny/lock. If that guarantee
      // fails, the server replies room:knock:queued / room:denied instead of
      // presence:state — so we surface a HARD error rather than hang on an empty
      // office the host can never enter or moderate.
      await openSocket(
        officeRoom,
        (_sock, m) => {
          switch (m.type) {
            case "presence:state":
              if (m.roomId === officeRoom) {
                setOfficeRoster(toPeople(m.users, hostId, false));
                if (typeof m.locked === "boolean") setLocked(m.locked);
              }
              break;
            case "presence:join":
              if (m.roomId === officeRoom && m.user && m.user.id && m.user.id !== "operator")
                setOfficeRoster((r) =>
                  r.some((x) => x.id === m.user.id)
                    ? r
                    : [
                        ...r,
                        {
                          id: m.user.id,
                          name:
                            m.user.id === hostId
                              ? `${m.user.name || "You"} (you)`
                              : m.user.name || "Guest",
                          guest: m.user.id !== hostId && isVisitor(m.user),
                        },
                      ],
                );
              break;
            case "presence:leave":
              if (m.roomId === officeRoom)
                setOfficeRoster((r) => r.filter((x) => x.id !== m.userId));
              break;
            case "room:adminState":
              // surfaces knocks queued before we were connected
              if (m.roomId === officeRoom && Array.isArray(m.knocks)) {
                setKnocks((prev) => {
                  const merged = [...prev];
                  for (const k of m.knocks) {
                    if (k && k.userId && !merged.some((x) => x.id === k.userId))
                      merged.push({ id: k.userId, name: k.name || "Guest" });
                  }
                  return merged;
                });
                if (typeof m.locked === "boolean") setLocked(m.locked);
              }
              break;
            case "room:lead":
              // Our own lead, echoed: everyone has heard; the host goes too.
              if (m.roomId === officeRoom && m.lobby) {
                leaving.current = true;
                void goToFloor(String(m.lobby), String(m.room || ""), hostName).then((problem) => {
                  if (!problem) return;
                  leaving.current = false;
                  setLeading("");
                  setErr(problem);
                });
              }
              break;
            case "room:knock":
              if (m.roomId === officeRoom && m.user && m.user.id)
                setKnocks((k) =>
                  k.some((x) => x.id === m.user.id)
                    ? k
                    : [...k, { id: m.user.id, name: m.user.name || "Guest" }],
                );
              break;
            case "room:locked":
              if (m.roomId === officeRoom && typeof m.locked === "boolean") setLocked(m.locked);
              break;
            case "chat:new":
              setOfficeMessages((x) => pushMsg(x, m));
              break;
            case "youtube:state":
            case "youtube:load":
            case "youtube:play":
            case "youtube:pause":
            case "youtube:stop":
              if (m.roomId === officeRoom) officeYt(m);
              break;
            // Defensive: if the server did NOT recognize us as owner of the office,
            // our presence:join is parked as a knock or rejected. Make that visible.
            case "room:knock:queued":
            case "room:denied":
              if (m.roomId === officeRoom) {
                leaving.current = true;
                setErr("Couldn't take ownership of the office. Check the host link.");
                setPhase("error");
              }
              break;
            default:
              break;
          }
        },
        officeWS,
      );

      // Host LiveKit -> the office.
      const res = await conn.connect(officeRoom, micOn && !companionRef.current);
      if (leaving.current) return; // teardown happened while connecting
      setMicOn(res.micOn); // reflect a denied/absent mic in the toolbar
      if (micOn && !companionRef.current && !res.micOn)
        setMediaNote(mediaHelp("mic", conn.lastError("mic")));
      // office roster arrives via WS presence:state
      setPhase("live");
    } catch (e: any) {
      if (leaving.current) return;
      setErr(e?.message || "Could not open the office.");
      setPhase("error");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foyerRoom, officeRoom]);

  useEffect(() => {
    void start();
    return () => {
      leaving.current = true;
      started.current = false; // re-arm so a StrictMode remount can re-run start()
      conn.disconnect();
      try {
        foyerWS.current?.close();
      } catch {}
      try {
        officeWS.current?.close();
      } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // mod actions resolve roomId from the OFFICE socket's joined room — userId is flat top-level.
  const admit = (id: string) => {
    sendOffice({ type: "room:admit", userId: id });
    setKnocks((k) => k.filter((x) => x.id !== id));
    // self-heal: re-sync the authoritative knocks[] in case the admit didn't take.
    sendOffice({ type: "room:adminState", roomId: officeRoom });
  };
  const deny = (id: string) => {
    sendOffice({ type: "room:deny", userId: id });
    setKnocks((k) => k.filter((x) => x.id !== id));
    sendOffice({ type: "room:adminState", roomId: officeRoom });
  };
  // Walk-ins (api lib/officeDoor.ts): on, the door is open while you're free and
  // closes behind the first visitor, so nobody walks into a meeting; it opens
  // again when they leave. Off, everyone knocks. Kept with the office's hours,
  // so it holds across visits; `locked` (from presence) is the door right now.
  const [walkIn, setWalkIn] = useState<boolean | null>(null);
  useEffect(() => {
    if (phase !== "live" || walkIn !== null) return;
    fetch(`${API}/office/status`, { cache: "no-store" })
      .then((r) => r.json())
      .then((st) => setWalkIn(!!st?.walkIn))
      .catch(() => {});
  }, [phase, walkIn]);
  const toggleWalkIn = async () => {
    const next = !walkIn;
    setWalkIn(next); // optimistic; the reply is the truth
    try {
      const r = await fetch(`${API}/office/set`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${jwt}` },
        body: JSON.stringify({ walkIn: next }),
      });
      const j = await r.json();
      if (r.ok && typeof j?.walkIn === "boolean") setWalkIn(j.walkIn);
      else setWalkIn(!next);
    } catch {
      setWalkIn(!next);
    }
  };

  const setMicTo = async (next: boolean) => {
    const actual = await conn.setMic(next);
    setMicOn(actual);
    if (next && !actual) setMediaNote(mediaHelp("mic", conn.lastError("mic")));
    else if (actual) setMediaNote("");
  };
  const setCamTo = async (next: boolean) => {
    const actual = await conn.setCam(next);
    setCamOn(actual);
    if (next && !actual) setMediaNote(mediaHelp("cam", conn.lastError("cam")));
    else if (actual) setMediaNote("");
  };
  // This device is the phone and the PC asked: do it here. Never while this
  // device is itself the quiet one (companion), which is the PC.
  onControlRef.current = (cmd) => {
    if (companionRef.current) return;
    if (typeof cmd.mic === "boolean" && cmd.mic !== micOn) void setMicTo(cmd.mic);
    if (typeof cmd.cam === "boolean" && cmd.cam !== camOn) void setCamTo(cmd.cam);
  };
  // In companion mode the PC's Mute and Start video work the phone.
  // One pending check per button: a Stop's 6-second check must not fire after a
  // quick Start (it then saw the camera on and said "didn't turn its camera off").
  const askTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const askPhone = async (k: "mic" | "cam") => {
    clearTimeout(askTimers.current[k]);
    const want = !twinRef.current[k];
    if (!(await conn.control({ [k]: want }))) {
      setMediaNote("Your phone isn't in the office. Open your host link on the phone first.");
      return;
    }
    setMediaNote("");
    askTimers.current[k] = setTimeout(() => {
      if (companionRef.current && twinRef.current.present && twinRef.current[k] !== want)
        setMediaNote(
          `Your phone didn't turn its ${k === "mic" ? "microphone" : "camera"} ${want ? "on" : "off"}. Keep the office open on the phone with its screen on, and check the phone for a permission prompt.`,
        );
    }, 6000);
  };
  const toggleMic = () => (companion ? askPhone("mic") : setMicTo(!micOn));
  const toggleCam = () => (companion ? askPhone("cam") : setCamTo(!camOn));
  const toggleCompanion = async () => {
    const next = !companion;
    setCompanion(next);
    companionRef.current = next;
    try {
      localStorage.setItem("eceb_companion", next ? "1" : "0");
    } catch {}
    document
      .querySelectorAll<HTMLAudioElement>("audio[data-lk-audio]")
      .forEach((a) => (a.muted = next));
    if (next) setMediaNote("");
    if (next) {
      if (micOn) setMicOn(await conn.setMic(false));
      if (camOn) setCamOn(await conn.setCam(false));
    }
  };
  const toggleScreen = async () => {
    const next = !screenOn;
    const actual = await conn.setScreen(next);
    setScreenOn(actual);
  };
  const [copied, setCopied] = useState(false);
  const copyGuestLink = async () => {
    try {
      await navigator.clipboard.writeText(GUEST_LINK);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {}
  };
  const sendOfficeChat = () => {
    const b = chatInput.trim();
    if (!b) return;
    sendOffice({ type: "chat:send", roomId: officeRoom, body: b });
    setChatInput("");
  };

  if (phase === "connecting" || phase === "error") {
    return (
      <div style={S.center}>
        <div style={S.card}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/eceb-logo-white.png?v=2"
            alt="East Coast Employee Benefits"
            style={{ height: 62, width: "auto", display: "inline-block", verticalAlign: "middle" }}
          />
          <div style={{ ...S.wordmarkSub, color: accent, marginBottom: 16 }}>{title}</div>
          {phase === "error" ? (
            <>
              <p style={S.err}>{err}</p>
              <button
                style={S.btn}
                onClick={() => {
                  started.current = false;
                  leaving.current = false;
                  void start();
                }}
              >
                Try again
              </button>
            </>
          ) : (
            <p style={S.muted}>Opening your office…</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div style={S.live} className="fx-hlive">
      <style>{HOST_MOBILE_CSS}</style>
      <header style={S.bar} className="fx-hbar">
        <div style={{ lineHeight: 1.15 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/eceb-logo-white.png?v=2"
            alt="East Coast Employee Benefits"
            style={{ height: 58, width: "auto", display: "inline-block", verticalAlign: "middle" }}
          />
          <div style={{ ...S.wordmarkSub, color: accent }}>
            {title} · {hostName}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }} className="fx-hbtns">
          {/* The one link a client needs (James 2026-11-11). */}
          <button style={{ ...S.ctl, color: "#D9B878" }} onClick={copyGuestLink} title={GUEST_LINK}>
            {copied ? "Link copied" : "Copy guest link"}
          </button>
          <button
            style={{ ...S.ctl, color: walkIn ? "#D9B878" : INK_TEXT }}
            onClick={() => void toggleWalkIn()}
            disabled={walkIn === null}
            title={
              walkIn
                ? "On: while you're free, visitors walk straight in, and the door closes behind them so nobody walks into a meeting. Click to make everyone knock."
                : "Off: everyone knocks and you let them in. Click to let visitors walk in while you're free."
            }
          >
            {walkIn === null
              ? "Walk-ins…"
              : walkIn
                ? locked
                  ? "Walk-ins on · door shut"
                  : "Walk-ins on"
                : "Walk-ins off: they knock"}
          </button>
          <span style={{ position: "relative", display: "inline-flex" }}>
            <button
              style={{ ...S.ctl, ...(leading ? { color: "#D9B878" } : {}) }}
              onClick={() => void openLead()}
              disabled={!!leading}
              title="Take everyone in the office to a floor of the building: they walk in with you, to its Boardroom"
            >
              {leading ? "Taking everyone…" : "Take everyone to…"}
            </button>
            {leadOpen && (
              <div role="menu" style={S.leadMenu}>
                {leadFloors === null && <div style={S.leadNote}>Loading the floors…</div>}
                {leadFloors?.length === 0 && <div style={S.leadNote}>No floors open.</div>}
                {leadFloors?.map((f) => (
                  <button
                    key={f.id}
                    role="menuitem"
                    style={S.leadItem}
                    onClick={() => leadTo(f.id)}
                  >
                    {f.name}
                    <small style={{ display: "block", opacity: 0.6, fontSize: 11 }}>
                      {f.kind === "commons"
                        ? "Open floor"
                        : f.preview
                          ? "Preview · by its own link"
                          : "Suite"}
                    </small>
                  </button>
                ))}
              </div>
            )}
          </span>
          <button
            style={S.ctl}
            onClick={() => setDeskOpen(true)}
            title="Follow-ups, your hours, and the Outlook calendar"
          >
            Bookings
          </button>
          <button
            className="fx-hcomp"
            style={{ ...S.ctl, ...(companion ? { color: "#D9B878", borderColor: "#A8853F" } : {}) }}
            onClick={() => void toggleCompanion()}
            title={
              companion
                ? "On: this device's mic, camera and sound are off; your phone carries them. Click to use this device's own."
                : "Use your phone for camera and mic: open the office on your phone too, then turn this on here. This device goes quiet so there's no echo."
            }
          >
            {companion ? "Phone is cam & mic" : "Use phone for cam & mic"}
          </button>
          <button
            style={{ ...S.ctl, opacity: companion && !twin.present ? 0.45 : 1 }}
            onClick={() => void toggleMic()}
            disabled={companion && !twin.present}
            title={
              companion
                ? twin.present
                  ? "Your phone's microphone"
                  : "Open your host link on the phone first"
                : undefined
            }
          >
            {companion ? (twin.mic ? "Mute phone" : "Unmute phone") : micOn ? "Mute" : "Unmute"}
          </button>
          <button
            style={{ ...S.ctl, opacity: companion && !twin.present ? 0.45 : 1 }}
            onClick={() => void toggleCam()}
            disabled={companion && !twin.present}
            title={
              companion
                ? twin.present
                  ? "Your phone's camera"
                  : "Open your host link on the phone first"
                : undefined
            }
          >
            {companion
              ? twin.cam
                ? "Stop phone video"
                : "Start phone video"
              : camOn
                ? "Stop video"
                : "Start video"}
          </button>
          {screenOn || canShareHere ? (
            <button
              style={{ ...S.ctl, background: screenOn ? "#1E3A5F" : "#122A4A" }}
              onClick={toggleScreen}
            >
              {screenOn ? "Stop sharing" : "Share screen"}
            </button>
          ) : (
            <span style={{ ...S.ctl, opacity: 0.6, cursor: "help" }} title={SHARE_NOTE.phoneTitle}>
              {SHARE_NOTE.phone}
            </span>
          )}
          {canShareHere && (
            <select
              aria-label="Who can share a screen"
              title="Who can share a screen in this call"
              value={screenRule.policy}
              onChange={(e) =>
                sendOffice({
                  type: "voice:screen",
                  roomId: officeRoom,
                  mode: e.target.value === "hosts" ? "hosts" : "all",
                })
              }
              style={{ ...S.ctl, cursor: "pointer" }}
            >
              <option value="all">Anyone can share</option>
              <option value="hosts">Only I can share</option>
            </select>
          )}
        </div>
      </header>
      <MediaNote text={mediaNote} onClose={() => setMediaNote("")} />

      <div style={S.body} className="fx-hbody">
        {/* The stage: the plan you present, a shared screen, the faces. With
            nothing on it, the view. */}
        <main style={S.stage}>
          <div className="fx-hdesk">
            <PlanModule jwt={jwt} accent={accent} />
          </div>
          <ScreenStage
            screenEl={screenEl}
            shares={shares}
            shownId={shownId}
            onShow={conn.showShare}
            canStop={(x) => !x.local && userOfIdentity(x.id) !== hostId}
            onStop={(id) =>
              sendOffice({ type: "voice:unshare", roomId: officeRoom, userId: userOfIdentity(id) })
            }
          />
          <Faces tilesEl={tilesEl} people={officeRoster} selfId={hostId} show />
          <div className="fx-hdesk">
            <OfficeWall
              host
              getToken={() => jwt}
              send={(f) => sendOffice({ ...f, roomId: officeRoom })}
            />
          </div>
        </main>

        <aside style={S.side} className="fx-hside">
          <div style={S.sideHead}>In the office ({officeRoster.length})</div>
          <ul style={S.roster}>
            {officeRoster.map((p) => {
              const nm = (p.name || "Guest").replace(/\(you\)/i, "").trim();
              const isYou = p.id === hostId;
              return (
                <li
                  key={p.id}
                  className="fx-row"
                  data-person-menu
                  style={{ ...S.rosterItem, flexWrap: "wrap" }}
                >
                  <span style={S.medallion}>{nm.charAt(0).toUpperCase() || "·"}</span>
                  <span style={S.rosterName}>{nm}</span>
                  {isYou && <span style={S.youTag}>You</span>}
                  {p.guest && (
                    <button
                      style={S.dots}
                      aria-haspopup="menu"
                      aria-expanded={menuFor === p.id}
                      aria-label={`Options for ${nm}`}
                      title="Options"
                      onClick={() => setMenuFor(menuFor === p.id ? null : p.id)}
                    >
                      ⋯
                    </button>
                  )}
                  <span style={S.presDot} />
                  {menuFor === p.id && (
                    <div role="menu" style={S.menu}>
                      <button
                        role="menuitem"
                        className="fx-row"
                        style={S.menuItem}
                        onClick={() => {
                          sendOffice({ type: "room:release", userId: p.id });
                          setMenuFor(null);
                        }}
                      >
                        Send to the waiting room
                      </button>
                      <button
                        role="menuitem"
                        className="fx-row"
                        style={S.menuItem}
                        onClick={() => {
                          setBookFor({ name: nm });
                          setMenuFor(null);
                        }}
                      >
                        Book a follow-up
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <div style={{ ...S.chat, maxHeight: 220 }}>
            {officeMessages.length === 0 && <div style={S.chatEmpty}>No messages yet.</div>}
            {officeMessages.map((m) => (
              <div key={m.id} style={S.msg}>
                <span style={S.msgName}>{m.name}</span>
                <span style={S.msgBody}>{m.body}</span>
              </div>
            ))}
          </div>
          <div style={S.chatBar}>
            <input
              style={S.chatInput}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Message the consult"
              onKeyDown={(e) => e.key === "Enter" && sendOfficeChat()}
            />
            <button style={S.send} onClick={sendOfficeChat}>
              Send
            </button>
          </div>
          <div style={S.sideHead}>Knocks ({knocks.length})</div>
          <ul style={S.roster}>
            {knocks.length === 0 && (
              <li style={{ ...S.rosterItem, color: MUTED_TEXT }}>No one knocking.</li>
            )}
            {knocks.map((k) => (
              <li
                key={k.id}
                style={{
                  ...S.rosterItem,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <span>{k.name}</span>
                <span style={{ display: "flex", gap: 6 }}>
                  <button style={S.miniBtn} onClick={() => admit(k.id)}>
                    Admit
                  </button>
                  <button style={S.miniBtnQuiet} onClick={() => deny(k.id)}>
                    Deny
                  </button>
                </span>
              </li>
            ))}
          </ul>

          <div style={S.sideHead}>Waiting room ({waiting.length})</div>
          <ul style={S.roster}>
            {waiting.length === 0 && (
              <li style={{ ...S.rosterItem, color: MUTED_TEXT }}>No one waiting.</li>
            )}
            {waiting.map((p) => (
              <li key={p.id} style={S.rosterItem}>
                {p.name}
              </li>
            ))}
          </ul>

          <div style={S.sideHead}>Waiting-room chat</div>
          <div style={S.chat}>
            {foyerMessages.map((m) => (
              <div key={m.id} style={S.msg}>
                <b style={S.msgName}>{m.name}:</b> {m.body}
              </div>
            ))}
          </div>
        </aside>
      </div>
      {deskOpen && (
        <BookingsDesk
          getToken={() => jwt}
          onClose={() => setDeskOpen(false)}
          onBook={() => {
            setDeskOpen(false);
            setBookFor({ name: "" });
          }}
        />
      )}
      {bookFor && (
        <BookFollowUp
          host
          getToken={() => jwt}
          defaultName={bookFor.name}
          onClose={() => setBookFor(null)}
        />
      )}
    </div>
  );
}

// ============================================================================
// Client-room control glyphs — stroke icons matched to the anchor's line weight.
function IcMic({ on }: { on: boolean }) {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <rect x="9" y="2.5" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0" />
      <line x1="12" y1="18" x2="12" y2="21.5" />
      {!on && <line x1="3.5" y1="3" x2="20.5" y2="21" />}
    </svg>
  );
}
function IcVideo({ on }: { on: boolean }) {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <rect x="3" y="6" width="13" height="12" rx="2" />
      <path d="M16 10l5-2.5v9L16 14" />
      {!on && <line x1="3.5" y1="3.5" x2="20.5" y2="20.5" />}
    </svg>
  );
}
function IcScreen() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <rect x="3" y="4" width="18" height="13" rx="2" />
      <line x1="9" y1="21" x2="15" y2="21" />
      <line x1="12" y1="17" x2="12" y2="21" />
    </svg>
  );
}
function IcExit() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <path d="M14 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
      <path d="M10 8l-4 4 4 4" />
      <line x1="6" y1="12" x2="15" y2="12" />
    </svg>
  );
}

/** Frosted glass in front of the office window: the panels, the door, the desk. */
const GLASS: CSSProperties = {
  background: "rgba(9,23,42,.6)",
  backdropFilter: "blur(18px) saturate(1.25)",
  WebkitBackdropFilter: "blur(18px) saturate(1.25)",
  border: "1px solid rgba(255,255,255,.09)",
  boxShadow: "inset 0 1px 0 rgba(255,255,255,.07), 0 24px 60px rgba(0,0,0,.4)",
};

const S: Record<string, CSSProperties> = {
  // The Review Room shell: ink-navy ground, milled panels, hairline rules,
  // satin brass used once per surface, serif figures with tabular numerals.
  wordmark: {
    fontFamily: SERIF,
    fontSize: 17,
    fontWeight: 400,
    color: INK_TEXT,
    letterSpacing: ".01em",
  },
  wordmarkSub: {
    fontSize: 10.5,
    fontWeight: 600,
    letterSpacing: ".18em",
    textTransform: "uppercase",
    marginTop: 2,
    fontFamily: UIFONT,
  },
  kicker: {
    fontFamily: UIFONT,
    fontSize: 10.5,
    fontWeight: 600,
    letterSpacing: ".22em",
    textTransform: "uppercase",
    color: MUTED_TEXT,
  },
  serifH: {
    fontFamily: SERIF,
    fontSize: 26,
    fontWeight: 400,
    color: INK_TEXT,
    letterSpacing: ".01em",
    margin: "10px 0 6px",
    fontVariantNumeric: "tabular-nums lining-nums",
  },
  parlourLine: {
    fontFamily: UIFONT,
    fontSize: 15.5,
    color: MUTED_TEXT,
    margin: "0 0 8px",
    lineHeight: 1.55,
  },
  foot: { marginTop: 18, marginBottom: 0, fontSize: 12, color: MUTED_TEXT, fontFamily: UIFONT },
  // Every surface is glass in front of the window (OfficeWindow, 2026-11-11).
  center: {
    minHeight: "100vh",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "transparent",
    color: INK_TEXT,
    fontFamily: UIFONT,
  },
  card: {
    width: 400,
    maxWidth: "92vw",
    ...GLASS,
    borderRadius: 12,
    padding: "36px 36px 28px",
    textAlign: "center",
  },
  h1: { fontSize: 20, margin: "0 0 14px" },
  muted: { color: MUTED_TEXT, fontSize: 14, margin: "0 0 16px" },
  err: { color: INK_TEXT, fontSize: 14, margin: "0 0 16px", lineHeight: 1.55 },
  input: {
    width: "100%",
    boxSizing: "border-box",
    padding: "10px 12px",
    borderRadius: 4,
    border: "1px solid #1E3A5F",
    background: "#0A1D35",
    color: INK_TEXT,
    fontSize: 15,
    fontFamily: UIFONT,
    marginTop: 16,
    marginBottom: 12,
  },
  btn: {
    width: "100%",
    padding: "11px 12px",
    borderRadius: 4,
    border: "1px solid #A8853F",
    background: GOLD_GRAD,
    color: PAPER_INK,
    fontWeight: 600,
    fontSize: 15,
    fontFamily: UIFONT,
    cursor: "pointer",
    transition: `opacity 260ms ${EASE}`,
  },
  ghostBtn: {
    width: "100%",
    padding: "10px 12px",
    borderRadius: 4,
    border: "1px solid rgba(198,161,91,.55)",
    background: "rgba(10,29,53,.35)",
    color: "#D9B878",
    fontWeight: 600,
    fontSize: 15,
    fontFamily: UIFONT,
    cursor: "pointer",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 3,
    transition: `opacity 260ms ${EASE}`,
  },
  ghostSub: { fontSize: 12, fontWeight: 400, color: MUTED_TEXT },
  orRule: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    margin: "12px 0 10px",
    fontSize: 12,
    color: MUTED_TEXT,
    fontFamily: UIFONT,
  },
  orLine: { flex: 1, height: 1, background: "rgba(163,180,202,.25)" },
  demoTag: {
    margin: "-4px auto 14px",
    fontSize: 12,
    color: "#D9B878",
    fontFamily: UIFONT,
  },
  members: { marginTop: 2 },
  membersRow: { display: "flex", gap: 8, flexWrap: "wrap" },
  memberBtn: {
    display: "block",
    flex: "1 1 150px",
    padding: "9px 10px",
    borderRadius: 4,
    border: "1px solid rgba(163,180,202,.35)",
    background: "rgba(10,29,53,.35)",
    color: "rgba(236,242,250,.95)",
    fontWeight: 600,
    fontSize: 13.5,
    fontFamily: UIFONT,
    textAlign: "center",
    textDecoration: "none",
  },
  membersErr: { margin: "8px 0 0", fontSize: 12.5, color: "#E9A39E", fontFamily: UIFONT },
  alsoLine: {
    margin: "12px 0 0",
    fontSize: 12.5,
    lineHeight: 1.5,
    color: MUTED_TEXT,
    fontFamily: UIFONT,
  },
  inlineLink: {
    background: "transparent",
    border: 0,
    padding: 0,
    color: "#D9B878",
    fontSize: 12.5,
    fontFamily: UIFONT,
    textDecoration: "underline",
    textUnderlineOffset: 3,
    cursor: "pointer",
  },
  textBtn: {
    background: "transparent",
    border: 0,
    color: MUTED_TEXT,
    fontSize: 13,
    fontFamily: UIFONT,
    cursor: "pointer",
    padding: "6px 10px",
    transition: `color 260ms ${EASE}`,
  },
  live: {
    height: "100vh",
    boxSizing: "border-box",
    padding: 14,
    display: "flex",
    flexDirection: "column",
    gap: 14,
    background: "transparent",
    color: INK_TEXT,
    fontFamily: UIFONT,
  },
  fadeWrap: {
    display: "flex",
    flexDirection: "column",
    gap: 14,
    flex: 1,
    minHeight: 0,
    transition: `opacity 420ms ${EASE}`,
  },
  overlay: {
    position: "fixed",
    inset: 0,
    zIndex: 60,
    background: "rgba(8,20,38,.62)",
    backdropFilter: "blur(10px)",
    WebkitBackdropFilter: "blur(10px)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    transition: `opacity 420ms ${EASE}`,
    pointerEvents: "none",
  },
  bar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "10px 16px",
    ...GLASS,
    borderRadius: 12,
    flexShrink: 0,
  },
  paperBar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "7px 16px",
    background: "rgba(247,244,236,.94)",
    color: PAPER_INK,
    borderRadius: 12,
    boxShadow: "0 18px 40px rgba(0,0,0,.35)",
    flexShrink: 0,
  },
  paperTitle: { fontFamily: SERIF, fontSize: 14, color: PAPER_INK, letterSpacing: ".01em" },
  leadMenu: {
    position: "absolute",
    top: "calc(100% + 6px)",
    left: 0,
    zIndex: 60,
    minWidth: 240,
    display: "flex",
    flexDirection: "column",
    gap: 2,
    padding: 6,
    borderRadius: 10,
    background: "#0C2140",
    border: "1px solid #1E3A5F",
    boxShadow: "0 12px 30px rgba(0,0,0,.45)",
  },
  leadItem: {
    textAlign: "left",
    padding: "8px 10px",
    borderRadius: 8,
    border: 0,
    cursor: "pointer",
    font: "inherit",
    fontSize: 14,
    color: "#EEF3F9",
    background: "transparent",
  },
  leadNote: { padding: "8px 10px", fontSize: 13, color: "rgba(163,180,202,.8)" },
  ctl: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "6px 12px",
    borderRadius: 4,
    border: "1px solid #1E3A5F",
    background: "#122A4A",
    color: INK_TEXT,
    cursor: "pointer",
    fontSize: 13,
    fontFamily: UIFONT,
    transition: `background-color 260ms ${EASE}`,
  },
  ctlPaper: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "5px 11px",
    borderRadius: 5,
    border: "1px solid rgba(16,35,63,.22)",
    background: "transparent",
    color: PAPER_INK,
    cursor: "pointer",
    fontSize: 12.5,
    fontWeight: 600,
    fontFamily: UIFONT,
    transition: `background-color 200ms ${EASE}, border-color 200ms ${EASE}`,
  },
  ctlActive: {
    background: "rgba(198,161,91,.16)",
    borderColor: "rgba(168,133,63,.5)",
    color: "#7A5E22",
  },
  banner: { padding: "10px 16px", fontSize: 14, fontWeight: 600, color: INK_TEXT },
  body: { flex: 1, display: "flex", gap: 14, minHeight: 0 },
  // Clear glass: with nothing on it, the stage is the view.
  stage: {
    flex: 1,
    padding: 4,
    overflow: "auto",
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  parlourWrap: { display: "flex", justifyContent: "center", padding: "9vh 0 24px" },
  // The waiting room over the window: dim enough to read, clear enough to see out.
  welcome: {
    position: "fixed",
    inset: 0,
    zIndex: 60,
    display: "grid",
    placeItems: "center",
    padding: 24,
    background:
      "radial-gradient(ellipse at 50% 42%, rgba(8,20,38,.55) 0%, rgba(6,15,29,.78) 70%, rgba(4,10,20,.88) 100%)",
    backdropFilter: "blur(2px)",
    WebkitBackdropFilter: "blur(2px)",
  },
  welcomeInner: {
    width: "100%",
    maxWidth: 560,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    textAlign: "center",
  },
  welcomeH: {
    fontFamily: SERIF,
    fontSize: 46,
    fontWeight: 400,
    color: "#F3E9D2",
    letterSpacing: ".01em",
    lineHeight: 1.1,
    textShadow: "0 2px 18px rgba(0,0,0,.45)",
  },
  welcomeRule: {
    width: 64,
    height: 2,
    margin: "18px 0 18px",
    background: GOLD_GRAD,
    borderRadius: 2,
  },
  knockDots: { display: "flex", gap: 8, justifyContent: "center", margin: "10px 0 12px" },
  knockDot: {
    width: 8,
    height: 8,
    borderRadius: "50%",
    background: "#C6A15B",
    display: "inline-block",
  },
  welcomeGhost: {
    padding: "9px 16px",
    borderRadius: 4,
    border: "1px solid rgba(198,161,91,.6)",
    background: "rgba(10,29,53,.55)",
    color: INK_TEXT,
    fontSize: 13.5,
    fontFamily: UIFONT,
    cursor: "pointer",
  },
  knockBox: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    padding: "8px 0 20px",
    textAlign: "center",
  },
  bigBtn: {
    padding: "14px 24px",
    borderRadius: 4,
    border: "1px solid #A8853F",
    background: GOLD_GRAD,
    color: PAPER_INK,
    fontWeight: 600,
    fontSize: 16,
    fontFamily: UIFONT,
    cursor: "pointer",
    maxWidth: 420,
  },
  screen: { width: "100%" }, // empty = 0 height; fills only when a share is attached
  tiles: { display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(180px,1fr))", gap: 10 },
  side: {
    width: 320,
    display: "flex",
    flexDirection: "column",
    ...GLASS,
    borderRadius: 12,
    overflow: "auto",
  },
  sideHead: {
    padding: "12px 14px 8px",
    fontSize: 10.5,
    fontWeight: 600,
    textTransform: "uppercase",
    letterSpacing: ".18em",
    color: MUTED_TEXT,
    borderBottom: "1px solid #1E3A5F",
    fontVariantNumeric: "tabular-nums lining-nums",
  },
  roster: { listStyle: "none", margin: 0, padding: "6px 0", maxHeight: 240, overflow: "auto" },
  rosterItem: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "7px 14px",
    fontSize: 14,
    color: INK_TEXT,
  },
  medallion: {
    width: 26,
    height: 26,
    borderRadius: "50%",
    flexShrink: 0,
    display: "grid",
    placeItems: "center",
    fontFamily: SERIF,
    fontSize: 13,
    color: "rgba(224,233,245,.9)",
    background: "linear-gradient(180deg, #1B3B62, #102542)",
    border: "1px solid #2A4E73",
    boxShadow: "inset 0 1px 0 rgba(255,255,255,.08)",
  },
  rosterName: { flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  youTag: {
    fontFamily: UIFONT,
    fontSize: 9,
    fontWeight: 700,
    letterSpacing: ".12em",
    textTransform: "uppercase",
    color: "#C6A15B",
    border: "1px solid rgba(198,161,91,.4)",
    borderRadius: 999,
    padding: "1px 6px",
  },
  presDot: {
    width: 7,
    height: 7,
    borderRadius: "50%",
    flexShrink: 0,
    background: "#6E8CA8",
    boxShadow: "0 0 0 2px rgba(110,140,168,.15)",
  },
  miniBtn: {
    padding: "3px 10px",
    borderRadius: 4,
    border: "1px solid #1E3A5F",
    background: "#1E3A5F",
    color: INK_TEXT,
    fontSize: 12,
    fontWeight: 600,
    fontFamily: UIFONT,
    cursor: "pointer",
    transition: `background-color 260ms ${EASE}`,
  },
  // The office's participants list: a person's menu (HostView).
  dots: {
    width: 26,
    height: 22,
    padding: 0,
    borderRadius: 4,
    border: "1px solid transparent",
    background: "transparent",
    color: MUTED_TEXT,
    fontSize: 16,
    lineHeight: "18px",
    cursor: "pointer",
    flexShrink: 0,
  },
  // Opens under the row, in the list: the side panel scrolls, so anything
  // absolutely placed was clipped to a sliver (e2e still, 2026-11-16).
  menu: {
    flexBasis: "100%",
    marginLeft: 36,
    padding: 4,
    borderRadius: 6,
    border: "1px solid #1E3A5F",
    background: "#0B1A2E",
    boxShadow: "0 12px 28px rgba(0,0,0,.45)",
  },
  menuItem: {
    display: "block",
    width: "100%",
    padding: "7px 10px",
    borderRadius: 4,
    border: 0,
    background: "transparent",
    color: INK_TEXT,
    fontSize: 13,
    fontFamily: UIFONT,
    textAlign: "left",
    cursor: "pointer",
  },
  miniBtnQuiet: {
    padding: "3px 10px",
    borderRadius: 4,
    border: "1px solid #1E3A5F",
    background: "transparent",
    color: MUTED_TEXT,
    fontSize: 12,
    fontWeight: 600,
    fontFamily: UIFONT,
    cursor: "pointer",
    transition: `background-color 260ms ${EASE}`,
  },
  chat: {
    flex: 1,
    overflow: "auto",
    padding: "8px 14px",
    fontSize: 14,
    minHeight: 80,
    color: INK_TEXT,
  },
  msg: { marginBottom: 9, lineHeight: 1.4, display: "flex", flexDirection: "column" },
  msgName: {
    color: "#8FA6C2",
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: ".03em",
    marginBottom: 1,
  },
  msgBody: { color: INK_TEXT, fontSize: 14 },
  chatEmpty: { color: MUTED_TEXT, fontSize: 13, fontStyle: "italic", padding: "2px 0" },
  chatBar: { display: "flex", gap: 6, padding: 10, borderTop: "1px solid #1E3A5F" },
  chatInput: {
    flex: 1,
    padding: "8px 10px",
    borderRadius: 4,
    border: "1px solid #1E3A5F",
    background: "#0A1D35",
    color: INK_TEXT,
    fontFamily: UIFONT,
  },
  send: {
    padding: "8px 14px",
    borderRadius: 5,
    border: "1px solid #A8853F",
    background: GOLD_GRAD,
    color: PAPER_INK,
    fontWeight: 700,
    fontFamily: UIFONT,
    cursor: "pointer",
    transition: `filter 200ms ${EASE}`,
  },
  letterhead: { display: "flex", alignItems: "center", gap: 12 },
  seal: {
    width: 34,
    height: 34,
    borderRadius: "50%",
    flexShrink: 0,
    display: "grid",
    placeItems: "center",
    background: "radial-gradient(120% 120% at 50% 22%, #FCFAF3, #EDE6D6)",
    border: "1px solid rgba(168,133,63,.5)",
    boxShadow:
      "inset 0 1px 0 rgba(255,255,255,.85), inset 0 -1px 2px rgba(16,35,63,.1), 0 1px 2px rgba(16,35,63,.18)",
  },
  lhKicker: {
    fontFamily: UIFONT,
    fontSize: 9,
    fontWeight: 700,
    letterSpacing: ".2em",
    textTransform: "uppercase",
    color: "rgba(16,35,63,.5)",
    lineHeight: 1,
  },
  lhTitle: {
    fontFamily: SERIF,
    fontSize: 16,
    color: PAPER_INK,
    letterSpacing: ".01em",
    lineHeight: 1.15,
    marginTop: 3,
    display: "flex",
    alignItems: "center",
  },
  livePill: {
    display: "inline-flex",
    alignItems: "center",
    gap: 5,
    marginLeft: 9,
    padding: "2px 8px",
    borderRadius: 999,
    border: "1px solid rgba(16,35,63,.2)",
    background: "rgba(16,35,63,.04)",
    fontFamily: UIFONT,
    fontSize: 8.5,
    fontWeight: 700,
    letterSpacing: ".16em",
    textTransform: "uppercase",
    color: "rgba(16,35,63,.6)",
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: "50%",
    background: "#C6A15B",
    boxShadow: "0 0 0 2px rgba(198,161,91,.25)",
    animation: "fxpulse 2.4s ease-in-out infinite",
  },
};
