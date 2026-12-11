// Handing a founding floor to its firm (James 2026-12-06: "Claim the link but
// have a switch as well? Like if Blue Cross joins with 50,000 employees ... the
// claim link has to go to the proper person whom is impossible to know until
// we are contacted"; and founding floors are "Free for a year").
//
// - A claim link is one-time, made by staff for a named person, and lasts 21
//   days unless revoked. Whoever opens it signed in becomes the floor's owner;
//   the owner before (James) stays on as an admin.
// - Each floor has a switch: while it's off no link works, so a floor whose
//   proper owner isn't known yet can't be taken by whoever holds a link.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";

export const CLAIMS_FILE = () => process.env.FLOOR_CLAIMS_FILE || "/opt/weered/floor-claims.json";
export const CLAIM_DAYS = 21;
export const FREE_DAYS = 365;

export type ClaimLink = {
  token: string;
  floor: string;
  /** Who it's for, in the staff member's words ("Matt Aubrey"). */
  note: string;
  by: string;
  at: string;
  expiresAt: string;
  usedBy?: string;
  usedAt?: string;
  revokedAt?: string;
};
export type ClaimFile = { floors: Record<string, { open: boolean }>; links: ClaimLink[] };

export function readClaims(): ClaimFile {
  try {
    const f = CLAIMS_FILE();
    if (existsSync(f)) {
      const j = JSON.parse(readFileSync(f, "utf8"));
      return {
        floors: j?.floors && typeof j.floors === "object" ? j.floors : {},
        links: Array.isArray(j?.links) ? j.links : [],
      };
    }
  } catch {
    /* empty */
  }
  return { floors: {}, links: [] };
}
export function writeClaims(c: ClaimFile) {
  const f = CLAIMS_FILE();
  const tmp = `${f}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(c, null, 2), { mode: 0o600 });
  renameSync(tmp, f);
}

/** The switch: on unless staff turned it off. */
export const claimable = (c: ClaimFile, floor: string) => c.floors[floor]?.open !== false;

export type ClaimState = "ready" | "used" | "expired" | "revoked" | "closed";
export function stateOf(c: ClaimFile, l: ClaimLink, now = Date.now()): ClaimState {
  if (l.usedBy) return "used";
  if (l.revokedAt) return "revoked";
  if (Date.parse(l.expiresAt) <= now) return "expired";
  if (!claimable(c, l.floor)) return "closed";
  return "ready";
}

export function mintClaim(
  c: ClaimFile,
  floor: string,
  note: string,
  by: string,
  now = Date.now(),
): ClaimLink {
  const l: ClaimLink = {
    token: randomBytes(18).toString("base64url"),
    floor,
    note: String(note || "")
      .replace(/[<>]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80),
    by,
    at: new Date(now).toISOString(),
    expiresAt: new Date(now + CLAIM_DAYS * 86400_000).toISOString(),
  };
  c.links.push(l);
  return l;
}

export const findClaim = (c: ClaimFile, token: string) =>
  /^[A-Za-z0-9_-]{20,40}$/.test(token) ? c.links.find((l) => l.token === token) : undefined;

/** Spend a link: it's used, and every other open link to that floor goes. */
export function spendClaim(c: ClaimFile, l: ClaimLink, userId: string, now = Date.now()) {
  l.usedBy = userId;
  l.usedAt = new Date(now).toISOString();
  for (const o of c.links)
    if (o !== l && o.floor === l.floor && !o.usedBy && !o.revokedAt) o.revokedAt = l.usedAt;
}
