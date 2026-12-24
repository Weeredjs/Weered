// The camera, after a phone's screen was locked in a call (James 2026-12-24,
// on the phone app): Android takes the camera away while the screen is off.
// LiveKit tries once to start it again, still locked, is refused, and turns it
// off for good. The voice went on; the camera stayed dark after unlocking and
// its button still said on. Here it comes back when the page does, if it was
// on when the phone took it. One turned off by its owner, or while they were
// looking (a host, a camera unplugged), stays off.
import { RoomEvent, Track, type Room } from "livekit-client";

/** Tries after coming back: the phone lets go of the lock a moment later. */
export const BACK_MS = [250, 1200, 3000];

export type CameraWatch = {
  /** Its owner turned it on or off with the button. */
  want: (on: boolean) => void;
  stop: () => void;
};

/** `show` says what the camera button should read; `failed` why it didn't
 *  come back. */
export function watchCamera(
  room: Room,
  show: (on: boolean) => void,
  failed: (e: unknown) => void,
): CameraWatch {
  const me = room.localParticipant;
  let wanted = false;
  let taken = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const onMuted = (pub: { source?: Track.Source }, p: unknown) => {
    if (p !== me || pub.source !== Track.Source.Camera || !wanted) return;
    show(false);
    if (document.hidden) taken = true;
    else wanted = false;
  };

  const tryBack = async (n: number) => {
    timer = null;
    if (!taken || !wanted || document.hidden) return;
    try {
      if (!me.isCameraEnabled) await me.setCameraEnabled(true);
      // Turned off, or the call left, while it was starting.
      if (!wanted) return void (await me.setCameraEnabled(false));
      taken = false;
      show(true);
    } catch (e) {
      if (!taken || !wanted || document.hidden) return;
      if (n + 1 < BACK_MS.length) return later(n + 1);
      taken = false;
      wanted = false;
      failed(e);
    }
  };
  const later = (n: number) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void tryBack(n), BACK_MS[n]);
  };
  const onBack = () => {
    if (!document.hidden && taken) later(0);
  };

  room.on(RoomEvent.TrackMuted, onMuted);
  document.addEventListener("visibilitychange", onBack);
  // The phone app says so itself (apps/mobile WebShell).
  window.addEventListener("weeredapp:resume", onBack);
  return {
    want: (on) => {
      wanted = on;
      taken = false;
    },
    stop: () => {
      wanted = false;
      taken = false;
      if (timer) clearTimeout(timer);
      timer = null;
      room.off(RoomEvent.TrackMuted, onMuted);
      document.removeEventListener("visibilitychange", onBack);
      window.removeEventListener("weeredapp:resume", onBack);
    },
  };
}
