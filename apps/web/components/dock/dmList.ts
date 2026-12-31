import type { DmMsg, DmThread } from "./types";

// A direct message is drawn the moment it's sent, under an id made up on the
// page. That id never became the server's, so an edit, a delete, a reaction or
// an answer to a message just sent named one the server had never heard of, and
// was dropped without a word (2026-12-29). Now each of these waits for the
// server's answer, and a message that didn't go says so.

/** Not the server's yet: nothing can be done to it but send it again. */
export const unsent = (m: DmMsg) => !!(m.pending || m.failed);

/** What its row on the page goes by: the same before and after the real id
 *  arrives, so the row isn't rebuilt under your pointer. */
export const rowOf = (m: DmMsg) => m.drawnAs || m.id;

const withMsgs = (t: DmThread, msgs: DmMsg[]) => ({ ...t, msgs });

/** The server has it. Its copy takes the place of the one drawn here; on another
 *  page of yours, where none was drawn, it goes at the end. */
export function settleDm(
  threads: DmThread[],
  clientId: string,
  real: DmMsg,
  meId: string,
): DmThread[] {
  const drawn = (t: DmThread) => !!clientId && t.msgs.some((m) => m.id === clientId);
  const here = threads.some(drawn);
  const peerId = real.fromId === meId ? real.toId : real.fromId;
  return threads.map((t) => {
    if (here) {
      if (!drawn(t)) return t;
      const rest = t.msgs.filter((m) => m.id !== real.id);
      const row = { ...real, drawnAs: clientId };
      return withMsgs(
        t,
        rest.map((m) => (m.id === clientId ? row : m)),
      );
    }
    if (t.peerId !== peerId || t.msgs.some((m) => m.id === real.id)) return t;
    return withMsgs(t, [...t.msgs, real]);
  });
}

const change = (threads: DmThread[], id: string, to: (m: DmMsg) => DmMsg | null) =>
  threads.map((t) =>
    t.msgs.some((m) => m.id === id)
      ? withMsgs(
          t,
          t.msgs.flatMap((m) => (m.id === id ? (to(m) ?? []) : m)),
        )
      : t,
  );

/** It didn't go: it stays, marked, so the words aren't lost. */
export const failDm = (threads: DmThread[], id: string) =>
  change(threads, id, (m) => ({ ...m, pending: false, failed: true }));

/** On its way again, as the newest thing said. */
export const retryDm = (threads: DmThread[], m: DmMsg) =>
  threads.map((t) =>
    t.msgs.some((x) => x.id === m.id)
      ? withMsgs(t, [
          ...t.msgs.filter((x) => x.id !== m.id),
          { ...m, pending: true, failed: false },
        ])
      : t,
  );

/** Taken off the page by the person who wrote it. */
export const dropDm = (threads: DmThread[], id: string) => change(threads, id, () => null);

const NEAR_MS = 2 * 60_000;

/** What the server has for a conversation, with anything of yours still unsent
 *  after it. One the server turns out to have (its answer was lost on the way)
 *  is matched by its words and time, each server copy once. */
export function mergeDms(server: DmMsg[], local: DmMsg[]): DmMsg[] {
  const known = new Set(local.map((m) => m.id));
  const rows = new Map(local.map((m) => [m.id, rowOf(m)]));
  const fresh = server.filter((s) => !known.has(s.id));
  const waiting = local.filter(unsent).filter((m) => {
    const i = fresh.findIndex(
      (s) =>
        s.fromId === m.fromId &&
        s.body === m.body &&
        Math.abs(Date.parse(s.createdAt) - Date.parse(m.createdAt)) < NEAR_MS,
    );
    if (i >= 0) rows.set(fresh.splice(i, 1)[0].id, m.id);
    return i < 0;
  });
  const row = (s: DmMsg) => rows.get(s.id) ?? s.id;
  return [...server.map((s) => (row(s) === s.id ? s : { ...s, drawnAs: row(s) })), ...waiting];
}
