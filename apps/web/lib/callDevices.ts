// One account in a call on more than one device (James 2026-12-12: his phone
// and his PC in a Reply All office knocked each other out of the call). Each
// browser joins as its own participant, `<userId>~<device>`; the room shows
// the person once, and only one of their devices carries the sound, so the
// call never hears them twice or hears itself back through a second mic.
import { userOfIdentity } from "./screenShare";

const KEY = "weered:callDevice";
const OK = /^[a-z0-9]{4,16}$/;
const LETTERS = "abcdefghijklmnopqrstuvwxyz0123456789";

/** The data-channel topic a device uses to take the sound from its twins. */
export const SOUND_TOPIC = "weered-sound";

function freshId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => LETTERS[b % LETTERS.length]).join("");
}

/**
 * This browser's name in a call. Kept, so a reload rejoins as the same device
 * (and the old one is replaced, not left as a ghost). Two tabs of one browser
 * share it, so a second tab still takes over from the first, as before.
 */
export function callDeviceId(): string {
  try {
    const kept = localStorage.getItem(KEY) || "";
    if (OK.test(kept)) return kept;
    const d = freshId();
    localStorage.setItem(KEY, d);
    return d;
  } catch {
    return freshId();
  }
}

/** Is `other` another device of the person on `me`? */
export function isTwin(me: string, other: string): boolean {
  if (!me || !other || me === other) return false;
  return userOfIdentity(me) === userOfIdentity(other);
}

export type DeviceTile = {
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
  screenAt: number;
};

/**
 * One tile per person, whatever number of devices they joined from. The tile
 * is under their Weered id; it's "you" if any of the devices is this one; it
 * shows a camera from any device (this one's first) and the newest share.
 */
export function foldDevices<T extends DeviceTile>(tiles: T[]): T[] {
  const out: T[] = [];
  const at = new Map<string, number>();
  for (const t of tiles) {
    const who = userOfIdentity(t.identity);
    const i = at.get(who);
    if (i === undefined) {
      at.set(who, out.length);
      out.push({ ...t, identity: who });
      continue;
    }
    const a = out[i];
    const cam = [a, t].filter((x) => x.hasVideo).sort((x, y) => +y.isLocal - +x.isLocal)[0];
    const scr = [a, t].filter((x) => x.hasScreenShare).sort((x, y) => y.screenAt - x.screenAt)[0];
    out[i] = {
      ...a,
      sid: t.isLocal && !a.isLocal ? t.sid : a.sid,
      name: a.name || t.name,
      isLocal: a.isLocal || t.isLocal,
      isSpeaking: a.isSpeaking || t.isSpeaking,
      isMuted: a.isMuted && t.isMuted,
      hasVideo: !!cam,
      videoTrackSid: cam ? cam.videoTrackSid : (a.videoTrackSid ?? t.videoTrackSid),
      hasScreenShare: !!scr,
      screenTrackSid: scr ? scr.screenTrackSid : (a.screenTrackSid ?? t.screenTrackSid),
      screenAt: scr ? scr.screenAt : 0,
    };
  }
  return out;
}

/**
 * Joining a call this account is already in on another device: does this one
 * take the sound? Only a device whose mic opened. A PC with no mic used to
 * take it from the phone that had one, and the call lost the host's voice
 * (2026-12-21). Without a mic, this device goes quiet for the one already in;
 * `holder` names it when there's only one to know.
 */
export function soundOnJoin(
  micOpen: boolean,
  twins: string[],
): { claim: boolean; quiet: boolean; holder: string } {
  if (!twins.length) return { claim: false, quiet: false, holder: "" };
  if (micOpen) return { claim: true, quiet: false, holder: "" };
  return { claim: false, quiet: true, holder: twins.length === 1 ? twins[0] : "" };
}

/**
 * Another device of theirs left the call. "back": this one has the sound
 * again. "claim": it has it and tells the devices still in (two at once: the
 * later claim wins). "stay": nothing changes. With three devices, the one
 * holding the sound leaving used to leave the other two quiet (2026-12-21).
 */
export function soundOnTwinLeft(o: {
  away: boolean;
  holder: string;
  left: string;
  others: number;
  micOpen: boolean;
}): "stay" | "back" | "claim" {
  if (!o.away) return "stay";
  if (o.others === 0) return "back";
  // The one with the sound left. A device with a mic takes it and says so; with
  // none, each hears again (they all stayed silent), until one with a mic claims.
  if (o.holder && o.left === o.holder) return o.micOpen ? "claim" : "back";
  return "stay";
}
