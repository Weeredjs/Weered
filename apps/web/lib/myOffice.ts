// My office, from the page (api routes/myOffice.ts): the member's own office,
// and everyone's office status, asked for in batches and kept a short while so
// a list of forty names is one request, not forty.
import { useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

export type Door = "open" | "knock" | "dnd";
export type StatusMode = "auto" | "available" | "busy" | "away";
export type ShownStatus = {
  state: "available" | "occupied" | "busy" | "away" | "offline";
  label: string;
  roomId: string;
};
export type MyOffice = {
  roomId: string;
  name: string;
  lobbyId: string;
  floorName: string;
  pinned: boolean;
  door: Door;
  mode: StatusMode;
  text: string;
  status: ShownStatus;
};

export const OFFICE_EVENT = "weered:my-office";

export const isMyOfficeRoom = (roomId: string) => /^my-[0-9a-f]{12}$/.test(String(roomId || ""));

export const DOOR_LABEL: Record<Door, string> = {
  open: "Open",
  knock: "Knock first",
  dnd: "Do not disturb",
};
export const MODE_LABEL: Record<StatusMode, string> = {
  auto: "Automatic",
  available: "Available",
  busy: "Busy",
  away: "Away",
};
export const STATE_COLOUR: Record<ShownStatus["state"], string> = {
  available: "#3fb950",
  occupied: "#EF9F27",
  busy: "#e5534b",
  away: "#8b949e",
  offline: "transparent",
};

export async function loadMyOffice(): Promise<MyOffice | null> {
  try {
    const r = await fetch(`${API}/office/mine`, { credentials: "include", cache: "no-store" });
    const j = await r.json();
    return j?.office || null;
  } catch {
    return null;
  }
}

async function call(method: "POST" | "PATCH", body: unknown) {
  const r = await fetch(`${API}/office/mine`, {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j?.office) throw new Error(j?.message || "That didn't save. Try again.");
  const o = j.office as MyOffice;
  window.dispatchEvent(new CustomEvent(OFFICE_EVENT, { detail: o }));
  forget(o.roomId);
  return o;
}

export const openMyOffice = (lobbyId: string) => call("POST", { lobbyId });
export const setMyOffice = (patch: {
  door?: Door;
  mode?: StatusMode;
  text?: string;
  pin?: string;
}) => call("PATCH", patch);

/** The member's own office, kept fresh when any part of the page changes it. */
export function useMyOffice(on: boolean): [MyOffice | null | undefined, (o: MyOffice) => void] {
  const [o, setO] = useState<MyOffice | null | undefined>(undefined);
  useEffect(() => {
    if (!on) return setO(null);
    let off = false;
    const load = () => loadMyOffice().then((x) => !off && setO(x));
    void load();
    const changed = (e: Event) => setO((e as CustomEvent).detail as MyOffice);
    window.addEventListener(OFFICE_EVENT, changed);
    const t = setInterval(load, 30_000);
    return () => {
      off = true;
      window.removeEventListener(OFFICE_EVENT, changed);
      clearInterval(t);
    };
  }, [on]);
  return [o, setO];
}

// ---- Everyone's status, batched ---------------------------------------------

const TTL = 20_000;
const known = new Map<string, { s: ShownStatus | null; at: number }>();
const listeners = new Map<string, Set<() => void>>();
let queue = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;

/** Ask everyone's status again (someone came or went). */
export function refreshStatuses() {
  forget("");
}

function forget(_roomId: string) {
  // Stale, not gone: each dot keeps showing until its fresh answer lands.
  for (const [id, k] of known) {
    k.at = 0;
    if (listeners.get(id)?.size) want(id);
  }
}

function flush() {
  timer = null;
  const ids = [...queue].slice(0, 80);
  queue = new Set([...queue].slice(80));
  if (queue.size) timer = setTimeout(flush, 50);
  if (!ids.length) return;
  fetch(`${API}/office/member-status?ids=${encodeURIComponent(ids.join(","))}`, {
    cache: "no-store",
  })
    .then((r) => r.json())
    .then((j) => {
      const got = (j?.statuses || {}) as Record<string, ShownStatus>;
      for (const id of ids) {
        known.set(id, { s: got[id] || null, at: Date.now() });
        for (const fn of listeners.get(id) || []) fn();
      }
    })
    .catch(() => {});
}

function want(id: string) {
  const k = known.get(id);
  if (k && Date.now() - k.at < TTL) return;
  queue.add(id);
  if (!timer) timer = setTimeout(flush, 40);
}

/** A member's office status, or null when they have no office. */
export function useOfficeStatus(userId: string | null | undefined, on = true): ShownStatus | null {
  const id = String(userId || "");
  const [, bump] = useState(0);
  useEffect(() => {
    if (!on || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) return;
    const fn = () => bump((n) => n + 1);
    let set = listeners.get(id);
    if (!set) listeners.set(id, (set = new Set()));
    set.add(fn);
    want(id);
    const t = setInterval(() => want(id), TTL + 1000);
    return () => {
      set!.delete(fn);
      clearInterval(t);
    };
  }, [id, on]);
  return on ? known.get(id)?.s || null : null;
}
