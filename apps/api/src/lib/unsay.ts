import { prisma } from "./prisma";
import { swallow } from "./logger";

/**
 * A message its sender or a moderator deleted, everywhere it was copied to.
 * The row was blanked and nothing else: the picture stayed on the server, a
 * reply went on quoting the first line of it, and the bell item it had caused
 * kept the first 120 characters (hardening 2026-12-22).
 */
type Kind = "roomMessage" | "crewMessage" | "directMessage" | "groupMessage";

/** `by`: who wrote it (their alerts carried its text). */
export async function unsay(kind: Kind, msgId: string, by: string): Promise<void> {
  if (!msgId) return;
  await (prisma as any)[kind]
    .updateMany({ where: { replyToId: msgId }, data: { replyToBody: "" } })
    .catch(swallow);
  await prisma.notification
    .deleteMany({ where: { actorId: by, meta: { path: ["msgId"], equals: msgId } } })
    .catch(swallow);
}

/** The same for a room's live copy: its picture, and the replies quoting it. */
export async function unsayInRoom(room: any, target: any): Promise<void> {
  const picture = String(target.attachment?.id || "");
  delete target.attachment;
  for (const m of room.msgs) if (m.replyTo?.id === target.id) m.replyTo.body = "";
  if (picture)
    await prisma.chatAttachment
      .updateMany({ where: { id: picture }, data: { status: "REMOVED" } })
      .catch(swallow);
  await unsay("roomMessage", target.id, target.user.id);
}
