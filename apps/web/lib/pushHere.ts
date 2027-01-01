// This browser's alerts (web push): signed up to the server, and taken off it
// when the person signs out here. The server tells us if it kept the sign-up;
// for five weeks it refused nearly every one and nothing here looked
// (hardening 2026-12-22). In the phone app it's the phone's own alerts instead:
// the same four things, asked of the app (lib/phoneApp.ts).
import { askApp, inApp } from "./phoneApp";
import { weeredToast } from "./toast";

const API = process.env.NEXT_PUBLIC_API_BASE || "http://127.0.0.1:4000";

function b64(buffer: ArrayBuffer | null): string {
  if (!buffer) return "";
  let binary = "";
  for (const b of new Uint8Array(buffer)) binary += String.fromCodePoint(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Hands the browser's subscription to the server. False if it wasn't kept. */
export async function savePush(sub: PushSubscription): Promise<boolean> {
  const r = await fetch(`${API}/push/subscribe`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      endpoint: sub.endpoint,
      keys: { p256dh: b64(sub.getKey("p256dh")), auth: b64(sub.getKey("auth")) },
    }),
  });
  if (!r.ok) console.warn("[push] the server didn't keep this sign-up:", r.status);
  return r.ok;
}

/** Turned off in Settings on this browser: nothing turns them on again by itself. */
const OFF_KEY = "weered:push:off";
/** The phone app: the address its alerts go to, once the server has it. */
const APP_KEY = "weered:push:app";

const appAlerts = (method: "POST" | "DELETE", token: string) =>
  fetch(`${API}/push/expo-register`, {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, platform: "android" }),
  });

/** Did the person turn them off here themselves? */
export function turnedOffHere(): boolean {
  try {
    return !!localStorage.getItem(OFF_KEY);
  } catch {
    return false;
  }
}

/** Have they said yes to alerts here, whether or not it took? */
export async function alertsAllowed(): Promise<boolean> {
  if (inApp()) return (await askApp("alerts:state"))?.permission === "granted";
  return typeof Notification !== "undefined" && Notification.permission === "granted";
}

/** Whether this browser gets alerts now, or can't have them. */
export async function pushState(): Promise<"on" | "off" | "blocked" | "unsupported"> {
  if (inApp()) {
    const p = (await askApp("alerts:state"))?.permission;
    if (!p) return "unsupported";
    if (p === "denied") return "blocked";
    return p === "granted" && localStorage.getItem(APP_KEY) ? "on" : "off";
  }
  if (
    typeof navigator === "undefined" ||
    !("serviceWorker" in navigator) ||
    typeof Notification === "undefined" ||
    typeof PushManager === "undefined"
  )
    return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission !== "granted") return "off";
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager?.getSubscription()) ? "on" : "off";
}

/** Signs this browser up. Call it from a click: the browser asks the person.
 *  `quietly` is the check on every visit, which leaves a browser alone where
 *  they were turned off. */
export async function turnOnPush(quietly = false): Promise<boolean> {
  if (quietly && turnedOffHere()) return false;
  if (inApp()) {
    // Quietly: only where they're on already. Otherwise the phone asks, and the
    // person can take their time over it.
    if (quietly && !(localStorage.getItem(APP_KEY) && (await alertsAllowed()))) return false;
    const got = await askApp("alerts:on", {}, 120_000);
    if (!got?.token || !(await appAlerts("POST", got.token)).ok) return false;
    localStorage.setItem(APP_KEY, got.token);
    localStorage.removeItem(OFF_KEY);
    return true;
  }
  if (!quietly) {
    if ((await Notification.requestPermission()) !== "granted") return false;
    localStorage.removeItem(OFF_KEY);
  }
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const j = await fetch(`${API}/push/vapid-key`).then((r) => r.json());
    if (!j?.ok || !j?.key) return false;
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: j.key });
  }
  return savePush(sub);
}

/** Off, until they turn them on again here. */
export async function turnOffPush(): Promise<void> {
  try {
    localStorage.setItem(OFF_KEY, "1");
  } catch {}
  await dropPush();
}

/** Turns this browser's alerts off, on the server and here. */
export async function dropPush(): Promise<void> {
  if (inApp()) {
    const token = localStorage.getItem(APP_KEY);
    if (!token) return;
    await appAlerts("DELETE", token).catch(() => {});
    localStorage.removeItem(APP_KEY);
    await askApp("alerts:off");
    return;
  }
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager?.getSubscription();
  if (!sub) return;
  await fetch(`${API}/push/subscribe`, {
    method: "DELETE",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint: sub.endpoint }),
  }).catch(() => {});
  await sub.unsubscribe().catch(() => {});
}

/** What this browser remembers of whoever is signed in. Their favourites went
 *  to the next account to sign in here, and stayed on it; their recent floors
 *  and rooms were shown to them (hardening 2026-12-22). The account has its own
 *  copy of the favourites. */
export function forgetHere(): void {
  try {
    for (const k of [
      "weered_user",
      "weered:role",
      "weered:favs:v1",
      "office:recent:v1",
      "office:recent:v1:seeded",
    ])
      localStorage.removeItem(k);
  } catch {}
}

const signOut = () =>
  fetch(`${API}/auth/logout`, { method: "POST", credentials: "include" }).then(
    (r) => r.ok,
    () => false,
  );

/** Ends the session here. This browser's alerts go first: they went on showing
 *  the last person's messages to whoever sat down next. It never holds the
 *  sign-out up for more than a moment. False, and said, when the server never
 *  took it: only it can remove the session, and someone leaving a shared
 *  computer was shown the front page while still signed in (2027-01-01). */
export async function endSessionHere(): Promise<boolean> {
  await Promise.race([
    dropPush().catch(() => {}),
    new Promise<void>((done) => setTimeout(done, 1500)),
  ]);
  if (!(await signOut())) {
    await new Promise((done) => setTimeout(done, 1000));
    if (!(await signOut())) {
      weeredToast.error("You're still signed in here. Check your connection and try again.", {
        duration: 9000,
      });
      return false;
    }
  }
  forgetHere();
  return true;
}
