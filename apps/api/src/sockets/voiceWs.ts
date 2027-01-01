import { swallow } from "../lib/logger";
import { VoiceRoomMode } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { roomForOneMore } from "../lib/socketFrames";
import { applyVoicePublish, muteMic, setScreenPolicy, stopScreens } from "../lib/livekitAdmin";
import { allowEvery } from "../lib/frameThrottle";

// Voice WS handlers extracted from the index.ts main message handler:
// voice:mode/raise/lower/approve/revoke + broadcastVoiceState. Void handler:
// the dispatcher matches the "voice:" prefix + returns, so every bare `return;`
// is preserved verbatim. rooms injected by reference (the SAME live Map the WS
// layer mutates).
//
// Nobody is told here that they may or mayn't speak now: the voice server
// changes it on the call they're in, and their page hears it from there. Being
// told had the page hang up and dial again, and a speaker sent back to the
// audience was out of the call for it (2027-01-01).
type Opts = {
  broadcast: (room: any, msg: any) => void;
  send: (ws: any, msg: any) => void;
  normalizeRoomId: (input: string) => string;
  rooms: Map<string, any>;
  isModOrOwner: (room: any, userId?: string, globalRole?: string) => boolean;
};

/**
 * The voice server holds the same rule the pass does (routes/voice.ts): open
 * rooms let anyone speak; otherwise the owner, moderators and staff, and
 * whoever is on the stage. Staff are known by their socket's role.
 */
export function enforceVoice(room: any, isModOrOwner: Opts["isModOrOwner"], only?: string) {
  const roleOf = new Map<string, string>();
  for (const sock of room.sockets || [])
    if (sock.user?.id) roleOf.set(sock.user.id, sock.user.globalRole || "");
  const mode = room.voiceMode || "OPEN";
  const host = (uid: string) => isModOrOwner(room, uid, roleOf.get(uid));
  void applyVoicePublish(
    room.roomId,
    (uid) => mode === "OPEN" || host(uid) || (mode === "QUEUED" && !!room.voiceSpeakers?.has(uid)),
    only,
    host,
  );
}

export function handleVoice(ws: any, msg: any, opts: Opts): void {
  const { broadcast, normalizeRoomId, rooms, isModOrOwner } = opts;
  function broadcastVoiceState(room: any) {
    broadcast(room, {
      type: "voice:state",
      roomId: room.roomId,
      mode: room.voiceMode || "OPEN",
      queue: Array.from(room.voiceQueue || []),
      speakers: Array.from(room.voiceSpeakers || []),
    });
  }
  const enforce = (room: any, only?: string) => enforceVoice(room, isModOrOwner, only);

  if (msg.type === "voice:mode") {
    const roomId = normalizeRoomId(String(msg.roomId || ws.roomId || ""));
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    if (!isModOrOwner(room, ws.user.id, ws.user?.globalRole)) return;
    const next = String(msg.mode || "").toUpperCase();
    if (!["OPEN", "QUEUED", "LISTEN_ONLY"].includes(next)) return;
    // A change only, and one a second per room: each one writes the room and
    // asks LiveKit about everyone in it.
    if (room.voiceMode === next) return;
    if (!allowEvery(`voicemode:${roomId}`, 1000)) return;
    room.voiceMode = next as any;
    if (next === "LISTEN_ONLY" || next === "OPEN") {
      room.voiceQueue = new Set();
      room.voiceSpeakers = new Set();
    }
    prisma.room
      .update({ where: { id: roomId }, data: { voiceMode: next as VoiceRoomMode } })
      .catch(swallow);
    broadcastVoiceState(room);
    enforce(room);
    return;
  }

  // Who may share a screen: "all" or "hosts". The rule is kept on the voice
  // server's room for the length of the call (lib/livekitAdmin.ts), and set on
  // everyone already in it.
  if (msg.type === "voice:screen") {
    const roomId = normalizeRoomId(String(msg.roomId || ws.roomId || ""));
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    if (!isModOrOwner(room, ws.user.id, ws.user?.globalRole)) return;
    const next = msg.mode === "hosts" ? "hosts" : msg.mode === "all" ? "all" : "";
    if (!next) return;
    if (!allowEvery(`voicescreen:${roomId}`, 1000)) return;
    void setScreenPolicy(room.roomId, next).then((ok) => {
      if (ok) enforce(room);
    });
    return;
  }

  // A host stops someone's screen share, or mutes their microphone: someone who
  // isn't a host themselves. They can unmute when they're ready to speak.
  if (msg.type === "voice:unshare" || msg.type === "voice:mute") {
    const roomId = normalizeRoomId(String(msg.roomId || ws.roomId || ""));
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    if (!isModOrOwner(room, ws.user.id, ws.user?.globalRole)) return;
    const target = String(msg.userId || "").trim();
    if (!target || target === ws.user.id) return;
    let targetRole = "";
    for (const sock of room.sockets || [])
      if (sock.user?.id === target) targetRole = sock.user.globalRole || "";
    if (isModOrOwner(room, target, targetRole)) return;
    if (!allowEvery(`${msg.type}:${roomId}`, 500)) return;
    void (msg.type === "voice:mute" ? muteMic : stopScreens)(room.roomId, target);
    return;
  }

  if (msg.type === "voice:raise") {
    const roomId = normalizeRoomId(String(msg.roomId || ws.roomId || ""));
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    if (!room.users.has(ws.user.id)) return;
    if ((room.voiceMode || "OPEN") !== "QUEUED") return;
    if (!room.voiceQueue) room.voiceQueue = new Set();
    if (room.voiceSpeakers?.has(ws.user.id)) return;
    room.voiceQueue.add(ws.user.id);
    broadcastVoiceState(room);
    return;
  }

  if (msg.type === "voice:lower") {
    const roomId = normalizeRoomId(String(msg.roomId || ws.roomId || ""));
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    if (!room.voiceQueue?.has(ws.user.id)) return;
    room.voiceQueue.delete(ws.user.id);
    broadcastVoiceState(room);
    return;
  }

  if (msg.type === "voice:approve") {
    const roomId = normalizeRoomId(String(msg.roomId || ws.roomId || ""));
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    if (!isModOrOwner(room, ws.user.id, ws.user?.globalRole)) return;
    const target = String(msg.userId || "").trim();
    if (!target) return;
    if (!room.voiceSpeakers) room.voiceSpeakers = new Set();
    room.voiceQueue?.delete(target);
    if (!roomForOneMore(room.voiceSpeakers, target)) return;
    room.voiceSpeakers.add(target);
    broadcastVoiceState(room);
    enforce(room, target);
    return;
  }

  if (msg.type === "voice:revoke") {
    const roomId = normalizeRoomId(String(msg.roomId || ws.roomId || ""));
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    if (!isModOrOwner(room, ws.user.id, ws.user?.globalRole)) return;
    const target = String(msg.userId || "").trim();
    if (!target) return;
    room.voiceSpeakers?.delete(target);
    room.voiceQueue?.delete(target);
    broadcastVoiceState(room);
    enforce(room, target);
    return;
  }
}
