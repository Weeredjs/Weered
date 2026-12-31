// The day's top headlines from GNews (docs.gnews.io), whose order follows
// Google News: headline, opening line, picture, newsroom and link, by subject.
// A paid plan is a licence to show them on a business's site (their terms 3.3,
// read 2026-12-26), so this runs only with GNEWS_API_KEY set.
//
// Eight subjects every 20 minutes (lib/worldNews.ts) is 576 requests a day;
// the smallest paid plan allows 1,000.
import { fetchWithTimeout } from "./fetchWithTimeout";
import { readCapped } from "./htmlScan";
import { log } from "./logger";
import { cleanDeck } from "./officeWire";
import type { FeedStory } from "./worldNews";

const SUBJECTS: Record<string, string> = {
  general: "Top story",
  world: "World",
  business: "Business",
  technology: "Technology",
  health: "Health",
  science: "Science",
  entertainment: "Culture",
  sports: "Sport",
};
/** Down the page, over and over: the top stories, with the rest between. */
const TURNS = [
  "general",
  "world",
  "business",
  "general",
  "technology",
  "health",
  "general",
  "science",
  "entertainment",
  "general",
  "sports",
];
const PER_SUBJECT = 10;
const MAX_STORIES = 60;
const MAX_AGE = 3 * 24 * 3600_000;

const https = (v: unknown): string => {
  const s = String(v || "");
  return /^https:\/\/[^\s"'<>]+$/i.test(s) ? s : "";
};

/** One subject's answer as stories, in its own order. */
export function headlineStories(answer: any, section: string, now = Date.now()): FeedStory[] {
  const out: FeedStory[] = [];
  for (const a of Array.isArray(answer?.articles) ? answer.articles : []) {
    const url = https(a?.url);
    const at = Date.parse(String(a?.publishedAt || ""));
    const name = String(a?.source?.name || "")
      .trim()
      .slice(0, 60);
    let title = String(a?.title || "")
      .replace(/\s+/g, " ")
      .trim();
    if (name && title.endsWith(` - ${name}`)) title = title.slice(0, -(name.length + 3));
    if (!url || !name || title.length < 8 || Number.isNaN(at)) continue;
    if (at > now + 3600_000 || now - at > MAX_AGE) continue;
    out.push({
      links: [url],
      title: title.slice(0, 200),
      deck: cleanDeck(String(a?.description || "")),
      section,
      date: new Date(at).toISOString(),
      sources: [{ name, url }],
      image: https(a?.image) || undefined,
    });
  }
  return out;
}

const words = (title: string): Set<string> =>
  new Set(title.toLowerCase().match(/[\p{L}\d]{4,}/gu) || []);

/** Two headlines on one event: most of the shorter one's words are in both. */
export function sameEvent(a: string, b: string): boolean {
  const x = words(a);
  const y = words(b);
  const least = Math.min(x.size, y.size);
  if (least < 3) return false;
  return [...x].filter((w) => y.has(w)).length / least >= 0.6;
}

/** The subjects in turns, each event once: a second newsroom's headline for it
 *  joins the first as another place to read it. */
export function mixHeadlines(bySubject: Map<string, FeedStory[]>): FeedStory[] {
  const waiting = new Map([...bySubject].map(([k, v]) => [k, [...v]]));
  const out: FeedStory[] = [];
  const add = (s: FeedStory) => {
    const told = out.find((o) => o.links.includes(s.links[0]) || sameEvent(o.title, s.title));
    if (!told) out.push(s);
    else if (!told.links.includes(s.links[0]) && told.sources.length < 4) {
      told.links.push(s.links[0]);
      told.sources.push(...s.sources);
    }
  };
  while (out.length < MAX_STORIES && [...waiting.values()].some((l) => l.length))
    for (const subject of TURNS) {
      const next = waiting.get(subject)?.shift();
      if (next) add(next);
    }
  return out.slice(0, MAX_STORIES);
}

/** The day's top headlines, or nothing when the service doesn't answer. */
export async function topHeadlines(key: string, now = Date.now()): Promise<FeedStory[]> {
  const bySubject = new Map<string, FeedStory[]>();
  // One at a time: the service counts requests by the second.
  for (const [subject, section] of Object.entries(SUBJECTS)) {
    try {
      const r = await fetchWithTimeout(
        `https://gnews.io/api/v4/top-headlines?category=${subject}&lang=en&max=${PER_SUBJECT}&truncate=content`,
        { headers: { "X-Api-Key": key } },
        10_000,
      );
      if (!r.ok) {
        log.warn(`[headlines] ${subject}: ${r.status}`);
        // The key itself is refused: the rest would be too.
        if (r.status === 401 || r.status === 403) break;
        continue;
      }
      bySubject.set(
        subject,
        headlineStories(JSON.parse(await readCapped(r, 2_000_000)), section, now),
      );
    } catch (e) {
      log.warn(`[headlines] ${subject}:`, e);
    }
  }
  return mixHeadlines(bySubject);
}
