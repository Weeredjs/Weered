// Is Reply All opened on iPhones or on Android phones? (James 2026-12-26, to
// know which app to build first.) A page opened on one says which, once, and
// the API keeps two totals a day (api lib/phoneCount.ts). Nothing about the
// person goes with it, and nothing is kept in the browser.
import { onReplyAll } from "./officeFloors";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

/** "ios" (an iPad too), "android", or null for a computer. */
export function phoneKind(ua: string, touchPoints = 0): "ios" | "android" | null {
  if (/iPhone|iPad|iPod/.test(ua)) return "ios";
  // An iPad says it's a Mac, but no Mac has a touch screen.
  if (/Macintosh/.test(ua) && touchPoints > 1) return "ios";
  return /Android/.test(ua) ? "android" : null;
}

let told = false;

/** Tell the API, once per page load. Never on Weered, never from a robot. */
export function tellPhone(): void {
  if (told || !onReplyAll() || navigator.webdriver) return;
  const phone = phoneKind(navigator.userAgent, navigator.maxTouchPoints);
  if (!phone) return;
  told = true;
  fetch(`${API}/visit/phone`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone }),
  }).catch(() => {});
}
