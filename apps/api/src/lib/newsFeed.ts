// The front pages' feeds (routes/newsFeed.ts), each story with what people have
// said about it: on Reply All the world's top news (lib/worldNews.ts) and the
// benefits trade press (lib/officeWire.ts), on Weered's Home the gaming news
// (lib/gamingNews.ts).
//
// A story's thread is a post in the Commons' forum, or Weered's own for the
// gaming news, made when the first person comments on it or likes it. A story
// can be named by any of its links (NewsThread has a row for each), so it keeps
// its thread when its wording, or the order of the papers it cites, changes
// through the day.
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { gamingNews } from "./gamingNews";
import { officeWire } from "./officeWire";
import { worldNews, type FeedStory } from "./worldNews";

export type FeedName = "top" | "benefits" | "gaming";
/** The forum a feed's threads are in: Reply All's Commons, or Weered's own. */
export const FEED_ROOM: Record<FeedName, string | null> = {
  top: "commons",
  benefits: "commons",
  gaming: null,
};
/** Who a story's post is by: the paper wrote it, no member did. */
const WIRE = { authorId: "wire", authorName: "The wire" };

const DESKS: Record<string, string> = {
  benefits: "Benefits",
  insurance: "Insurance",
  employers: "Employers",
  advisors: "Advisors",
  regulators: "Regulators",
};
/** A story people are still talking about stays up this long after its paper
 *  has moved on. */
const TALK_MS = 3 * 24 * 3600_000;
const TALK_MAX = 6;
/** Where such a story goes in the page. */
const TALK_AT = 3;

export type FeedThread = {
  postId: string;
  comments: number;
  likes: number;
  /** The viewer likes it. */
  mine: boolean;
  locked: boolean;
  last: { name: string; avatar: string; avatarColor: string; text: string; at: string } | null;
};
export type FeedCard = FeedStory & { thread: FeedThread | null };

async function read(of: FeedName): Promise<{ at: number; stories: FeedStory[] }> {
  if (of === "top") return worldNews();
  if (of === "gaming") {
    const { at, stories } = await gamingNews();
    return { at, stories: await withLobbies(stories) };
  }
  const w = await officeWire("benefits");
  return {
    at: w.at,
    stories: w.items.map((i) => ({
      links: [i.url],
      title: i.title,
      deck: i.snippet,
      section: DESKS[i.desk] || "Benefits",
      date: i.date,
      sources: [{ name: i.source, url: i.url }],
      image: i.image,
    })),
  };
}

/** The gaming stories with their communities named: one that is gone, or that
 *  only its link finds, isn't pointed to. */
async function withLobbies(stories: FeedStory[]): Promise<FeedStory[]> {
  const ids = [...new Set(stories.flatMap((s) => (s.lobby ? [s.lobby.id] : [])))];
  const rows = await prisma.lobby.findMany({
    where: { id: { in: ids }, deletedAt: null, unlisted: false },
    select: { id: true, name: true, accentColor: true },
  });
  const byId = new Map(rows.map((l) => [l.id, l]));
  return stories.map((s) => {
    const l = s.lobby && byId.get(s.lobby.id);
    return { ...s, lobby: l ? { id: l.id, name: l.name, accent: l.accentColor } : undefined };
  });
}

const THREAD = {
  url: true,
  story: true,
  post: {
    select: {
      id: true,
      commentCount: true,
      score: true,
      locked: true,
      removedAt: true,
    },
  },
} satisfies Prisma.NewsThreadSelect;
type ThreadRow = Prisma.NewsThreadGetPayload<{ select: typeof THREAD }>;

type LastWord = {
  postId: string;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: Date;
};

/** The latest word in each thread, and which of them the viewer likes. The
 *  database finds the one: Prisma's `distinct` reads every comment there is. */
async function talk(postIds: string[], viewer: string) {
  const [comments, votes] = await Promise.all([
    prisma.$queryRaw<LastWord[]>`
      SELECT said.*
      FROM unnest(${postIds}::text[]) AS p(id)
      CROSS JOIN LATERAL (
        SELECT "postId", "authorId", "authorName", left(body, 400) AS body, "createdAt"
        FROM "ForumComment"
        WHERE "postId" = p.id AND "removedAt" IS NULL
        ORDER BY "createdAt" DESC LIMIT 1
      ) said`,
    viewer
      ? prisma.forumVote.findMany({
          where: { userId: viewer, postId: { in: postIds }, value: 1 },
          select: { postId: true },
        })
      : [],
  ]);
  const people = await prisma.user.findMany({
    where: { id: { in: [...new Set(comments.map((c) => c.authorId))] } },
    select: { id: true, name: true, avatar: true, avatarColor: true },
  });
  const who = new Map(people.map((p) => [p.id, p]));
  return {
    mine: new Set(votes.map((v) => v.postId)),
    last: new Map(
      comments.map((c) => {
        const p = who.get(c.authorId);
        return [
          c.postId,
          {
            name: p?.name || c.authorName,
            avatar: p?.avatar || "",
            avatarColor: p?.avatarColor || "",
            text: c.body
              .replace(/!?\[([^\][]{0,120})\]\([^()]{0,300}\)/g, "$1")
              .replace(/[*_`>#]+/g, "")
              .replace(/\s+/g, " ")
              .trim()
              .slice(0, 160),
            at: c.createdAt.toISOString(),
          },
        ];
      }),
    ),
  };
}

/** Stories the papers have moved on from and people haven't. */
async function stillTalked(of: FeedName, shown: Set<string>): Promise<ThreadRow[]> {
  const rows = await prisma.newsThread.findMany({
    where: {
      feed: of,
      post: {
        removedAt: null,
        comments: { some: { removedAt: null, createdAt: { gte: new Date(Date.now() - TALK_MS) } } },
      },
    },
    orderBy: { createdAt: "desc" },
    distinct: ["postId"],
    take: 40,
    select: THREAD,
  });
  return rows.filter((r) => !shown.has(r.post.id)).slice(0, TALK_MAX);
}

export async function newsFeed(
  of: FeedName,
  viewer: string,
): Promise<{ stories: FeedCard[]; updatedAt: string }> {
  const { at, stories } = await read(of);
  const rows = await prisma.newsThread.findMany({
    where: { url: { in: stories.flatMap((s) => s.links) } },
    select: THREAD,
  });
  const byUrl = new Map(rows.map((r) => [r.url, r.post]));
  const postOf = (s: FeedStory) => s.links.map((l) => byUrl.get(l)).find(Boolean);
  const kept = await stillTalked(of, new Set(rows.map((r) => r.post.id)));
  const { mine, last } = await talk([...new Set([...rows, ...kept].map((r) => r.post.id))], viewer);
  const card = (story: FeedStory, post: ThreadRow["post"] | undefined): FeedCard => ({
    ...story,
    thread: post
      ? {
          postId: post.id,
          comments: Math.max(0, post.commentCount),
          likes: Math.max(0, post.score),
          mine: mine.has(post.id),
          locked: post.locked,
          last: last.get(post.id) || null,
        }
      : null,
  });
  // A story a moderator removed is off the page.
  const cards = stories
    .map((s) => ({ s, post: postOf(s) }))
    .filter((x) => !x.post?.removedAt)
    .map((x) => card(x.s, x.post));
  cards.splice(TALK_AT, 0, ...kept.map((r) => card(r.story as unknown as FeedStory, r.post)));
  return { stories: cards, updatedAt: new Date(at).toISOString() };
}

const linkTo = (s: { name: string; url: string }): string =>
  `[${s.name.replace(/[[\]]/g, "")}](${s.url.replaceAll("(", "%28").replaceAll(")", "%29")})`;

/** A story's thread, made now if it has none. Null when no story on these feeds
 *  has this link. */
export async function threadFor(link: string, feeds: FeedName[]): Promise<string | null> {
  const has = async (links: string[]) =>
    (await prisma.newsThread.findFirst({ where: { url: { in: links } }, select: { postId: true } }))
      ?.postId || null;
  const known = await has([link]);
  if (known) return known;
  for (const feed of feeds) {
    const story = (await read(feed)).stories.find((s) => s.links.includes(link));
    if (!story) continue;
    const told = await has(story.links);
    if (told) return told;
    try {
      return await prisma.$transaction(async (tx) => {
        const post = await tx.forumPost.create({
          data: {
            ...WIRE,
            lobbyId: FEED_ROOM[feed],
            title: story.title.slice(0, 200),
            body: [
              story.deck,
              `${story.video ? "Watch it" : "Read it"}: ${story.sources.map(linkTo).join(" · ")}`,
            ]
              .filter(Boolean)
              .join("\n\n"),
          },
          select: { id: true },
        });
        await tx.newsThread.createMany({
          data: [...new Set(story.links)].map((url) => ({
            url,
            feed,
            postId: post.id,
            story: story as unknown as Prisma.InputJsonValue,
          })),
        });
        return post.id;
      });
    } catch (e: any) {
      // Two people were first at the same moment: the other one's thread it is.
      if (e?.code !== "P2002") throw e;
      return has(story.links);
    }
  }
  return null;
}
