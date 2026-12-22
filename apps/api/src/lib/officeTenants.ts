// Firms' own floors on Reply All (James 2026-12-04: the lobby builder "with
// the $100 gate at the end", $100 a month or $1,000 a year to Scotia Blue's
// Stripe, founding firms through a code). A floor opened here joins the
// building beside the ones OFFICE_SUITES names (lib/officeFloors.ts), with no
// change to the database's shape: the list lives in a small file next to the
// office's bookings.
//
//   floors     every firm floor opened through the builder, and how it's held
//   codes      founding-firm codes James hands out, one floor each
//   pending    checkouts on their way: each holds its address for an hour, and
//              is kept a few days so that a payment made without the buyer's
//              browser coming back still opens the floor (lib/floorCheckout.ts)
import { existsSync, readFileSync } from "node:fs";
import { writeJsonFile } from "./jsonStore";
import type { FloorTier } from "./officeFloors";

export const TENANTS_FILE = () =>
  process.env.OFFICE_FLOORS_FILE || "/opt/weered/office-floors.json";

export type FloorPlan = "founding" | "month" | "year";
export type TenantFloor = {
  id: string;
  name: string;
  tier: FloorTier;
  plan: FloorPlan;
  ownerId: string;
  status: "active" | "lapsed";
  /** Stripe's, for a paid floor. */
  customer?: string;
  subscription?: string;
  /** The founding code it came in on. */
  code?: string;
  /** Made ready for a firm before it's a tenant (lib/officeFloors.ts ":preview"):
   *  reached by its own link only, on no directory. */
  preview?: boolean;
  /** false: no Fathom on this floor (no desk row, no case in its rooms), for
   *  a firm Fathom isn't for (James 2026-12-05, Eau Claire, Benefits Alliance). */
  fathom?: boolean;
  /** A founding floor its firm claimed (lib/floorClaims.ts): when, and free
   *  until a year on (James 2026-12-06: "Free for a year"). */
  claimedAt?: string;
  freeUntil?: string;
  /** Its trade (lib/industries.ts): the wire it reads. Group benefits unless set. */
  industry?: string;
  /** The floor whose visitor came to open it ("Get one" on that floor): the
   *  broker who brought them (James 2026-12-06: give the broker a cut). */
  referredBy?: string;
  /** Its lobby was deleted (lib/lobbyDelete.ts): out of the building, and
   *  `stopBilling` until Stripe has confirmed it won't renew. */
  closedAt?: string;
  stopBilling?: boolean;
  lapsedAt?: string;
  lapsedBecause?: string;
  at: string;
};
export type FoundingCode = {
  code: string;
  note?: string;
  /** A test code (James's own walk-through): its floor gets the owners' mail
   *  even while ONBOARDING_MAIL is off (lib/floorOnboarding.ts). */
  test?: boolean;
  usedBy?: string;
  floor?: string;
  usedAt?: string;
};
export type PendingFloor = {
  session: string;
  id: string;
  name: string;
  tier: FloorTier;
  plan: "month" | "year";
  userId: string;
  industry?: string;
  referredBy?: string;
  at: string;
  /** Paid for, and its floor couldn't be opened: why. James has been told. */
  stuck?: string;
};
export type TenantStore = { floors: TenantFloor[]; codes: FoundingCode[]; pending: PendingFloor[] };

const HOLD_MS = 60 * 60_000;
const KEEP_PENDING_MS = 4 * 24 * 60 * 60_000;
const empty = (): TenantStore => ({ floors: [], codes: [], pending: [] });

let cache: { at: number; store: TenantStore } | null = null;

export function readTenants(): TenantStore {
  if (cache && Date.now() - cache.at < 5_000) return cache.store;
  const file = TENANTS_FILE();
  let store = empty();
  try {
    if (existsSync(file)) {
      const j = JSON.parse(readFileSync(file, "utf8"));
      store = {
        floors: Array.isArray(j?.floors) ? j.floors : [],
        codes: Array.isArray(j?.codes) ? j.codes : [],
        pending: Array.isArray(j?.pending) ? j.pending : [],
      };
    }
  } catch {
    // An unreadable file opens no floor, never takes the building down (the
    // last good read stands), and is never written over (lib/jsonStore.ts).
    if (cache) store = cache.store;
  }
  cache = { at: Date.now(), store };
  return store;
}

export function writeTenants(store: TenantStore) {
  const file = TENANTS_FILE();
  const now = Date.now();
  const clean: TenantStore = {
    floors: store.floors,
    codes: store.codes,
    pending: store.pending.filter((p) => p.stuck || now - Date.parse(p.at) < KEEP_PENDING_MS),
  };
  writeJsonFile(file, clean, 2);
  cache = { at: now, store: clean };
}

/** The firms' floors the building shows: every active one. */
export function activeTenantFloors(): TenantFloor[] {
  return readTenants().floors.filter((f) => f.status === "active" && !f.closedAt);
}

/** A floor that carries no Fathom (TenantFloor.fathom false). */
export function fathomOffOn(lobbyId: string | null | undefined): boolean {
  if (!lobbyId) return false;
  return readTenants().floors.some((f) => f.id === lobbyId && f.fathom === false);
}

/** An address held by someone else's checkout still on its way: the buyer who
 *  pressed back is not held off their own address. */
export function heldByCheckout(id: string, now = Date.now(), except = ""): boolean {
  return readTenants().pending.some(
    (p) => p.id === id && p.userId !== except && (p.stuck || now - Date.parse(p.at) < HOLD_MS),
  );
}

/** A founding code that's still unused, matched without regard to case. */
export function freeCode(code: unknown): FoundingCode | null {
  const c = String(code || "")
    .trim()
    .toUpperCase();
  if (!c) return null;
  return readTenants().codes.find((x) => x.code.toUpperCase() === c && !x.usedBy) || null;
}

/** Take a founding code for a floor before the floor is made. Checking it,
 *  making the floor and only then marking it let one code open many floors at
 *  once (hardening 2026-12-20). Synchronous: nothing runs between the check and
 *  the mark. */
export function takeCode(code: unknown, userId: string, floor: string): FoundingCode | null {
  const c = String(code || "")
    .trim()
    .toUpperCase();
  if (!c) return null;
  const store = readTenants();
  const hit = store.codes.find((x) => x.code.toUpperCase() === c && !x.usedBy);
  if (!hit) return null;
  Object.assign(hit, { usedBy: userId, floor, usedAt: new Date().toISOString() });
  writeTenants(store);
  return hit;
}

/** A taken code back, when its floor couldn't be made. */
export function giveBackCode(code: string): void {
  const store = readTenants();
  const hit: any = store.codes.find((x) => x.code === code);
  if (!hit) return;
  delete hit.usedBy;
  delete hit.floor;
  delete hit.usedAt;
  writeTenants(store);
}

export const FLOOR_PRICES = { month: 10_000, year: 100_000 } as const;
