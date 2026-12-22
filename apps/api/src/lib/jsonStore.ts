import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { log } from "./logger";

/** A JSON store written whole or not at all: to a temporary file, then moved
 *  over the old one, owner-only. A plain write cut short by a crash left half a
 *  file, and the store read as empty (hardening 2026-12-20: the office's rate
 *  cards, its hours, its waiting list and its board).
 *
 *  Never over a file that's there and can't be read. Most stores read one of
 *  those as empty, so the next save put back an empty store with one entry in
 *  it: one stray character in the floors or bookings file, and every floor or
 *  booking was gone (hardening 2026-12-22). The save fails until it's mended. */
export function writeJsonFile(file: string, data: unknown, space?: number): void {
  if (existsSync(file)) {
    const now = readFileSync(file, "utf8");
    try {
      if (now.trim()) JSON.parse(now);
    } catch {
      log.error("[store] can't be read, so not written over:", file);
      throw new Error("store_unreadable");
    }
  }
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, JSON.stringify(data, null, space), { mode: 0o600 });
    renameSync(tmp, file);
  } catch (e) {
    rmSync(tmp, { force: true }); // a full disk leaves half of one behind
    throw e;
  }
}
