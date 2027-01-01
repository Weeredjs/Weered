import { Track, type Room } from "livekit-client";

// The microphone a call uses. Someone picks one in the call's settings and it's
// kept on this device, and at the next call it may not be there: a headset left
// at home. The call library shuts off the running microphone before it asks for
// another, so asking for that one left them silent, shown as live (2027-01-01).
const KEY = "weered:micId";

export function savedMic(): string {
  try {
    return localStorage.getItem(KEY) || "";
  } catch {
    return "";
  }
}
export function keepMic(deviceId: string) {
  try {
    localStorage.setItem(KEY, deviceId);
  } catch {}
}

/** Back to whichever one the device itself would use. */
const ownChoice = (room: Room) => room.switchActiveDevice("audioinput", "default", false);

/** Moves the call to this microphone. False: it isn't there or won't open, and
 *  the call is on the device's own. */
export async function switchMic(room: Room, deviceId: string): Promise<boolean> {
  try {
    const all = await navigator.mediaDevices.enumerateDevices();
    if (!all.some((d) => d.kind === "audioinput" && d.deviceId === deviceId)) return false;
    await room.switchActiveDevice("audioinput", deviceId);
    return true;
  } catch {
    await ownChoice(room).catch(() => {});
    return false;
  }
}

/** Opens the microphone. One that has gone since it was picked gives way to the
 *  device's own (false); any other reason it won't open is thrown. */
export async function openMic(room: Room): Promise<boolean> {
  const open = () => room.localParticipant.setMicrophoneEnabled(true);
  try {
    await open();
    return true;
  } catch (e: any) {
    if (e?.name !== "NotFoundError" && e?.name !== "OverconstrainedError") throw e;
    await ownChoice(room);
    await open();
    return false;
  }
}

/** Said when a call goes on with another microphone than the one they picked. */
export function otherMicNote(room: Room, which = "Your usual"): string {
  const label = room.localParticipant
    .getTrackPublication(Track.Source.Microphone)
    ?.track?.mediaStreamTrack?.label.replace(/^default - /i, "");
  return `${which} microphone isn't available, so this call is using ${label || "this device's own"}.`;
}
