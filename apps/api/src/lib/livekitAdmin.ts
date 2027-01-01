import { RoomServiceClient, TrackSource, type ParticipantInfo } from "livekit-server-sdk";
import { swallow } from "./logger";

/**
 * Server-side LiveKit control. A voice token is checked once, at connect, so
 * closing someone's Weered socket does NOT end their audio: a user kicked or
 * banned from a room, or demoted out of a gated one, stayed in the call until
 * they left on their own. This removes them from the LiveKit room too.
 *
 * Best-effort by design: a LiveKit outage must never block a moderation action,
 * so every failure is swallowed and the socket-side removal still happens.
 */

let client: RoomServiceClient | null | undefined;

function serviceClient(): RoomServiceClient | null {
  if (client !== undefined) return client;
  const url = process.env.LIVEKIT_URL || process.env.LIVEKIT_WS_URL || "";
  const key = process.env.LIVEKIT_API_KEY || "";
  const secret = process.env.LIVEKIT_API_SECRET || "";
  // The Room Service API is HTTP(S) on the same host as the signalling socket.
  const host = url.replace(/^wss:/, "https:").replace(/^ws:/, "http:");
  client = host && key && secret ? new RoomServiceClient(host, key, secret) : null;
  return client;
}

/** The Weered user behind a call identity (each device of theirs is `<id>~<device>`). */
export const userOf = (identity: string) => String(identity || "").split("~")[0];

/**
 * Take a Weered user out of one LiveKit room, on every device they joined from:
 * a phone and a PC on one account are each in the call.
 */
export async function removeFromVoice(roomName: string, userId: string): Promise<void> {
  const c = serviceClient();
  if (!c || !roomName || !userId) return;
  let ids = [userId];
  try {
    const people = await c.listParticipants(roomName);
    ids = people.map((p) => p.identity).filter((i) => userOf(i) === userId);
  } catch (e) {
    // No such call is the common case: the plain id is tried, to be sure.
    swallow(e);
  }
  await Promise.all(
    // "participant not found" is the common case: they were never in the call.
    ids.map((id) => c.removeParticipant(roomName, id).catch(swallow)),
  );
}

/**
 * Take a Weered user out of every call there is (a site ban or kick, a session
 * that ended). A call can outlast the room it belongs to, so the voice server
 * is asked which calls are running, not our own list.
 */
export async function removeFromAllVoice(userId: string): Promise<void> {
  const c = serviceClient();
  if (!c || !userId) return;
  try {
    const calls = await c.listRooms();
    await Promise.all(calls.map((r) => removeFromVoice(r.name, userId)));
  } catch (e) {
    swallow(e);
  }
}

/** End a room's call for everyone in it: the room itself has closed. */
export async function endCall(roomName: string): Promise<void> {
  const c = serviceClient();
  if (!c || !roomName) return;
  // "No such room" is the common case: nobody was in the call.
  await c.deleteRoom(roomName).catch(swallow);
}

/** Who is in one room's call right now, as Weered ids. */
export async function peopleInCall(roomName: string): Promise<string[]> {
  const c = serviceClient();
  if (!c || !roomName) return [];
  // "No such room" is the common case: nobody is in the call.
  const people = await c.listParticipants(roomName).catch(() => []);
  return [...new Set(people.map((p) => userOf(p.identity)))].filter(Boolean);
}

/** Who is in which call right now, as Weered ids. */
export async function peopleInCalls(): Promise<{ roomId: string; userIds: string[] }[]> {
  const c = serviceClient();
  if (!c) return [];
  try {
    const calls = (await c.listRooms()).filter((r) => r.numParticipants > 0);
    return await Promise.all(
      calls.map(async (r) => ({
        roomId: r.name,
        userIds: [
          ...new Set(
            (await c.listParticipants(r.name).catch(() => [])).map((p) => userOf(p.identity)),
          ),
        ].filter(Boolean) as string[],
      })),
    );
  } catch (e) {
    swallow(e);
    return [];
  }
}

/**
 * Who may share a screen in a call: anyone, or only the room's hosts (its
 * owner, moderators and staff; the office's host). Kept in the voice server's
 * own room, so it lasts the meeting, every device in the call reads the same
 * answer from it, and it ends when the call does.
 */
export type ScreenPolicy = "all" | "hosts";

export function screenPolicyOf(metadata?: string | null): ScreenPolicy {
  try {
    const m = JSON.parse(String(metadata || "{}"));
    return m && m.screen === "hosts" ? "hosts" : "all";
  } catch {
    return "all";
  }
}

/** A pass for someone the room keeps from sharing: camera and mic, no screen. */
export const NO_SCREEN: TrackSource[] = [TrackSource.CAMERA, TrackSource.MICROPHONE];

/** Does this permission let its holder share a screen? (No list means every source.) */
export function mayShareScreen(perm?: { canPublishSources?: TrackSource[] } | null): boolean {
  const s = perm?.canPublishSources || [];
  return !s.length || s.includes(TrackSource.SCREEN_SHARE);
}

const SCREEN_SOURCES = new Set<TrackSource>([
  TrackSource.SCREEN_SHARE,
  TrackSource.SCREEN_SHARE_AUDIO,
]);

/** The call's screen rule. No call (or no voice server) is "anyone". */
export async function roomScreenPolicy(roomName: string): Promise<ScreenPolicy> {
  const c = serviceClient();
  if (!c || !roomName) return "all";
  try {
    const [r] = await c.listRooms([roomName]);
    return screenPolicyOf(r?.metadata);
  } catch (e) {
    swallow(e);
    return "all";
  }
}

/** Set the call's screen rule. False when nobody is in the call to hold it. */
export async function setScreenPolicy(roomName: string, policy: ScreenPolicy): Promise<boolean> {
  const c = serviceClient();
  if (!c || !roomName) return false;
  try {
    const [r] = await c.listRooms([roomName]);
    if (!r) return false;
    let meta: Record<string, unknown> = {};
    try {
      const m = JSON.parse(r.metadata || "{}");
      if (m && typeof m === "object" && !Array.isArray(m)) meta = m;
    } catch {
      /* not ours: start over */
    }
    meta.screen = policy;
    await c.updateRoomMetadata(roomName, JSON.stringify(meta));
    return true;
  } catch (e) {
    swallow(e);
    return false;
  }
}

/**
 * End someone's screen share, on every device of theirs. The voice server
 * mutes the share for everyone at once; their own page sees that and stops it.
 */
export const stopScreens = (roomName: string, userId: string, people?: ParticipantInfo[]) =>
  muteTracks(roomName, userId, SCREEN_SOURCES, people);

/** Mute someone's microphone, on every device of theirs. They can unmute. */
export const muteMic = (roomName: string, userId: string) =>
  muteTracks(roomName, userId, new Set([TrackSource.MICROPHONE]));

async function muteTracks(
  roomName: string,
  userId: string,
  sources: Set<TrackSource>,
  people?: ParticipantInfo[],
): Promise<void> {
  const c = serviceClient();
  if (!c || !roomName || !userId) return;
  try {
    const list = people ?? (await c.listParticipants(roomName));
    await Promise.all(
      list
        .filter((p) => userOf(p.identity) === userId)
        .flatMap((p) =>
          (p.tracks || [])
            .filter((t) => sources.has(t.source) && !t.muted)
            .map((t) => c.mutePublishedTrack(roomName, p.identity, t.sid, true).catch(swallow)),
        ),
    );
  } catch (e) {
    swallow(e);
  }
}

/**
 * Who may speak in a call, held by the voice server itself (a webinar's floor,
 * say). A pass is checked once, at connect, so a change of who may speak
 * (Listen, Queued, on or off the stage) is set on the voice server too, for
 * everyone already in the call. `mayPublish` gets the person's Weered id (a
 * host's second device is `<id>~<device>`).
 *
 * With `isHost`, the call's screen rule is held the same way: while only the
 * hosts may share, everyone else's permission leaves the screen out, and a
 * share already running is stopped.
 */
export async function applyVoicePublish(
  roomName: string,
  mayPublish: (userId: string) => boolean,
  only?: string,
  isHost?: (userId: string) => boolean,
): Promise<void> {
  const c = serviceClient();
  if (!c || !roomName) return;
  try {
    const people = await c.listParticipants(roomName);
    const hostsOnly = isHost ? (await roomScreenPolicy(roomName)) === "hosts" : false;
    await Promise.all(
      people.map(async (p) => {
        const userId = userOf(p.identity);
        if (!userId || (only && userId !== only)) return;
        const canPublish = mayPublish(userId);
        const share = !hostsOnly || !!isHost?.(userId);
        if (!!p.permission?.canPublish === canPublish && mayShareScreen(p.permission) === share)
          return;
        await c
          .updateParticipant(roomName, p.identity, undefined, {
            canPublish,
            canSubscribe: true,
            canPublishData: true,
            canPublishSources: share ? [] : NO_SCREEN,
          })
          .catch(swallow);
        if (!share) await stopScreens(roomName, userId, [p]);
      }),
    );
  } catch (e) {
    // No such room is the common case: nobody is in the call.
    swallow(e);
  }
}
