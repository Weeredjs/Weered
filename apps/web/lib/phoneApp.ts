// Weered's phone app (apps/mobile) shows this same site in its own window and
// does what a page can't: the phone's alerts, a call that goes on with the
// screen off, and handing people to the phone's browser to sign in with Google
// or Discord. Its window has `weeredApp` on it before any of our scripts run.
// In a browser there is none, and everything here says so.

type Asked = {
  /** Whether the phone lets the app show alerts. */
  "alerts:state": { permission: "granted" | "denied" | "ask" };
  /** Asks the person, then the phone, for the address its alerts go to. */
  "alerts:on": { permission: "granted" | "denied" | "ask"; token: string | null };
  "alerts:off": { ok: true };
  /** The phone's own settings page for the app. */
  settings: { ok: true };
  /** Opens a page in the phone's browser, over the app. */
  browser: { ok: boolean };
  /** The back button closed a window here, or found none: then the app goes back. */
  back: null;
  /** A call is on, or over: the phone keeps it going with the screen off. */
  call: { ok: boolean };
};

declare global {
  interface Window {
    weeredApp?: { version: string; ask: (type: string, data?: object) => Promise<any> };
  }
}

/** The app, or a phone's or tablet's browser: where a page put away is a page
 *  nobody sees, unlike a tab behind another on a computer. */
export function onPhone(): boolean {
  return inApp() || /Android|iPhone|iPad|iPod/.test(navigator.userAgent);
}

export function inApp(): boolean {
  return typeof window !== "undefined" && typeof window.weeredApp?.ask === "function";
}

/** Asks the app for something. Null in a browser, or when it doesn't answer. */
export async function askApp<K extends keyof Asked>(
  type: K,
  data: object = {},
  waitMs = 5_000,
): Promise<Asked[K] | null> {
  if (!inApp()) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      window.weeredApp!.ask(type, data),
      new Promise<null>((done) => {
        timer = setTimeout(() => done(null), waitMs);
      }),
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ---- Signing in with Google or Discord (api lib/appSignIn.ts) ----
// Google won't sign anyone in inside an app's window, so it happens in the
// phone's browser and comes back as a one-time code. The code only works with
// the secret kept here, so nobody else who sees it can use it.
const SECRET = "weered:app:signin";
const SECRET_LIFE_MS = 15 * 60_000;

const b64url = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCodePoint(...new Uint8Array(b)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

/** Off to the phone's browser. False when it couldn't be opened. */
export async function signInOutside(api: string, service: "google" | "discord"): Promise<boolean> {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const hash = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  localStorage.setItem(SECRET, JSON.stringify({ verifier, at: Date.now() }));
  return !!(await askApp("browser", { url: `${api}/auth/${service}?app=${hash}` }))?.ok;
}

/** The secret from the last time, once. */
export function takeSignInSecret(now = Date.now()): string {
  try {
    const kept = JSON.parse(localStorage.getItem(SECRET) || "null");
    localStorage.removeItem(SECRET);
    return kept && now - Number(kept.at) < SECRET_LIFE_MS ? String(kept.verifier || "") : "";
  } catch {
    return "";
  }
}

/** What came back from the browser: a code, or why not. Null for neither. */
export function readReturn(
  hash: string,
): { code: string } | { error: string; appeal: string } | null {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const code = p.get("code") || "";
  if (/^[A-Za-z0-9_-]{20,100}$/.test(code)) return { code };
  const error = p.get("error") || "";
  if (/^[a-z_]{1,40}$/.test(error)) {
    const appeal = p.get("appeal") || "";
    return { error, appeal: /^[A-Za-z0-9._-]{1,600}$/.test(appeal) ? appeal : "" };
  }
  return null;
}

/** The address that opens the app and no other: Android sends it to the app
 *  with this package name, or nowhere. */
export function openAppLink(back: { code: string } | { error: string; appeal: string }): string {
  const q = new URLSearchParams(
    "code" in back
      ? { code: back.code }
      : { error: back.error, ...(back.appeal ? { appeal: back.appeal } : {}) },
  );
  return `intent://signed-in?${q}#Intent;scheme=weered;package=ca.weered.app;end`;
}
