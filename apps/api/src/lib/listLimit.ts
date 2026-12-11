/** A list's ?limit=, as a whole number from 1 to max; anything else (missing,
 *  zero, negative, not a number) is the default. Prisma reads a negative
 *  take as "the last N rows", so a cap from above alone let `limit=-100000`
 *  return a whole table (hardening 2026-12-11). test/unit/listLimit.test.ts
 *  fails the build on a route that clamps a limit without this. */
export function listLimit(raw: unknown, def: number, max: number): number {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n) || n < 1) return def;
  return Math.min(n, max);
}
