import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { BoundedMap } from "./boundedMap";

// Signing in to the phone app with Google or Discord (James 2026-12-22).
//
// Google refuses to sign anyone in from inside an app's own window, so the app
// sends the person to the phone's browser and gets them back afterwards. What
// comes back through the phone is a code, never the session: it lasts two
// minutes, works once, and only for the app that started the sign-in.
//
//   app      makes a secret, keeps it, and sends its hash with /auth/google?app=
//   browser  Google or Discord, then our callback, then /auth/app#code=...
//   app      POST /auth/app-session { code, verifier: the secret } -> the cookie
//
// The browser is left signed out: the session belongs to the app alone.
const LIFE_MS = 2 * 60_000;
type Waiting = { userId: string; isNew: boolean; challenge: string; until: number };
const waiting = new BoundedMap<string, Waiting>(2000);

const sha256 = (v: string) => createHash("sha256").update(v).digest("base64url");

/** The app's hash as it came in the address, or null: this isn't the app. */
export function appChallenge(v: unknown): string | null {
  return typeof v === "string" && /^[A-Za-z0-9_-]{43}$/.test(v) ? v : null;
}

/** A code for this account, for the app that holds the secret behind the hash. */
export function codeForApp(
  who: { userId: string; isNew: boolean },
  challenge: string,
  now = Date.now(),
): string {
  const code = randomBytes(32).toString("base64url");
  waiting.set(sha256(code), { ...who, challenge, until: now + LIFE_MS });
  return code;
}

/** Whose code it is. One try each: a wrong secret spends the code too. */
export function redeemAppCode(
  code: unknown,
  verifier: unknown,
  now = Date.now(),
): { userId: string; isNew: boolean } | null {
  if (typeof code !== "string" || typeof verifier !== "string") return null;
  if (code.length > 100 || verifier.length > 200) return null;
  const key = sha256(code);
  const w = waiting.get(key);
  if (!w) return null;
  waiting.delete(key);
  if (now > w.until) return null;
  const given = Buffer.from(sha256(verifier));
  const kept = Buffer.from(w.challenge);
  if (given.length !== kept.length || !timingSafeEqual(given, kept)) return null;
  return { userId: w.userId, isNew: w.isNew };
}

/** The page that hands the person back to the app. What it carries is after the
 *  #, so it reaches no server log and no other site. */
export function backToApp(webUrl: string, carry: Record<string, string>): string {
  return `${webUrl}/auth/app#${new URLSearchParams(carry).toString()}`;
}
