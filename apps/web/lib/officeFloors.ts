// The office as a building (James 2026-11-29): its floors are the Commons and
// partner firms' suites, each an ordinary lobby (api lib/officeFloors.ts). A
// visitor walks in with a name, as a guest of that one floor, and walks to
// another floor the same way. Only the office's own host shows any of this.

export type OfficeFloor = {
  id: string;
  name: string;
  kind: "commons" | "suite";
  demo: boolean;
  description: string;
  logoUrl: string | null;
  accentColor: string | null;
  rooms: number;
  here: number;
  concierge: { name: string; emoji: string; line: string } | null;
};

// The office host's fetch shim sends api.weered.ca to its own /api.
const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

/** The page is on the office's own host (set before paint by app/layout.tsx). */
export function isProHost(): boolean {
  try {
    return document.documentElement.hasAttribute("data-pro-host");
  } catch {
    return false;
  }
}

export async function loadFloors(): Promise<OfficeFloor[]> {
  try {
    const r = await fetch(`${API}/office/directory`, { cache: "no-store" });
    const j = await r.json();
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
export async function enterFloor(id: string, name: string): Promise<string> {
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
    window.location.assign(`/lobby/${encodeURIComponent(j.lobbyId)}`);
    return "";
  }
  if (r?.status === 429) return "Too many tries from here. Give it a few minutes.";
  return j?.message || "That didn't work. Try again in a moment.";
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
