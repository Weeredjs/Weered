import { renameSync, writeFileSync } from "node:fs";

/** A JSON store written whole or not at all: to a temporary file, then moved
 *  over the old one, owner-only. A plain write cut short by a crash left half a
 *  file, and the store read as empty (hardening 2026-12-20: the office's rate
 *  cards, its hours, its waiting list and its board). */
export function writeJsonFile(file: string, data: unknown): void {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 });
  renameSync(tmp, file);
}
