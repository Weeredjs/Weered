// Reply All's front page: the world's top news or the benefits trade press,
// each story with what members have said about it (api lib/newsFeed.ts).
// Weered's Home has the gaming news the same way.
import { forumFetch } from "@/components/forum/ForumHelpers";
import { agoText } from "./officeWire";

export type FeedName = "top" | "benefits" | "gaming";
/** The ones Reply All's page switches between. */
export const FEEDS: { id: FeedName; label: string }[] = [
  { id: "top", label: "Top news" },
  { id: "benefits", label: "Benefits" },
];

type Source = { name: string; url: string };
export type StoryTalk = {
  postId: string;
  comments: number;
  likes: number;
  mine: boolean;
  locked: boolean;
  last: { name: string; avatar: string; avatarColor: string; text: string; at: string } | null;
};
export type Story = {
  /** Stays the same while the story is on the page, whatever its links do. */
  id: string;
  links: string[];
  title: string;
  deck: string;
  section: string;
  date: string;
  dayOnly?: boolean;
  sources: Source[];
  via?: Source;
  picture?: { url: string; caption: string; credit: string; page: string };
  image?: string;
  /** Its YouTube video, when it is one. */
  video?: string;
  /** The community here for the game it's about. */
  lobby?: { id: string; name: string; accent?: string | null };
  thread: StoryTalk | null;
};
export type Feed = {
  stories: Story[];
  updatedAt: string;
  /** The viewer may take a story off the page. */
  mod?: boolean;
  /** Taken off by them since it was last read, by link. */
  off?: string[];
};

const https = (u: unknown): string => {
  const v = String(u || "");
  return /^https:\/\/[^\s"'<>]+$/i.test(v) ? v : "";
};

/** A feed as the page can use it: a story whose link isn't https is left out. */
export function readFeed(j: any): Feed | null {
  if (!j?.ok || !Array.isArray(j.stories)) return null;
  const stories: Story[] = [];
  for (const s of j.stories) {
    const links = (Array.isArray(s?.links) ? s.links : []).map(https).filter(Boolean);
    const sources = (Array.isArray(s?.sources) ? s.sources : []).filter(
      (x: any) => x?.name && https(x.url),
    );
    if (!links.length || !sources.length || !s.title) continue;
    stories.push({
      ...s,
      id: links[0],
      links,
      sources,
      via: https(s.via?.url) ? s.via : undefined,
      picture: https(s.picture?.url) && https(s.picture?.page) ? s.picture : undefined,
      image: https(s.image) || undefined,
      video: /^[\w-]{6,20}$/.test(s.video || "") ? s.video : undefined,
      lobby: s.lobby?.id && s.lobby.name ? s.lobby : undefined,
      thread: s.thread?.postId ? s.thread : null,
    });
  }
  return { stories, updatedAt: String(j.updatedAt || ""), mod: !!j.mod };
}

export async function loadFeed(of: FeedName): Promise<Feed | null> {
  try {
    return readFeed(await forumFetch(of === "gaming" ? "/home/news" : `/office/feed?of=${of}`));
  } catch {
    return null;
  }
}

/** The post a story's comments go under, made now if it has none. */
export async function openThread(of: FeedName, story: Story): Promise<string> {
  if (story.thread) return story.thread.postId;
  const j = await forumFetch(of === "gaming" ? "/home/news/thread" : "/office/feed/thread", {
    method: "POST",
    body: JSON.stringify({ link: story.links[0] }),
  });
  if (!j?.ok || !j.postId) throw new Error(String(j?.message || j?.error || "thread"));
  return String(j.postId);
}

export const sameStory = (a: Story, b: Story): boolean =>
  (!!a.thread && a.thread.postId === b.thread?.postId) || a.links.some((l) => b.links.includes(l));

/** The page someone is reading, brought up to date without moving: each story
 *  stays where it is with its latest counts, and new ones wait to be asked for.
 *  Only one they took `off` the page themselves goes. */
export function keepPlace(
  shown: Story[],
  next: Story[],
  off: string[] = [],
): { stories: Story[]; fresh: number } {
  return {
    stories: shown
      .filter((s) => !s.links.some((l) => off.includes(l)))
      .map((s) => ({ ...(next.find((n) => sameStory(s, n)) || s), id: s.id })),
    fresh: next.filter((n) => !shown.some((s) => sameStory(s, n))).length,
  };
}

/** Its picture and what to say under it. */
export const storyImage = (s: Story): string => s.picture?.url || s.image || "";

/** The page opens on a story with a picture when one of the first few has one. */
export function leadFirst(stories: Story[]): Story[] {
  const at = stories.slice(0, 4).findIndex((s) => storyImage(s));
  return at > 0 ? [stories[at], ...stories.slice(0, at), ...stories.slice(at + 1)] : stories;
}

const dayOf = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** "3 h ago"; for a story with a day and no hour, "Today", "Yesterday", "Dec 24". */
export function storyWhen(s: Pick<Story, "date" | "dayOnly">, now: number): string {
  if (!s.dayOnly) return agoText(s.date, now);
  const day = s.date.slice(0, 10);
  if (day >= dayOf(new Date(now))) return "Today";
  if (day === dayOf(new Date(now - 24 * 3600_000))) return "Yesterday";
  const at = new Date(`${day}T12:00:00Z`);
  return Number.isNaN(at.getTime())
    ? ""
    : at.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

const KEY = "office:feed";
/** Which feed this browser was last on. */
export function myFeed(): FeedName {
  try {
    return localStorage.getItem(KEY) === "benefits" ? "benefits" : "top";
  } catch {
    return "top";
  }
}
export function keepFeed(of: FeedName): void {
  try {
    localStorage.setItem(KEY, of);
  } catch {}
}

const TOPICS: Record<string, string> = {
  "Top story": "#FFC46B",
  World: "#6FC3FF",
  Politics: "#A9B8FF",
  Conflict: "#FF9385",
  Disasters: "#FFA96B",
  Law: "#E3B7FF",
  Business: "#8FE0B0",
  Health: "#FF9EC1",
  Science: "#6FE3D6",
  Space: "#9FC1FF",
  Technology: "#7FD9F2",
  Sport: "#C9E27A",
  Culture: "#F5B0E1",
  Analysis: "#D8CBA8",
  Benefits: "#FFC46B",
  Insurance: "#7DBDFF",
  Employers: "#8FE0B0",
  Regulators: "#FF9385",
  Advisors: "#6FE3D6",
  // Weered's gaming news.
  Trailer: "#FF8FA3",
  Video: "#6FC3FF",
  News: "#FFC46B",
};
/** A colour for each kind of story, so a page of them can be told apart: its
 *  community's own, or its kind's. */
export function topicStyle(
  section: string,
  accent?: string | null,
): React.CSSProperties | undefined {
  const colour = /^#[0-9a-f]{6}$/i.test(accent || "") ? accent : TOPICS[section];
  return colour ? ({ "--topic": colour } as React.CSSProperties) : undefined;
}
