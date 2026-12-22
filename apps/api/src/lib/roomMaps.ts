import { existsSync, mkdirSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { swallow } from "./logger";
import { prisma } from "./prisma";

/** Where a room's uploaded maps are kept. They used to be written into the
 *  website's own public folder, which it lists once as it starts: a new map
 *  was a 404 until the next restart (hardening 2026-12-22). */
export const MAPS_DIR = () => join(process.cwd(), "uploads", "maps");

export function mapsDir(): string {
  const dir = MAPS_DIR();
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

/** The file behind a map, if it's one of ours. */
export function dropMapFile(id: string): void {
  if (!/^[a-z0-9]{10,40}$/i.test(id)) return;
  try {
    const f = join(MAPS_DIR(), `${id}.webp`);
    if (existsSync(f)) unlinkSync(f);
  } catch (e) {
    swallow(e);
  }
}

/** A room deleted for good takes its maps with it: nothing links the two in
 *  the database, so their rows and files stayed for ever. */
export async function forgetRoomMaps(roomId: string): Promise<void> {
  const maps = await prisma.tacticalMap
    .findMany({ where: { roomId }, select: { id: true } })
    .catch(() => [] as { id: string }[]);
  if (!maps.length) return;
  await prisma.tacticalMap.deleteMany({ where: { roomId } }).catch(swallow);
  for (const m of maps) dropMapFile(m.id);
}
