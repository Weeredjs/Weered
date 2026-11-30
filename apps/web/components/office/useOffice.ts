"use client";

// What the office's landing floor shows live, read once for every panel that
// shows it: the building's floors (who is where) and the wire. Each panel
// subscribes; one timer asks, however many are on the page.

import { useEffect, useState } from "react";
import { poll, pollLive } from "@/lib/floodMode";
import { loadFloors, type OfficeFloor } from "@/lib/officeFloors";
import { loadWire, type WireItem } from "@/lib/officeWire";
import { applyLook, myLook } from "@/lib/officeLooks";

type Store<T> = {
  value: T | null;
  at: number;
  loading: Promise<void> | null;
  subs: Set<(v: T) => void>;
  stop: (() => void) | null;
  /** Ask again now (set while anything is subscribed). */
  refresh: (() => void) | null;
};

function makeStore<T>(): Store<T> {
  return { value: null, at: 0, loading: null, subs: new Set(), stop: null, refresh: null };
}

function useStore<T>(
  store: Store<T>,
  load: () => Promise<T | null>,
  everyMs: number,
  live: boolean,
): T | null {
  const [value, setValue] = useState<T | null>(store.value);
  useEffect(() => {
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
  }, [store, load, everyMs, live]);
  return value;
}

const floorsStore = makeStore<OfficeFloor[]>();
const wireStore = makeStore<{ items: WireItem[]; updatedAt: string }>();

const loadFloorsOrNull = async (): Promise<OfficeFloor[] | null> => {
  const f = await loadFloors();
  // An empty answer after a good one is a failed read, not an empty building.
  return f.length || !floorsStore.value ? f : null;
};

/** The building's floors, refreshed every half minute, and a moment after
 *  someone comes or goes on this floor (the page hears that over its socket),
 *  so a window lights when the room fills. Null until first read. */
export function useFloors(): OfficeFloor[] | null {
  const floors = useStore(floorsStore, loadFloorsOrNull, 30_000, true);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const kick = () => {
      if (t) clearTimeout(t);
      t = setTimeout(() => {
        // Never more than one extra read every few seconds, however busy the floor.
        if (Date.now() - floorsStore.at > 4000) floorsStore.refresh?.();
      }, 1500);
    };
    const events = ["weered:presence:join", "weered:presence:leave", "weered:presence:state"];
    for (const e of events) window.addEventListener(e, kick);
    // The visitor's own arrival: the first read is before their socket is up.
    const first = setTimeout(kick, 4500);
    return () => {
      if (t) clearTimeout(t);
      clearTimeout(first);
      for (const e of events) window.removeEventListener(e, kick);
    };
  }, []);
  return floors;
}

/** The colours the page wears: on a firm's floor the firm's own (its base and
 *  its accent, where its owner set them), anywhere else the visitor's. Asked
 *  again when either changes ("office:look"). */
export function useFloorLook(floor: OfficeFloor | null): void {
  const suite = floor?.kind === "suite";
  const base = (suite && floor?.look) || "";
  const accent = (suite && floor?.accentColor) || "";
  useEffect(() => {
    const put = () => {
      const mine = myLook();
      applyLook({ base: base || mine?.base || null, accent: accent || mine?.accent || null });
    };
    put();
    window.addEventListener("office:look", put);
    return () => {
      window.removeEventListener("office:look", put);
      applyLook(myLook());
    };
  }, [base, accent]);
}

/** The wire, refreshed every five minutes. Null until first read. */
export function useWire(): { items: WireItem[]; updatedAt: string } | null {
  return useStore(wireStore, loadWire, 5 * 60_000, false);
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

/** The viewer asked their system for less motion. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    try {
      const m = window.matchMedia("(prefers-reduced-motion: reduce)");
      setReduced(m.matches);
      const on = () => setReduced(m.matches);
      m.addEventListener("change", on);
      return () => m.removeEventListener("change", on);
    } catch {
      return undefined;
    }
  }, []);
  return reduced;
}
