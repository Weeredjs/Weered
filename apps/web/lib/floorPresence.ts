"use client";

// Who is where on a Reply All floor (James 2026-12-07, after the "place" films:
// "Yes to all of that": who's in which room, counts that move as people do,
// status that keeps up). One read of the floor's presence (GET
// /lobbies/:id/presence, which already leaves out where someone is when the
// viewer couldn't enter that room) shared by every part of the page, read
// again when the floor says someone came, went or changed status
// (lobby:activity, sent per floor and throttled: api lib/roomState.ts), and
// every 20 s regardless.
import { useEffect, useState } from "react";
import { refreshStatuses } from "./myOffice";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

export type FloorPerson = {
  id: string;
  name: string;
  avatar?: string | null;
  avatarColor?: string | null;
  roomId?: string | null;
  roomName?: string | null;
  isAway?: boolean;
};

type Entry = {
  users: FloorPerson[];
  at: number;
  subs: Set<() => void>;
  busy: boolean;
  stop?: () => void;
};
const stores = new Map<string, Entry>();

async function load(lobbyId: string, e: Entry) {
  if (e.busy) return;
  e.busy = true;
  try {
    const r = await fetch(`${API}/lobbies/${encodeURIComponent(lobbyId)}/presence`, {
      credentials: "include",
    });
    const j = await r.json().catch(() => null);
    if (j?.ok && Array.isArray(j.users)) {
      e.users = j.users.filter((u: FloorPerson) => u && u.id && u.id !== "operator");
      e.at = Date.now();
      for (const f of e.subs) f();
    }
  } catch {
    // The next push or tick tries again.
  } finally {
    e.busy = false;
  }
}

function start(lobbyId: string, e: Entry) {
  let soon: ReturnType<typeof setTimeout> | null = null;
  const kick = (ev: Event) => {
    const d = (ev as CustomEvent).detail as { lobbyId?: string | null } | undefined;
    if (d?.lobbyId && d.lobbyId !== lobbyId) return;
    if (soon) return;
    // Spread a floor's readers out; never twice inside 2.5 s.
    const wait = Math.max(600 + Math.random() * 900, 2500 - (Date.now() - e.at));
    soon = setTimeout(() => {
      soon = null;
      void load(lobbyId, e);
      refreshStatuses();
    }, wait);
  };
  window.addEventListener("weered:lobby:activity", kick);
  const tick = setInterval(() => {
    if (typeof document !== "undefined" && document.hidden) return;
    void load(lobbyId, e);
  }, 20_000);
  e.stop = () => {
    window.removeEventListener("weered:lobby:activity", kick);
    clearInterval(tick);
    if (soon) clearTimeout(soon);
  };
}

/** Everyone on a floor now, with the room each is in (when the viewer may know). */
export function useFloorPresence(lobbyId: string | null | undefined, on = true): FloorPerson[] {
  const id = on && lobbyId ? String(lobbyId) : "";
  const [, bump] = useState(0);
  useEffect(() => {
    if (!id) return;
    let e = stores.get(id);
    if (!e) {
      e = { users: [], at: 0, subs: new Set(), busy: false };
      stores.set(id, e);
    }
    const f = () => bump((n) => n + 1);
    e.subs.add(f);
    if (!e.stop) start(id, e);
    if (Date.now() - e.at > 5000) void load(id, e);
    const entry = e;
    return () => {
      entry.subs.delete(f);
      if (!entry.subs.size) {
        entry.stop?.();
        entry.stop = undefined;
      }
    };
  }, [id]);
  return id ? stores.get(id)?.users || [] : [];
}

/** The room someone is in on this floor, by name: not the floor's own lobby. */
export function placeOf(people: FloorPerson[], userId: string | null | undefined, lobbyId: string) {
  if (!userId) return null;
  const p = people.find((u) => u.id === userId);
  if (!p?.roomId || p.roomId === lobbyId || p.roomId.startsWith("lobby:")) return null;
  return { roomId: p.roomId, roomName: p.roomName || "a room" };
}

/** Who is in each room, by room id. */
export function peopleByRoom(people: FloorPerson[], lobbyId: string): Map<string, FloorPerson[]> {
  const m = new Map<string, FloorPerson[]>();
  for (const p of people) {
    if (!p.roomId || p.roomId === lobbyId) continue;
    const arr = m.get(p.roomId) || [];
    arr.push(p);
    m.set(p.roomId, arr);
  }
  return m;
}
