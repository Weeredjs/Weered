// What the sign-in pages say when they're turned down. The API answers with a
// code or a few words of its own ("captcha_required", "Invalid or expired
// token") and the pages printed those as they came (2027-01-01).

type Answer =
  | { error?: unknown; message?: unknown; reason?: unknown; retryAfterSec?: unknown }
  | null
  | undefined;

export const OFFLINE = "We couldn't reach the site. Check your connection and try again.";
const OURS = "Something went wrong on our side. Try again in a moment.";
const GONE = "This link has expired or was already used. Ask for a new one.";

const WORDS: Record<string, string> = {
  registration_closed: "New accounts are closed right now. Try again soon.",
  captcha_required: "The check that you're a person ran out. Press Create account again.",
  "Missing username/password": "Type your username and your password.",
  "Password too short": "Use at least 6 characters for the password.",
  "Invalid email": "That doesn't look like an email address.",
  "Email already in use":
    "That email already has an account. Sign in with it, or press “Forgot it?” there.",
  "Username already exists": "That username is taken. Try another.",
  "Invalid credentials": "That username and password don't match.",
  "Missing token": "This link has no code in it. Ask for a new one.",
  "Token expired": GONE,
  "Invalid or expired token": GONE,
  "Username too short": "Use at least 2 characters.",
  "Username taken": "That username was just taken. Try another.",
  Unauthorized: "Your session ran out. Sign in again.",
};

/** Reply All asks people for their name and remembers their address. */
const ON_RA: Record<string, string> = {
  captcha_required:
    "We couldn't check this sign-up. Use your work email, or Continue with LinkedIn or Google.",
  "Missing username/password": "Type your email and your password.",
  "Username already exists": "Someone here already goes by that. Add a last name or an initial.",
  "Invalid credentials":
    "That name and password don't match. Your email address works here too, and “Forgot it?” sends a new password.",
};

/** How long a page that had too many tries has to wait, in words. */
function wait(seconds: unknown): string {
  const s = Number(seconds);
  if (!(s > 0)) return "in a while";
  if (s <= 90) return "in a minute";
  return s < 3300 ? `in about ${Math.ceil(s / 60)} minutes` : "in an hour";
}

/** A refusal from the sign-in routes, in words. */
export function whyNot(status: number, j: Answer, ra = false): string {
  const code = typeof j?.error === "string" ? j.error : "";
  if (code === "captcha_required" && j?.reason === "too_many")
    return "That's as many new accounts as one place can make in an hour. Try again later.";
  const known = (ra && ON_RA[code]) || WORDS[code];
  if (known) return known;
  if (code === "rate_limited")
    return `Too many tries from here. Try again ${wait(j?.retryAfterSec)}.`;
  // Its own sentence next, then an error that reads as one. Never a bare code.
  const said = typeof j?.message === "string" ? j.message : "";
  if (said && status < 500) return said;
  if (code.includes(" ") && status < 500) return code;
  return status === 429 ? "Too many tries from here. Try again in a while." : OURS;
}
