// At most one of a kind of socket frame per key per interval: frames that
// fan out to a whole room, or that write to the database or call LiveKit,
// would otherwise run at the generic per-socket rate across every socket an
// address may open (hardening 2026-12-11).

const last = new Map<string, number>();
const MAX_KEYS = 20_000;

/** True when the frame may run now; false inside its interval. */
export function allowEvery(key: string, ms: number, now = Date.now()): boolean {
  const at = last.get(key);
  if (at !== undefined && now - at < ms) return false;
  if (last.size >= MAX_KEYS) {
    for (const [k, t] of last) if (now - t >= 60_000) last.delete(k);
    if (last.size >= MAX_KEYS) last.clear();
  }
  last.set(key, now);
  return true;
}
