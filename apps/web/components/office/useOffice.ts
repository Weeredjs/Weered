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
export function useFloors(on = true): OfficeFloor[] | null {
  const floors = useStore(floorsStore, loadFloorsOrNull, 30_000, true, on);
  useEffect(() => {
    if (!on) return;
    let t: ReturnType<typeof setTimeout> | null = null;
    const kick = () => {
      if (t) clearTimeout(t);
      t = setTimeout(() => {
        // Never more than one extra read every few seconds, however busy the floor.
        if (Date.now() - floorsStore.at > 4000) floorsStore.refresh?.();
      }, 1500);
    };
    const events = [
      "weered:presence:join",
      "weered:presence:leave",
      "weered:presence:state",
      "weered:lobby:activity",
    ];
    for (const e of events) window.addEventListener(e, kick);
    // The visitor's own arrival: the first read is before their socket is up.
    const first = setTimeout(kick, 4500);
    return () => {
      if (t) clearTimeout(t);
      clearTimeout(first);
      for (const e of events) window.removeEventListener(e, kick);
    };
  }, [on]);
  return floors;
}

/** The colours the page wears: on a firm's floor the firm's own (its base and
 *  its accent, where its owner set them), anywhere else the visitor's. Asked
 *  again when either changes ("office:look"). */
export function useFloorLook(floor: OfficeFloor | null, on = true): void {
  const suite = floor?.kind === "suite";
  const base = (suite && floor?.look) || "";
  const accent = (suite && floor?.accentColor) || "";
  useEffect(() => {
    if (!on) return;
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
  }, [base, accent, on]);
}

/** The wire, refreshed every five minutes. Null until first read. */
export function useWire(): { items: WireItem[]; updatedAt: string } | null {
  return useStore(wireStore, loadWire, 5 * 60_000, false);
}

/** The page is on the office's own host. False until the page has mounted, so
 *  what the server drew and the first paint agree. */
export function useProHost(): boolean {
  const [pro, setPro] = useState(false);
  useEffect(() => {
    try {
      setPro(document.documentElement.hasAttribute("data-pro-host"));
    } catch {}
  }, []);
  return pro;
}

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";
const cardLines = new Map<string, string>();
const cardLinks = new Map<string, string>();
type CardFirm = {
  firm: string;
  confirmed: boolean;
  title: string;
  mark: string;
  credentials: string;
  bio: string;
};
const cardFirms = new Map<string, CardFirm>();
const asked = new Set<string>();
const queued = new Set<string>();
const cardListeners = new Set<() => void>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

// Everyone asked for in the same moment goes in one request: a chat full of
// names asks once, not once per name (the API allows 60 a minute).
function flushCards() {
  flushTimer = null;
  const want = [...queued];
  queued.clear();
  for (let i = 0; i < want.length; i += 60) {
    fetch(`${API}/office/people?ids=${encodeURIComponent(want.slice(i, i + 60).join(","))}`)
      .then((r) => r.json())
      .then((j) => {
        if (!j?.ok || !Array.isArray(j.people)) return;
        for (const p of j.people) {
          if (!p?.id) continue;
          const id = String(p.id);
          const line = [p.title, p.firm].filter(Boolean).join(" · ");
          if (line) cardLines.set(id, line);
          cardFirms.set(id, {
            firm: String(p.firm || ""),
            confirmed: p.confirmed === true,
            title: String(p.title || ""),
            mark: typeof p.mark === "string" && /^(https:\/\/|\/(?!\/))/.test(p.mark) ? p.mark : "",
            credentials: String(p.credentials || ""),
            bio: String(p.bio || ""),
          });
          if (typeof p.link === "string" && /^https:\/\/www\.linkedin\.com\/in\//.test(p.link))
            cardLinks.set(id, p.link);
        }
        for (const f of cardListeners) f();
      })
      .catch(() => {});
  }
}

/** What each of these people does and where ("Advisor · Acme Benefits"), from
 *  their card: the line under a name in a list of who is on a floor. Asked
 *  once per person per page; someone with no card has no line. */
export function usePeopleCards(ids: string[]): Record<string, string> {
  const key = [...new Set(ids.filter(Boolean))].sort((a, b) => a.localeCompare(b)).join(",");
  const [, bump] = useState(0);
  useEffect(() => {
    const f = () => bump((n) => n + 1);
    cardListeners.add(f);
    return () => {
      cardListeners.delete(f);
    };
  }, []);
  useEffect(() => {
    const want = key.split(",").filter((id) => id && !asked.has(id));
    if (!want.length) return;
    for (const id of want) {
      asked.add(id);
      queued.add(id);
    }
    if (!flushTimer) flushTimer = setTimeout(flushCards, 40);
  }, [key]);
  const out: Record<string, string> = {};
  for (const id of key.split(",")) {
    const line = cardLines.get(id);
    if (line) out[id] = line;
  }
  return out;
}

/** One person's card: the line under their name, their LinkedIn page, and the
 *  firm on it, confirmed when the firm's own floor confirmed them (James
 *  2026-12-06: "it should be your firm"). */
export function usePersonCard(id: string): CardFirm & { line: string; link: string } {
  const lines = usePeopleCards(id ? [id] : []);
  const f = cardFirms.get(id);
  return {
    line: lines[id] || "",
    link: cardLinks.get(id) || "",
    title: f?.title || "",
    firm: f?.firm || "",
    confirmed: !!f?.confirmed,
    mark: f?.mark || "",
    credentials: f?.credentials || "",
    bio: f?.bio || "",
  };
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
