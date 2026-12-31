// The office as a building. Its floors are ordinary Weered lobbies; these two
// variables in apps/api/.env say which ones the office's door leads to, in the
// order the directory lists them:
//
//   OFFICE_COMMONS_LOBBY=commons           the open floor anyone can walk into
//   OFFICE_SUITES=ravelstone:demo,acme     suites: a partner firm's own lobby
//                                          (":demo" marks a demonstration suite)
//
// A suite can also say what kind of firm it is (2026-11-30), which is how the
// building groups its floors: ":carrier", ":mga" or ":brokerage", in any order
// with ":demo" ("northfield:demo:carrier").
//
// ":preview" (2026-11-30) is a floor made ready for a firm that has not said
// yes: it is reached by its own link (/suite/<id>) and is on no directory, so
// nobody is shown as a tenant before they are one.
//
// Firms that open their own floor through the builder (2026-12-04) are added
// from lib/officeTenants.ts, after these.
//
// Unset both and the office is the Review Room alone, as before. A floor is
// entered as a guest of that one lobby (routes/guestJoin.ts), so nothing here
// widens what a guest can reach.

import { activeTenantFloors, readTenants } from "./officeTenants";

// "space": one of the building's shared rooms that isn't a firm (poker, co-work,
// study, FakeOut).
export type FloorTier = "" | "carrier" | "mga" | "brokerage" | "space";
export type FloorRef = {
  id: string;
  kind: "commons" | "suite";
  demo: boolean;
  /** What kind of firm a suite is, when it says. */
  tier: FloorTier;
  /** Reached by its own link only: on no directory. */
  preview: boolean;
};

const TIERS = new Set(["carrier", "mga", "brokerage", "space"]);

const ID = /^[A-Za-z0-9_-]{1,64}$/;
let cached: { key: string; floors: FloorRef[] } | null = null;

export function officeFloors(): FloorRef[] {
  const commons = String(process.env.OFFICE_COMMONS_LOBBY || "").trim();
  const suites = String(process.env.OFFICE_SUITES || "").trim();
  // Firms' own floors from the builder (lib/officeTenants.ts) join the list.
  const tenants = activeTenantFloors();
  const key = `${commons}|${suites}|${tenants.map((t) => `${t.id}:${t.tier}:${t.preview ? "p" : ""}`).join(",")}`;
  if (cached?.key === key) return cached.floors;
  const floors: FloorRef[] = [];
  const seen = new Set<string>();
  if (ID.test(commons)) {
    floors.push({ id: commons, kind: "commons", demo: false, tier: "", preview: false });
    seen.add(commons);
  }
  for (const raw of suites.split(",")) {
    const [id = "", ...rest] = raw.trim().split(":");
    if (!ID.test(id) || seen.has(id)) continue;
    seen.add(id);
    const flags = rest.map((f) => f.trim().toLowerCase());
    floors.push({
      id,
      kind: "suite",
      demo: flags.includes("demo"),
      tier: (flags.find((f) => TIERS.has(f)) || "") as FloorTier,
      preview: flags.includes("preview"),
    });
  }
  for (const t of tenants) {
    if (!ID.test(t.id) || seen.has(t.id)) continue;
    seen.add(t.id);
    floors.push({ id: t.id, kind: "suite", demo: false, tier: t.tier || "", preview: !!t.preview });
  }
  cached = { key, floors };
  return floors;
}

/** The floors a directory shows: every one that isn't a preview, and the one
 *  preview the asker named (they came by its link, or are standing on it). */
export function listedFloors(alsoPreview: string): FloorRef[] {
  return officeFloors().filter((f) => !f.preview || f.id === alsoPreview);
}

/** The Commons' lobby id, or "" when there is none. */
export function commonsLobbyId(): string {
  return officeFloors().find((f) => f.kind === "commons")?.id || "";
}

/** One of the office's floors (its rooms carry no Weered robot). */
export function isOfficeFloor(lobbyId: string | null | undefined): boolean {
  if (!lobbyId) return false;
  return officeFloors().some((f) => f.id === lobbyId);
}

/** A firm's own floors (not the Commons, not a shared space), whether or not
 *  the firm still pays. What was said on one stays its members' business: a
 *  floor whose plan ran out left the list above, and its board and its rooms
 *  were then treated as any gaming lobby's (hardening 2026-12-22). */
export function firmFloorIds(): string[] {
  const now = officeFloors()
    .filter((f) => f.kind === "suite" && f.tier !== "space")
    .map((f) => f.id);
  const ever = readTenants()
    .floors.filter((t) => t.tier !== "space")
    .map((t) => t.id);
  return [...new Set([...now, ...ever])];
}

/** On Reply All now, or a firm's floor that was. For what may be shown of it
 *  elsewhere; whether it's open for business is isOfficeFloor's. */
export function everOfficeFloor(lobbyId: string | null | undefined): boolean {
  return !!lobbyId && (isOfficeFloor(lobbyId) || firmFloorIds().includes(lobbyId));
}

/** The building's own: the Commons, and every firm's floor there has been. Its
 *  directory lists them and Weered's lists never do (lib/floorCheckout.ts
 *  openFloor), so neither is a choice an owner is given (hardening 2026-12-29).
 *  A shared space is one of Weered's lobbies, listed as any other. */
export function buildingsOwn(lobbyId: string | null | undefined): boolean {
  return !!lobbyId && (lobbyId === commonsLobbyId() || firmFloorIds().includes(lobbyId));
}
