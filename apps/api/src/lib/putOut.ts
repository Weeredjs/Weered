import { releaseSeat } from "./officeSeats";
import { broadcast, leaveRoom, rooms, send } from "./roomState";
import { endCall, removeFromAllVoice, removeFromVoice } from "./livekitAdmin";
import { swallow } from "./logger";

/**
 * Putting people out: one person out of a room (a kick, a ban), out of
 * everywhere (a site kick or ban), or everyone out of a room that is closing.
 *
 * Each of these used to undo a seat by hand and miss a part of it: an office's
 * door stayed shut behind a visitor who was put out, a recording of theirs went
 * on being announced, a place on the stage was kept for when they came back,
 * and a call went on after the room or the account behind it had gone, because
 * the call is a connection of its own (hardening 2026-12-22).
 */

type Notice = Record<string, unknown> & { type: string };
type Close = { code: number; reason: string };

function shut(s: any, close?: Close) {
  if (!close) return;
  try {
    s.close(close.code, close.reason);
  } catch (e) {
    swallow(e);
  }
}

/**
 * One person out of one room, on every connection of theirs, and out of its
 * call. True when the room was already told they left (leaveRoom announces it).
 */
export function putOutOfRoom(
  room: any,
  userId: string,
  notice: Notice,
  how: { close?: Close; send?: (ws: any, msg: any) => void } = {},
): boolean {
  const tell = how.send || send;
  const was = room.users.has(userId);
  for (const s of [...room.sockets] as any[]) {
    if (s?.user?.id !== userId) continue;
    tell(s, notice as any);
    // The door, a recording of theirs, the launch pad: what leaving settles.
    leaveRoom(s);
    // Out of the set whatever happened: every broadcast goes to it, and someone
    // put out went on receiving the room's chat (found 2026-09-26).
    room.sockets.delete(s);
    s.roomId = undefined;
    shut(s, how.close);
  }
  const told = was && !room.users.has(userId);
  room.users.delete(userId);
  offTheStage(room, userId);
  releaseSeat(room.roomId, userId);
  void removeFromVoice(room.roomId, userId).catch(swallow);
  return told;
}

/** No longer speaking from the stage, or in the line for it. */
function offTheStage(room: any, userId: string) {
  const line = room.voiceQueue?.delete(userId);
  const stage = room.voiceSpeakers?.delete(userId);
  if (!line && !stage) return;
  broadcast(room, {
    type: "voice:state",
    roomId: room.roomId,
    mode: room.voiceMode || "OPEN",
    queue: Array.from(room.voiceQueue || []),
    speakers: Array.from(room.voiceSpeakers || []),
  } as any);
}

/**
 * One person out of the whole site: every room, every connection, every call.
 * `keepOutMs` holds them at the door of the rooms they were in.
 */
export function putOutEverywhere(
  userId: string,
  opts: {
    clients: Iterable<any>;
    notice: Notice;
    close: Close;
    keepOutMs?: number;
    /** The account is finished with: its connections stop acting as it at once. */
    forget?: boolean;
    after?: (room: any) => void;
  },
): void {
  for (const room of [...rooms.values()] as any[]) {
    if (!room.users.has(userId) && !room.mods.has(userId)) continue;
    if (opts.keepOutMs) (room.kickedUntil ||= new Map()).set(userId, Date.now() + opts.keepOutMs);
    room.mods.delete(userId);
    const told = putOutOfRoom(
      room,
      userId,
      { ...opts.notice, roomId: room.roomId },
      { close: opts.close },
    );
    if (!told) broadcast(room, { type: "presence:leave", roomId: room.roomId, userId } as any);
    opts.after?.(room);
  }
  // Every connection, not only those inside a room: someone on their home page
  // with the messages open kept a live one and could still write.
  for (const s of [...opts.clients] as any[]) {
    if (String(s?.user?.id || "") !== userId) continue;
    send(s, opts.notice as any);
    if (opts.forget) s.user = undefined;
    shut(s, opts.close);
  }
  void removeFromAllVoice(userId).catch(swallow);
}

/** A room is closing: everyone out, its call ended, and out of memory. Those in
 *  it hear which floor or community it was on, and go back there. */
export function closeLiveRoom(roomId: string, notice: Notice, close?: Close): void {
  const room: any = rooms.get(roomId);
  void endCall(roomId).catch(swallow);
  if (!room) return;
  const lobbyId = room.lobbyId && room.lobbyId !== roomId ? { lobbyId: room.lobbyId } : {};
  for (const s of [...room.sockets] as any[]) {
    send(s, { ...notice, ...lobbyId } as any);
    s.roomId = undefined;
    shut(s, close);
  }
  // Those at its door too: their page went on saying the host had been told.
  for (const s of [...room.pending.values()].flatMap((set: Set<any>) => [...set])) {
    s.pendingRoomId = undefined;
    send(s, notice as any);
    shut(s, close);
  }
  room.users.clear();
  room.sockets.clear();
  room.msgs = [];
  room.activeModule = null;
  rooms.delete(roomId);
}
