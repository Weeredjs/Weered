// This browser's alerts (web push): signed up to the server, and taken off it
// when the person signs out here. The server tells us if it kept the sign-up;
// for five weeks it refused nearly every one and nothing here looked
// (hardening 2026-12-22).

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

/** Turns this browser's alerts off, on the server and here. */
async function dropPush(): Promise<void> {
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

/** Ends the session here. This browser's alerts go first: they went on showing
 *  the last person's messages to whoever sat down next. It never holds the
 *  sign-out up for more than a moment. */
export async function endSessionHere(): Promise<void> {
  await Promise.race([
    dropPush().catch(() => {}),
    new Promise<void>((done) => setTimeout(done, 1500)),
  ]);
  await fetch(`${API}/auth/logout`, { method: "POST", credentials: "include" }).catch(() => {});
}
