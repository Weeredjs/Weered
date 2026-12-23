import { broadcast, rooms } from "./roomState";

/**
 * A deleted account's messages in the rooms that are open. A room keeps its
 * newest chat in memory with each writer's name and picture on it, and the
 * deletion only reached the saved copy: the old name stayed on show until the
 * server restarted (James 2026-12-23). The pages looking at it are told too.
 */
export function renameInOpenRooms(userId: string, name: string): void {
  if (!userId) return;
  for (const room of rooms.values()) {
    let found = false;
    for (const m of room.msgs as any[]) {
      if (m.user?.id === userId) {
        m.user = { id: userId, name, role: m.user.role };
        found = true;
      }
      if (m.replyTo?.userId === userId) {
        m.replyTo = { ...m.replyTo, userName: name };
        found = true;
      }
    }
    if (found) broadcast(room, { type: "chat:author", roomId: room.roomId, userId, name });
  }
}
