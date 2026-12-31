import { prisma } from "./prisma";

/**
 * One person's vote on a post or a comment, and the score that follows from it
 * (hardening 2026-12-22). The old value was read, the row written and the
 * difference added as three separate steps, so changing a vote quickly added
 * the same difference several times and the score never came back to the truth.
 * Now the difference counts only when this request is the one that changed the
 * row, in the same transaction.
 */
type On = { postId: string } | { commentId: string };

const change = (userId: string, on: On, value: number) =>
  prisma.$transaction(async (tx) => {
    const had = await tx.forumVote.findFirst({ where: { userId, ...on } });
    const old = had?.value ?? 0;
    let changed = 0;
    if (value !== old) {
      if (!had)
        changed = (
          await tx.forumVote.createMany({
            data: [{ userId, ...on, value }],
            skipDuplicates: true,
          })
        ).count;
      else {
        const same = { id: had.id, value: old };
        changed = value
          ? (await tx.forumVote.updateMany({ where: same, data: { value } })).count
          : (await tx.forumVote.deleteMany({ where: same })).count;
      }
    }
    const data = { score: { increment: changed ? value - old : 0 } };
    const select = { score: true };
    const { score } =
      "postId" in on
        ? await tx.forumPost.update({ where: { id: on.postId }, data, select })
        : await tx.forumComment.update({ where: { id: on.commentId }, data, select });
    return { score, settled: value === old || changed === 1 };
  });

/** The score after the vote. Another of their own changes landing first is
 *  tried again, so the last one asked for is the one that stands. */
export async function castVote(userId: string, on: On, value: number): Promise<number> {
  for (let tries = 1; ; tries++) {
    const r = await change(userId, on, value);
    if (r.settled || tries >= 4) return r.score;
  }
}
