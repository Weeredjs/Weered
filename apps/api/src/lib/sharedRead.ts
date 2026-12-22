import { BoundedMap } from "./boundedMap";

// One read of someone else's service, shared by everyone who asks for it.
//
// Most game and sports pages went to the other service for every visitor, or
// kept whatever came back, a maintenance page included (hardening 2026-12-22).
// Here:
//
// - people asking for the same thing at the same moment share one request;
// - only a real answer is kept, so an outage never replaces what we had;
// - while the service is failing the last answer stands, and it's left alone
//   for a little while before anyone asks again.

export type ReadRules<T> = {
  /** How long an answer counts as current. */
  freshMs: number | ((answer: T) => number);
  /** An answer younger than this is given at once, and a newer one is fetched
   *  behind it, so nobody waits on the other service. */
  behindMs?: number;
  /** While the service is failing, an answer younger than this still stands. */
  staleMs?: number;
  /** After a failure nobody asks again for this long. */
  retryMs?: number;
  /** False for a reply that isn't an answer (an empty list that can't be). */
  good?: (answer: T) => boolean;
};

/** Runs `load` once for everyone asking for `key` while it is under way. */
export function oneRead() {
  const going = new Map<string, Promise<any>>();
  return <T>(key: string, load: () => Promise<T>): Promise<T> => {
    const now = going.get(key);
    if (now) return now;
    const p = (async () => load())().finally(() => going.delete(key));
    going.set(key, p);
    return p;
  };
}

/** Reads kept under a key, at most `max` of them. A read that fails with
 *  nothing to fall back on throws, to everyone who was waiting for it. */
export function sharedReads(max: number) {
  const kept = new BoundedMap<string, { data: any; at: number; until: number }>(max);
  const failed = new BoundedMap<string, { error: unknown; until: number }>(max);
  const once = oneRead();

  return async function read<T>(
    key: string,
    rules: ReadRules<T>,
    load: () => Promise<T>,
  ): Promise<T> {
    const have = kept.get(key);
    const now = Date.now();
    if (have && now < have.until) return have.data;
    const younger = (ms = 0) => !!have && Date.now() - have.at < ms;

    const bad = failed.get(key);
    if (bad && now < bad.until) {
      if (younger(rules.staleMs)) return have!.data;
      throw bad.error;
    }

    const asked = once(key, async () => {
      try {
        const data = await load();
        if (rules.good && !rules.good(data)) throw new Error("no_answer");
        const at = Date.now();
        const fresh = typeof rules.freshMs === "function" ? rules.freshMs(data) : rules.freshMs;
        // To the back of the line, so what's in use isn't what gets let go.
        kept.delete(key);
        kept.set(key, { data, at, until: at + fresh });
        failed.delete(key);
        return data;
      } catch (error) {
        failed.set(key, { error, until: Date.now() + (rules.retryMs ?? 30_000) });
        throw error;
      }
    });

    if (younger(rules.behindMs)) {
      asked.catch(() => {}); // the next one to ask hears about it
      return have!.data;
    }
    try {
      return await asked;
    } catch (error) {
      if (younger(rules.staleMs)) return have!.data;
      throw error;
    }
  };
}
