import { prisma } from "./prisma";

/** The number on a post is the comments people can read there: one goes up, or
 *  comes back; one is deleted, or taken down. */
export const countComment = (postId: string, by: 1 | -1) =>
  prisma.forumPost.update({
    where: { id: postId },
    data: { commentCount: { increment: by } },
    select: { id: true },
  });
