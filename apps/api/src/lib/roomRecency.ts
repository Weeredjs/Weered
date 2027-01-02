import { prisma } from "./prisma";
import { swallow } from "./logger";

// Last chat-message timestamp per room, for a whole lobby's room list ("active
// 2h ago" on the live room directory). One step into the index a room: asking
// for the latest of each group read every message ever said there. Failure
// degrades to an empty map; recency is decoration, never a blocker.
export async function lastMessageMap(roomIds: string[]): Promise<Map<string, Date>> {
  const m = new Map<string, Date>();
  if (roomIds.length === 0) return m;
  try {
    const rows = await prisma.$queryRaw<{ roomId: string; ts: Date }[]>`
      SELECT r.id AS "roomId", said.ts
      FROM unnest(${roomIds}::text[]) AS r(id)
      CROSS JOIN LATERAL (
        SELECT ts FROM "RoomMessage" WHERE "roomId" = r.id ORDER BY ts DESC LIMIT 1
      ) said`;
    for (const r of rows) m.set(r.roomId, r.ts);
  } catch (e) {
    swallow(e);
  }
  return m;
}
