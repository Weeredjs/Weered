import fs from "node:fs";

/** The disk Postgres shares is never filled by members' files: no new file
 *  below this much free space (ARSENAL_MIN_FREE_GB, default 10). */
export const MIN_FREE_BYTES = () => Number(process.env.ARSENAL_MIN_FREE_GB ?? 10) * 1024 ** 3;

export function diskLow(dir: string): boolean {
  try {
    const st = fs.statfsSync(dir);
    return st.bavail * st.bsize < MIN_FREE_BYTES();
  } catch {
    return false;
  }
}

const used = new Map<string, { day: string; n: number }>();

/** One more stored picture for this account today, or false past `perDay`:
 *  each lobby picture and floating symbol upload is a new file kept for good,
 *  with no count of its own (hardening 2026-12-20). */
export function takeUpload(userId: string, kind: string, perDay: number): boolean {
  const day = new Date().toISOString().slice(0, 10);
  const key = `${kind}:${userId}`;
  const cur = used.get(key);
  const n = cur && cur.day === day ? cur.n : 0;
  if (n >= perDay) return false;
  if (!cur && used.size > 50_000) for (const [k, v] of used) if (v.day !== day) used.delete(k);
  used.set(key, { day, n: n + 1 });
  return true;
}
