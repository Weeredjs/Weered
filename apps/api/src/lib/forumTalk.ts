import { Prisma } from "@prisma/client";

// A news story's thread is made when someone first likes it or comments on it
// (lib/newsFeed.ts). Until somebody has said something it isn't a conversation,
// so it stays out of the lists and the searches.
export const ONLY_LIKED: Prisma.ForumPostWhereInput = { news: { some: {} }, commentCount: 0 };

/** The same for a query written out, where the post is `p`. */
export const SAID_SOMETHING = Prisma.sql`NOT (p."commentCount" = 0
  AND EXISTS (SELECT 1 FROM "NewsThread" n WHERE n."postId" = p.id))`;
