/**
 * Password guessing against one account. Sign-in was limited per address only,
 * so many addresses could keep guessing at one name (red team 2026-11-01,
 * finding 25). Within 15 minutes, ten wrong passwords for a name from one
 * address pause that address's tries at it, and thirty from everywhere pause
 * the name. A right password, or a new one from the reset email, clears it.
 *
 * It was ten from everywhere, and a username is public: one stranger could
 * keep a member out for as long as they liked (2027-01-01).
 */
import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";

const WINDOW_MS = 15 * 60_000;
/** From one address. */
export const LOGIN_FAILS_MAX = 10;
/** From everywhere together. */
export const LOGIN_FAILS_ALL = 30;

type Misses = { start: number; all: number; from: Map<string, number> };
const fails = new Map<string, Misses>();

function missesOf(name: string, now: number): Misses | null {
  const f = fails.get(name);
  if (!f) return null;
  if (now - f.start <= WINDOW_MS) return f;
  fails.delete(name);
  return null;
}

/** `from` is the address trying: left out, a name has one count (a lobby's
 *  join password, where the name already says who is trying). */
export function loginPaused(name: string, from = "", now = Date.now()): boolean {
  const f = missesOf(name, now);
  return !!f && (f.all >= LOGIN_FAILS_ALL || (f.from.get(from) || 0) >= LOGIN_FAILS_MAX);
}

export function loginFailed(name: string, from = "", now = Date.now()) {
  let f = missesOf(name, now);
  if (!f) {
    if (fails.size >= 50_000) fails.clear();
    f = { start: now, all: 0, from: new Map() };
    fails.set(name, f);
  }
  f.all++;
  f.from.set(from, (f.from.get(from) || 0) + 1);
}

export function loginSucceeded(name: string) {
  fails.delete(name);
}

/** A sign-in for a name with no password account takes as long as a wrong
 *  password, so the answer's timing doesn't say which names have one (red
 *  team finding 24). Nothing typed can match this hash. */
const NO_ACCOUNT_HASH = bcrypt.hashSync(randomBytes(24).toString("hex"), 10);
export async function noAccountDelay(password: string): Promise<void> {
  await bcrypt.compare(password, NO_ACCOUNT_HASH);
}
