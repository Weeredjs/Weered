import type { Prisma } from "@prisma/client";

/**
 * Leaving a group chat (hardening 2026-12-22). Only its owner renames it, adds
 * people or removes them, and the owner may leave like anyone: the rest were
 * then left with a group nobody could manage, the owner's way back included.
 * Whoever has been in it longest takes over. The one who left comes back, if
 * they're added again, as a member.
 *
 * Returns the new owner's id, when it changed hands.
 */
export async function leaveGroup(
  tx: Prisma.TransactionClient,
  threadId: string,
  userId: string,
): Promise<string | null> {
  await tx.groupMember.update({
    where: { threadId_userId: { threadId, userId } },
    data: { leftAt: new Date(), role: "MEMBER" },
  });
  const left = { threadId, leftAt: null };
  if (await tx.groupMember.findFirst({ where: { ...left, role: "OWNER" } })) return null;
  const heir = await tx.groupMember.findFirst({
    where: left,
    orderBy: [{ joinedAt: "asc" }, { userId: "asc" }],
  });
  if (!heir) return null;
  await tx.groupMember.update({
    where: { threadId_userId: { threadId, userId: heir.userId } },
    data: { role: "OWNER" },
  });
  return heir.userId;
}
