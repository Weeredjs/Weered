// The office as a building (James 2026-11-29): its floors are the Commons and
// partner firms' suites, each an ordinary lobby (api lib/officeFloors.ts). A
// visitor walks in with a name, as a guest of that one floor, and walks to
// another floor the same way. Only the office's own host shows any of this.

import { isGuestSession } from "./guestSession";

export type OfficeFloor = {
  id: string;
  name: string;
  kind: "commons" | "suite";
  demo: boolean;
  /** What kind of firm a suite is, when it says (api lib/officeFloors.ts). */
  tier?: "" | "carrier" | "mga" | "brokerage" | "space";
  /** Made ready for a firm that hasn't said yes: on no directory but its own. */
  preview?: boolean;
  /** The base colour its owner chose for the floor (lib/officeLooks.ts). */
  look?: string | null;
  description: string;
  logoUrl: string | null;
  accentColor: string | null;
  rooms: number;
  here: number;
  /** The floor's rooms and who is in each now: the building's lit windows. */
  roomList?: { id: string; name: string; here: number }[];
  concierge: { name: string; emoji: string; line: string } | null;
  /** The floor's banner, behind its card in the directory. */
  bannerUrl?: string | null;
  /** false: the floor carries no Fathom. */
  fathom?: boolean;
  /** Its trade (api lib/industries.ts): "benefits" unless the firm chose another. */
  trade?: string;
};

// The office host's fetch shim sends api.weered.ca to its own /api.
const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

/** The page is on the office's own host (set before paint by app/layout.tsx). */
/** On Reply All's own name (replyall.group or a firm's subdomain), not the
 *  ECEB office's host: there's no Review Room door here (app/foyer is ECEB's). */
export function onReplyAll(): boolean {
  try {
    return /(^|\.)replyall\.group$/i.test(location.hostname);
  } catch {
    return false;
  }
}

export function isProHost(): boolean {
  try {
    return document.documentElement.hasAttribute("data-pro-host");
  } catch {
    return false;
  }
}

/** The floor this page is on or is the door of: a preview floor is listed
 *  only for someone who names it. */
function namedFloor(): string {
  try {
    const onFloor = window.location.pathname.match(/^\/(?:lobby|room)\/([A-Za-z0-9_-]{1,64})/);
    if (onFloor) return onFloor[1];
    const door = new URLSearchParams(window.location.search).get("suite") || "";
    if (/^[A-Za-z0-9_-]{1,64}$/.test(door)) return door;
    return localStorage.getItem("weered_guest_lobby") || "";
  } catch {
    return "";
  }
}

let founderRoom = "";

/** Where "James Stirling's office" goes: his own office on Reply All, the
 *  Review Room's door on the ECEB office's host. Null when there's nowhere to
 *  send them (he has no office open, or they're here on a guest pass). Known
 *  once loadFloors() has answered. */
export function founderDoor(): string | null {
  if (!onReplyAll()) return "/";
  return founderRoom && !isGuestSession() ? `/room/${founderRoom}` : null;
}

export async function loadFloors(): Promise<OfficeFloor[]> {
  try {
    const named = namedFloor();
    const r = await fetch(
      `${API}/office/directory${named ? `?suite=${encodeURIComponent(named)}` : ""}`,
      { cache: "no-store" },
    );
    const j = await r.json();
    const room = String(j?.founder?.roomId || "");
    if (j?.ok) founderRoom = /^my-[0-9a-f]{12}$/.test(room) ? room : "";
    return j?.ok && Array.isArray(j.floors) ? j.floors : [];
  } catch {
    return [];
  }
}

/** The name the visitor came in with (the guest's own session copy). */
export function visitorName(): string {
  try {
    return String(JSON.parse(localStorage.getItem("weered_user") || "{}")?.name || "").trim();
  } catch {
    return "";
  }
}

/** Walk in to a floor: a fresh guest session for it, then its lobby, loaded
 *  whole so nothing of the last floor (its socket, its voice) carries on.
 *  Resolves only when it didn't work, with what to tell the visitor. */
export async function enterFloor(id: string, name: string, room = ""): Promise<string> {
  const r = await fetch(`${API}/office/enter`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lobby: id, name: name.trim() }),
  }).catch(() => null);
  const j = r ? await r.json().catch(() => null) : null;
  if (j?.ok && j.lobbyId) {
    try {
      localStorage.setItem("weered_user", JSON.stringify(j.user));
      localStorage.setItem("weered_guest_lobby", String(j.lobbyId)); // lib/guestSession.ts
    } catch {}
    window.location.assign(floorPath(String(j.lobbyId), room));
    return "";
  }
  if (r?.status === 429) return "Too many tries from here. Give it a few minutes.";
  return j?.message || "That didn't work. Try again in a moment.";
}

/** Go to a floor from inside the building, whoever is asking. A visitor walks
 *  in under the name they came with; someone signed in (the host) just opens
 *  the floor, and keeps their own session. Resolves only when it didn't work. */
export async function goToFloor(id: string, room = "", fallbackName = ""): Promise<string> {
  let user: any = null;
  try {
    user = JSON.parse(localStorage.getItem("weered_user") || "null");
  } catch {}
  if (user && !user.isGuest) {
    window.location.assign(floorPath(id, room));
    return "";
  }
  const name = String(user?.name || fallbackName || "").trim();
  if (!name) {
    // Reply All has no visitors' door: everyone signs in (James 2026-12-05).
    window.location.assign(
      onReplyAll() ? `/login?next=${encodeURIComponent(floorPath(id, room))}` : "/foyer",
    );
    return "";
  }
  return enterFloor(id, name, room);
}

/** A floor's address: one of its rooms when named, else its lobby. */
export function floorPath(id: string, room = ""): string {
  return /^[A-Za-z0-9_-]{1,64}$/.test(room)
    ? `/room/${encodeURIComponent(room)}`
    : `/lobby/${encodeURIComponent(id)}`;
}

/** What kind of firm a suite is, as the building labels it. */
export function tierLabel(f: Pick<OfficeFloor, "kind" | "tier">): string {
  if (f.kind === "commons") return "Open floor";
  if (f.tier === "carrier") return "Insurer";
  if (f.tier === "mga") return "MGA";
  if (f.tier === "brokerage") return "Brokerage";
  if (f.tier === "space") return "Common space";
  return "Suite";
}

/** What the directory calls a floor. */
export function floorKind(f: Pick<OfficeFloor, "kind" | "demo">): string {
  return f.kind === "commons" ? "Open floor" : f.demo ? "Demo suite" : "Suite";
}

/** The concierge's line for this visitor ({name} is theirs). */
export function conciergeLine(f: OfficeFloor, name: string): string {
  const line = f.concierge?.line || "";
  return line.replaceAll("{name}", name || "there");
}
