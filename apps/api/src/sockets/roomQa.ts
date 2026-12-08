import { randomUUID } from "crypto";
import { swallow } from "../lib/logger";
import { mayAct, withinBudget } from "../lib/roomGate";

// A room's Q&A (James 2026-12-08, webinars on Reply All): the audience asks,
// everyone upvotes, the host marks a question answered or takes it down. It is
// separate from chat so a question isn't lost under the talk.
//
// Held in the room's memory only, never stored: it goes when the room empties
// or the server restarts, like the voice queue. Nothing new for the privacy
// policy to cover.
//
//   qa:get     anyone in the room: the list, to this socket
//   qa:open    host/mod: Q&A on or off (off keeps the list, stops new ones)
//   qa:ask     anyone in the room who may act there, while it's on
//   qa:vote    anyone in the room: their vote on a question, on or off
//   qa:answer  host/mod: answered, or not
//   qa:remove  host/mod, or the person who asked
//   qa:clear   host/mod: start the list again

export const QA_TEXT_MAX = 300;
export const QA_ITEMS_MAX = 200;
/** One person's questions that are still waiting, at most. */
export const QA_OPEN_PER_PERSON = 5;

type Item = {
  id: string;
  userId: string;
  name: string;
  text: string;
  at: number;
  votes: Set<string>;
  answered: boolean;
};
type Qa = { on: boolean; items: Item[]; timer?: ReturnType<typeof setTimeout> | null };

type Opts = {
  send: (ws: any, msg: any) => void;
  normalizeRoomId: (input: string) => string;
  rooms: Map<string, any>;
  isModOrOwner: (room: any, userId?: string, globalRole?: string) => boolean;
};

function qaOf(room: any): Qa {
  return (room.qa ||= { on: false, items: [], timer: null }) as Qa;
}

/** Question text as it's shown: one line, trimmed, capped. */
export function cleanQuestion(raw: unknown): string {
  return String(raw ?? "")
    .slice(0, QA_TEXT_MAX * 4)
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, QA_TEXT_MAX);
}

/** The list as one person sees it: the most votes first, answered last. */
export function qaView(qa: Qa, viewerId: string) {
  const items = qa.items
    .slice()
    .sort(
      (a, b) =>
        Number(a.answered) - Number(b.answered) || b.votes.size - a.votes.size || a.at - b.at,
    )
    .map((q) => ({
      id: q.id,
      name: q.name,
      text: q.text,
      at: q.at,
      votes: q.votes.size,
      voted: q.votes.has(viewerId),
      mine: q.userId === viewerId,
      answered: q.answered,
    }));
  return { on: qa.on, items };
}

function sendState(ws: any, room: any, send: Opts["send"]) {
  try {
    send(ws, { type: "qa:state", roomId: room.roomId, ...qaView(qaOf(room), ws.user?.id || "") });
  } catch (e) {
    swallow(e);
  }
}

/** Everyone's list, at most four times a second: a room of 300 voting at once
 *  would otherwise send each change to every socket. */
function broadcastSoon(room: any, send: Opts["send"]) {
  const qa = qaOf(room);
  if (qa.timer) return;
  qa.timer = setTimeout(() => {
    qa.timer = null;
    for (const sock of room.sockets || []) sendState(sock, room, send);
  }, 250);
  (qa.timer as any).unref?.();
}

export function handleQa(ws: any, msg: any, opts: Opts): void {
  const { send, normalizeRoomId, rooms, isModOrOwner } = opts;
  const roomId = normalizeRoomId(String(msg.roomId || ws.roomId || ""));
  if (!roomId) return;
  const room = rooms.get(roomId);
  const me = ws.user?.id;
  if (!room || !me || !room.users?.has(me)) return;
  if (!withinBudget(ws, "qa", 20, 10_000)) return;
  const host = isModOrOwner(room, me, ws.user?.globalRole);
  const qa = qaOf(room);
  const find = () => qa.items.find((q) => q.id === String(msg.id || ""));

  switch (msg.type) {
    case "qa:get":
      sendState(ws, room, send);
      return;
    case "qa:open":
      if (!host) return;
      qa.on = !!msg.on;
      break;
    case "qa:ask": {
      if (!qa.on || !mayAct(room, ws.user)) return;
      if (!withinBudget(ws, "qa:ask", 1, 15_000)) return;
      const text = cleanQuestion(msg.text);
      if (!text) return;
      if (qa.items.length >= QA_ITEMS_MAX) return;
      const waiting = qa.items.filter((q) => q.userId === me && !q.answered).length;
      if (waiting >= QA_OPEN_PER_PERSON) return;
      qa.items.push({
        id: randomUUID(),
        userId: me,
        name: String(ws.user?.name || "Guest").slice(0, 60),
        text,
        at: Date.now(),
        votes: new Set([me]),
        answered: false,
      });
      break;
    }
    case "qa:vote": {
      const q = find();
      if (!q || q.answered) return;
      if (msg.on === false) q.votes.delete(me);
      else q.votes.add(me);
      break;
    }
    case "qa:answer": {
      const q = find();
      if (!q || !host) return;
      q.answered = msg.answered !== false;
      break;
    }
    case "qa:remove": {
      const q = find();
      if (!q || !(host || q.userId === me)) return;
      qa.items = qa.items.filter((x) => x !== q);
      break;
    }
    case "qa:clear":
      if (!host) return;
      qa.items = [];
      break;
    default:
      return;
  }
  broadcastSoon(room, send);
}
