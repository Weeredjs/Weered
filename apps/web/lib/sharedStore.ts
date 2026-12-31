"use client";

// Something read from the server once for every panel that shows it: each
// panel subscribes, and one timer asks however many are on the page.

import { useEffect, useState } from "react";
import { poll, pollLive } from "./floodMode";

export type Store<T> = {
  value: T | null;
  at: number;
  loading: Promise<void> | null;
  subs: Set<(v: T) => void>;
  stop: (() => void) | null;
  /** Ask again now (set while anything is subscribed). */
  refresh: (() => void) | null;
};

export function makeStore<T>(): Store<T> {
  return { value: null, at: 0, loading: null, subs: new Set(), stop: null, refresh: null };
}

export function useStore<T>(
  store: Store<T>,
  load: () => Promise<T | null>,
  everyMs: number,
  live: boolean,
  on = true,
): T | null {
  const [value, setValue] = useState<T | null>(store.value);
  useEffect(() => {
    if (!on) return;
    const refresh = () => {
      if (store.loading) return;
      store.loading = load()
        .then((v) => {
          if (v === null) return;
          store.value = v;
          store.at = Date.now();
          for (const s of store.subs) s(v);
        })
        .finally(() => {
          store.loading = null;
        });
    };
    store.subs.add(setValue);
    store.refresh = refresh;
    if (store.value !== null) setValue(store.value);
    if (!store.value || Date.now() - store.at > everyMs) refresh();
    if (!store.stop) store.stop = (live ? pollLive : poll)(refresh, everyMs);
    return () => {
      store.subs.delete(setValue);
      if (!store.subs.size && store.stop) {
        store.stop();
        store.stop = null;
        store.refresh = null;
      }
    };
  }, [store, load, everyMs, live, on]);
  return value;
}

/** A clock that ticks once a minute, for "3 min ago" and the time of day. */
export function useMinute(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}
