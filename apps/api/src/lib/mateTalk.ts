// What was just said between a person and Mate, so a follow-up ("where is
// that?") has the last answer to go on. The server keeps it: a page sent the
// conversation along with each question until 2026-12-30, and a page can say
// anything, so what it called Mate's words may never have been Mate's.
//
// In memory only (the API is one process): the last few turns, gone half an
// hour after the last question and at a restart. Never written down.
import { randomUUID } from "node:crypto";

export type Turn = { role: "user" | "assistant"; content: string };

/** Three questions and their answers. */
const TURNS = 6;
const KEEP_MS = 30 * 60_000;
const MOST = 500;

type Talk = { who: string; floor: string; at: number; turns: Turn[] };
/** Oldest first: a talk moves to the end each time it's added to. */
const talks = new Map<string, Talk>();

/** The talk a page names, if it's this person's, on this floor, and recent;
 *  otherwise a new one. */
export function openTalk(who: string, floor: string, id: unknown, now = Date.now()) {
  const t = typeof id === "string" ? talks.get(id) : undefined;
  if (typeof id === "string" && t?.who === who && t.floor === floor && now - t.at < KEEP_MS)
    return { id, turns: [...t.turns] };
  return { id: randomUUID() as string, turns: [] as Turn[] };
}

/** Adds what was asked and what Mate said. */
export function keepTalk(
  who: string,
  floor: string,
  talk: { id: string; turns: Turn[] },
  asked: string,
  said: string,
  now = Date.now(),
) {
  const turns: Turn[] = [
    ...talk.turns,
    { role: "user", content: asked },
    { role: "assistant", content: said },
  ];
  talks.delete(talk.id);
  talks.set(talk.id, { who, floor, at: now, turns: turns.slice(-TURNS) });
  for (const [id, t] of talks) {
    if (talks.size <= MOST && now - t.at < KEEP_MS) break;
    talks.delete(id);
  }
}
