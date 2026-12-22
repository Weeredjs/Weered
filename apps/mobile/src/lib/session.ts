import { API_BASE } from "./config";
import { getAuthToken } from "./storage";

// A saved sign-in the server no longer takes: it ran out, the password was
// reset, the account was closed. The app kept it, so lobbies still loaded and
// everything of the person's own quietly failed. Now the first refusal asks
// once whether the sign-in still stands, and if it doesn't, the app signs out
// and says so (app/_layout.tsx).

let ended: (why?: string) => void = () => {};
let asking: Promise<void> | null = null;

/** What to do when the sign-in has ended. */
export function whenSessionEnds(fn: (why?: string) => void) {
  ended = fn;
}

/** Something refused `token`. One screen's refusal proves nothing, so the
 *  server is asked about the sign-in itself. */
export function checkSession(token: string | null, why?: string): void {
  if (!token || token !== getAuthToken() || asking) return;
  asking = fetch(`${API_BASE}/auth/ws-ticket`, {
    credentials: "omit",
    headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
  })
    .then((r) => {
      if (r.status === 401 && token === getAuthToken()) ended(why);
    })
    .catch(() => {})
    .finally(() => {
      asking = null;
    });
}
