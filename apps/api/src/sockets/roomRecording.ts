import { swallow } from "../lib/logger";
import { withinBudget } from "../lib/roomGate";
import { isOfficeFloor } from "../lib/officeFloors";
import { isOfficeRoom } from "../lib/officeRooms";
import { roleHere } from "../lib/floorStaff";

// A host recording a meeting on their own computer (James 2026-12-10, Reply
// All). The recording itself never comes here: the host's browser makes it
// from the call it is already playing and saves it on their computer. All the
// server holds is WHO is recording, so that everyone in the room is told, and
// a note in the room's audit (with the security records, 12 months).
//
//   rec:get    anyone in the room: the state, to this socket
//   rec:start  the room's host or a moderator, on Reply All's rooms only;
//              again: true, every few seconds from whoever is recording, so a
//              dropped connection or a restart here doesn't leave the room
//              told nothing while their computer goes on recording
//   rec:stop   whoever is recording, or the host or a moderator
// The recorder leaving the room stops it (recordingLeft, from leaveRoom); one
// whose connection only dropped has DROP_MS to say it's still running.
//
// Members get it from RECORDING_FROM (an ISO date in the API's environment),
// after the privacy policy has said so for long enough; staff can try it
// before then. Not set: staff only.

// The recorder's socket rides on the record out of sight (not enumerable), so
// nothing that copies or prints a room trips over it.
type Rec = { byId: string; byName: string; since: number; sock?: any };
type Out = {
  broadcast: (room: any, msg: any) => void;
  audit: (
    room: any,
    item: { type: string; actorId: string; actorName: string; note?: string },
  ) => void;
};

type Opts = {
  send: (ws: any, msg: any) => void;
  broadcast: (room: any, msg: any) => void;
  normalizeRoomId: (input: string) => string;
  rooms: Map<string, any>;
  isModOrOwner: (room: any, userId?: string, globalRole?: string) => boolean;
  audit: (
    room: any,
    item: { type: string; actorId: string; actorName: string; note?: string },
  ) => void;
};

const STAFF = ["GOD", "ADMIN", "STAFF"];

/** Whether members can record yet: RECORDING_FROM has passed. */
export function recordingOpen(now = Date.now(), from = process.env.RECORDING_FROM): boolean {
  const t = from ? Date.parse(from) : NaN;
  return Number.isFinite(t) && now >= t;
}

/** A room on Reply All: one of its floors' rooms, an office, or a meeting room. */
export function onReplyAll(room: any): boolean {
  return (
    isOfficeFloor(room?.lobbyId) ||
    isOfficeFloor(room?.roomId) ||
    isOfficeRoom(String(room?.roomId || ""))
  );
}

/** May this person start a recording in this room? */
export function mayRecord(room: any, user: any, isModOrOwner: Opts["isModOrOwner"]): boolean {
  if (!user?.id || !onReplyAll(room)) return false;
  // Every room here is on Reply All: a staff role counts only for the
  // accounts lib/floorStaff.ts names.
  const staff = STAFF.includes(roleHere(user.globalRole, user.id, room?.lobbyId, room?.roomId));
  if (!staff && !recordingOpen()) return false;
  return staff || isModOrOwner(room, user.id, user.globalRole);
}

export function recView(room: any) {
  const r: Rec | null = room?.rec || null;
  return r ? { on: true, byId: r.byId, byName: r.byName, since: r.since } : { on: false };
}

/** How long a dropped recorder may be gone before the room is told it stopped. */
export const DROP_MS = 25_000;

function tell(room: any, opts: Out, extra: object = {}) {
  try {
    opts.broadcast(room, { type: "rec:state", roomId: room.roomId, ...recView(room), ...extra });
  } catch (e) {
    swallow(e);
  }
}

function stop(room: any, opts: Out, actor: { id: string; name: string }, why: string) {
  const r: Rec | null = room.rec || null;
  if (!r) return;
  room.rec = null;
  const mins = Math.max(0, Math.round((Date.now() - r.since) / 60000));
  opts.audit(room, {
    type: "recording.stop",
    actorId: actor.id,
    actorName: actor.name,
    note: `${why}; recorded by ${r.byName}, ${mins} min`,
  });
  // `ended`: stopped on purpose, so the recorder's own computer stops too.
  tell(room, opts, { ended: true });
}

export function handleRecording(ws: any, msg: any, opts: Opts): void {
  const { send, normalizeRoomId, rooms, isModOrOwner } = opts;
  const roomId = normalizeRoomId(String(msg.roomId || ws.roomId || ""));
  if (!roomId) return;
  const room = rooms.get(roomId);
  const me = ws.user?.id;
  if (!room || !me || !room.users?.has(me)) return;
  if (!withinBudget(ws, "rec", 10, 10_000)) return;
  const name = String(ws.user?.name || "Someone").slice(0, 60);

  switch (msg.type) {
    case "rec:get":
      try {
        send(ws, {
          type: "rec:state",
          roomId: room.roomId,
          ...recView(room),
          canRecord: mayRecord(room, ws.user, isModOrOwner),
        });
      } catch (e) {
        swallow(e);
      }
      return;
    case "rec:start": {
      if (!mayRecord(room, ws.user, isModOrOwner)) return;
      // Still running, on the connection they have now.
      if (msg.again && room.rec?.byId === me) {
        room.rec.sock = ws;
        return;
      }
      // One recording at a time: the room is told who, and a second host
      // would only make the same file twice.
      if (room.rec) return;
      const ran = msg.again ? Math.min(Math.max(0, Number(msg.ranMs) || 0), 12 * 3600_000) : 0;
      const rec: Rec = { byId: me, byName: name, since: Date.now() - ran };
      Object.defineProperty(rec, "sock", { value: ws, enumerable: false, writable: true });
      room.rec = rec;
      opts.audit(room, { type: "recording.start", actorId: me, actorName: name });
      tell(room, opts);
      return;
    }
    case "rec:stop": {
      const r: Rec | null = room.rec || null;
      if (!r) return;
      if (r.byId !== me && !isModOrOwner(room, me, ws.user?.globalRole)) return;
      stop(room, opts, { id: me, name }, r.byId === me ? "stopped" : "stopped by a host");
      return;
    }
    default:
      return;
  }
}

/** The recorder's socket left the room: walked out, and the recording in their
 *  browser ends with it, so the room stops being told. Dropped (a closed tab, or
 *  a connection that blinked): the room goes on being told for DROP_MS, since
 *  their computer goes on recording through a blink. */
export function recordingLeft(
  room: any,
  ws: any,
  opts: Out,
  how: "left" | "dropped" = "left",
): void {
  const r: Rec | null = room?.rec || null;
  if (!r || r.sock !== ws) return;
  const gone = () => {
    if (room.rec === r && r.sock === ws)
      stop(room, opts, { id: r.byId, name: r.byName }, "the recorder left");
  };
  if (how === "dropped") setTimeout(gone, DROP_MS).unref();
  else gone();
}
