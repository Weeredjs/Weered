// The world's news for Reply All's front page: everywhere's top stories, never
// a local feed.
//
// With a GNews subscription (GNEWS_API_KEY) it is the day's top headlines
// (lib/topHeadlines.ts). Without one, two kinds of source, both free for a
// business to show with credit:
//   - Wikipedia's current events, written through the day by its editors: a
//     sentence on each event and the newspapers it came from (CC BY-SA 4.0),
//     with a free picture of its subject from Wikimedia Commons, credited;
//   - outlets that publish under an open licence or invite others to run their
//     work (OPEN_PRESS below): headline, opening line, link. No pictures from
//     those: their licences leave the photographs out, NASA's own aside.
//
// The big newsrooms' own feeds are not read. The BBC asks a business to get
// permission first; the Guardian, Global News, Al Jazeera, NPR and the ABC
// allow personal use only (terms read 2026-12-26). Their stories are here the
// way anyone may point to them: as the source a Wikipedia sentence cites.
import { fetchWithTimeout } from "./fetchWithTimeout";
import { readCapped } from "./htmlScan";
import { swallow } from "./logger";
import { wireItems } from "./officeWire";
import type { WireFeed } from "./industries";
import { headline, readWikiLine, type WikiCite, type WikiLine } from "./wikiText";
import { creditedPictures, type FeedPicture } from "./wikiPictures";
import { topHeadlines } from "./topHeadlines";

export type FeedStory = {
  /** Every link that names this story; its headline opens the first. */
  links: string[];
  title: string;
  deck: string;
  section: string;
  /** ISO. A Wikipedia event has its day and no hour. */
  date: string;
  dayOnly?: boolean;
  sources: WikiCite[];
  /** Whose words these are, when not the first source's. */
  via?: WikiCite;
  picture?: FeedPicture;
  /** The publisher's own feed picture (the trade press). */
  image?: string;
  /** Its YouTube video, when it is one (lib/gamingNews.ts). */
  video?: string;
  /** The community here for the game it's about; its name is put on when read. */
  lobby?: { id: string; name?: string; accent?: string | null };
};

/** An event as read, before its picture is found. */
export type WorldEvent = Omit<FeedStory, "picture" | "image"> & {
  /** What it belongs to ("2026 Yemen offensives"), so one matter can't fill the page. */
  topic: string;
  /** On Wikipedia's front page. */
  big: boolean;
  /** Articles whose picture would suit it, best first. */
  about: string[];
};

export const WIKI_UA = {
  "User-Agent": "Mozilla/5.0 (compatible; ReplyAllWire/1.0; +https://replyall.group)",
};
export const WIKI_API = "https://en.wikipedia.org/w/api.php?format=json&formatversion=2&";
const DAY = 24 * 3600_000;
const TTL = 20 * 60_000;
/** Fewer headlines than this is a bad read, not a quiet day. */
const ENOUGH = 8;
const DAYS = 3;
const MAX_EVENTS = 30;
/** Of one matter, in one day. */
const PER_TOPIC = 1;
/** Of war and disaster, in one day: they fill the source page, not this one. */
const HARD_PER_DAY = 3;
const HARD = new Set(["Conflict", "Disasters"]);
// An event one small paper reports is not the world's news yet.
const NEWSROOMS =
  /\b(?:Reuters|AP|Associated Press|AFP|BBC|CNN|CBC|NBC|CBS|NPR|PBS|DW|Guardian|Times|Post|Bloomberg|Al Jazeera|Politico|Axios|France 24|Sky News|Kyodo|Nikkei|Le Monde)\b/;
/** A front-page item older than this has had its turn. */
const BIG_DAYS = 6;
const DECK_MAX = 320;

export const OPEN_PRESS: WireFeed[] = [
  {
    source: "The Conversation",
    desk: "Analysis",
    url: "https://theconversation.com/ca/articles.atom",
    hosts: ["theconversation.com"],
    deck: true,
    max: 5,
  },
  {
    source: "The Conversation",
    desk: "World",
    url: "https://theconversation.com/uk/articles.atom",
    hosts: ["theconversation.com"],
    deck: true,
    max: 5,
  },
  {
    source: "The Conversation",
    desk: "Business",
    url: "https://theconversation.com/us/business/articles.atom",
    hosts: ["theconversation.com"],
    deck: true,
    max: 3,
  },
  {
    source: "The Conversation",
    desk: "Health",
    url: "https://theconversation.com/us/health/articles.atom",
    hosts: ["theconversation.com"],
    deck: true,
    max: 3,
  },
  {
    source: "The Conversation",
    desk: "Science",
    url: "https://theconversation.com/ca/technology/articles.atom",
    hosts: ["theconversation.com"],
    deck: true,
    max: 2,
  },
  {
    source: "KFF Health News",
    desk: "Health",
    url: "https://kffhealthnews.org/feed/",
    hosts: ["kffhealthnews.org"],
    deck: true,
    max: 2,
  },
  {
    source: "Futurity",
    desk: "Science",
    url: "https://www.futurity.org/feed/",
    hosts: ["futurity.org"],
    deck: true,
    max: 4,
  },
  {
    source: "NASA",
    desk: "Space",
    url: "https://www.nasa.gov/news-release/feed/",
    hosts: ["nasa.gov"],
    deck: true,
    max: 3,
  },
];
/** A feed's housekeeping, not its news. */
const NOT_NEWS = /^(?:APOD\b|Listen\b|Watch:|Podcast\b|Newsletter\b|Q&A)/i;
const PRESS_DAYS = 8;

const SECTIONS: [RegExp, string][] = [
  [/conflict/i, "Conflict"],
  [/disaster/i, "Disasters"],
  [/business|econom/i, "Business"],
  [/health|environment/i, "Health"],
  [/science|technolog/i, "Science"],
  [/sport/i, "Sport"],
  [/arts|culture/i, "Culture"],
  [/politic|election/i, "Politics"],
  [/law|crime/i, "Law"],
];
const sectionOf = (heading: string): string =>
  SECTIONS.find(([rx]) => rx.test(heading))?.[1] || "World";

const articleUrl = (title: string): string =>
  `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`;

const DAYS_URL = articleUrl("Portal:Current events");

const isName = (label: string): boolean => /^[A-Z\u00C0-\u00DE\d]/.test(label.trim());
const isLongName = (label: string): boolean =>
  (label.match(/\b[A-Z\u00C0-\u00DE]/g) || []).length > 1;

/** The people, places and things a sentence names: a picture of "airstrike"
 *  says nothing about this one, a picture of Riyadh does. */
function named(line: WikiLine): string[] {
  return line.links
    .filter((l) => (l.first ? isLongName(l.label) : isName(l.label)))
    .map((l) => l.to);
}

/** A sunny view of the town beside its dead is worse than no picture: such a
 *  story only gets one of the event itself. */
const GRIM =
  /\b(?:kill|dead\b|death|die[sd]?\b|dying|stab|shoot|shot\b|injur|wound|murder|massacre|rape|abuse|crash|collaps|drown)/i;

const clip = (s: string): string => {
  if (s.length <= DECK_MAX) return s;
  const cut = s.slice(0, DECK_MAX - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[\s,;:.]+$/, "")}…`;
};

const readable = (raw: string): WikiLine | null => {
  try {
    return readWikiLine(raw);
  } catch {
    // One odd line is skipped, not the day.
    return null;
  }
};

/** A day of Wikipedia's current events, in the page's order. */
export function readDay(source: string, day: string): WorldEvent[] {
  const out: WorldEvent[] = [];
  let section = "World";
  let topics: { depth: number; line: WikiLine }[] = [];
  for (const raw of String(source || "")
    .slice(0, 200_000)
    .split("\n", 600)) {
    const bullet = /^\*+/.exec(raw)?.[0].length || 0;
    if (!bullet) {
      const heading = /^(?:'''|;)\s*([^'{}|<]{3,60})/.exec(raw)?.[1];
      if (heading) {
        section = sectionOf(heading);
        topics = [];
      }
      continue;
    }
    const line = readable(raw.slice(bullet));
    if (!line?.text) continue;
    topics = topics.filter((t) => t.depth < bullet);
    if (!line.cites.length) {
      topics.push({ depth: bullet, line });
      continue;
    }
    const { title, deck } = headline(line.text);
    const near = [...topics].reverse().flatMap((t) => t.line.links.map((l) => l.to));
    out.push({
      links: line.cites.map((c) => c.url),
      title,
      deck: clip(deck),
      section,
      date: day,
      dayOnly: true,
      sources: line.cites.slice(0, 5),
      via: { name: "Wikipedia", url: DAYS_URL },
      topic: near[0] || title,
      big: false,
      about: [
        ...new Set([...near.slice(0, 2), ...(GRIM.test(line.text) ? [] : named(line))]),
      ].slice(0, 6),
    });
  }
  return out;
}

const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");

/** Wikipedia's front page headlines: each with the day it went up and the
 *  article it is about, which its editors set in bold. */
export function readFrontPage(source: string, now = Date.now()): WorldEvent[] {
  const out: WorldEvent[] = [];
  const body = String(source || "").split("{{In the news/footer")[0];
  for (const raw of body.split("\n", 200)) {
    const m = /^\*\s*<!--\s*([A-Za-z]{3})[a-z]*\.? (\d{1,2})[^>]*-->/.exec(raw);
    const month = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1;
    if (!m || month < 0) continue;
    const year = new Date(now).getUTCFullYear();
    let at = Date.UTC(year, month, Number(m[2]));
    if (at > now + 2 * DAY) at = Date.UTC(year - 1, month, Number(m[2]));
    if (now - at > BIG_DAYS * DAY) continue;
    const line = readable(raw.replace(/^\*/, "").replace(/''\([^)]{0,40}pictured\)''/gi, ""));
    const bold = /'''[^[]{0,80}\[\[([^\]|#]{1,200})/.exec(raw)?.[1]?.trim();
    const about = bold || line?.links[0]?.to;
    if (!line?.text || !about) continue;
    const { title, deck } = headline(line.text);
    out.push({
      links: [articleUrl(about)],
      title,
      deck: clip(deck),
      section: "World",
      date: new Date(at).toISOString(),
      dayOnly: true,
      sources: [{ name: "Wikipedia", url: articleUrl(about) }],
      topic: about,
      big: true,
      about: [...new Set([about, ...named(line)])].slice(0, 6),
    });
  }
  return out;
}

/** The front page and the days' pages as one list: a story both carry is told
 *  once, with the day's sources. */
export function joinEvents(front: WorldEvent[], days: WorldEvent[]): WorldEvent[] {
  const seen = new Set<string>();
  const list = days.filter((e) => {
    const first = !e.links.some((l) => seen.has(l));
    for (const l of e.links) seen.add(l);
    return first;
  });
  const lone = front.filter((f) => {
    const told = list.find((e) => e.topic === f.topic || e.about.includes(f.topic));
    if (told) told.big = true;
    return !told;
  });
  return [...lone, ...list];
}

const weight = (e: WorldEvent): number => (e.big ? 4 : 0) + Math.min(e.sources.length, 3);
const widely = (e: WorldEvent): boolean =>
  e.big || e.sources.length > 1 || e.sources.some((s) => NEWSROOMS.test(s.name));
/** The day it counts as: the front page keeps its headlines up a few days. */
const rankDay = (e: WorldEvent, newest: string): string => {
  if (!e.big) return e.date;
  const held = new Date(Date.parse(e.date) + 3 * DAY).toISOString();
  return held < newest ? held : newest;
};

/** One day's events, a section at a time in turn, so a war with twenty entries
 *  doesn't push everything else in the world off the page. */
function takeTurns(events: WorldEvent[]): WorldEvent[] {
  const topics = new Map<string, number>();
  let hard = 0;
  const sections = new Map<string, WorldEvent[]>();
  for (const e of [...events].sort((a, b) => weight(b) - weight(a))) {
    const n = topics.get(e.topic) || 0;
    if (n >= PER_TOPIC || (HARD.has(e.section) && hard >= HARD_PER_DAY)) continue;
    if (HARD.has(e.section)) hard++;
    topics.set(e.topic, n + 1);
    sections.set(e.section, [...(sections.get(e.section) || []), e]);
  }
  const lines = [...sections.values()];
  const out: WorldEvent[] = [];
  for (let i = 0; lines.some((l) => l.length > i); i++)
    out.push(...lines.filter((l) => l.length > i).map((l) => l[i]));
  return out;
}

/** The page's order: the newest day first, each in turns by section. */
export function orderEvents(all: WorldEvent[]): WorldEvent[] {
  const events = all.filter(widely);
  const newest = events.reduce((d, e) => (e.date > d ? e.date : d), "");
  const byDay = new Map<string, WorldEvent[]>();
  for (const e of events) {
    const d = rankDay(e, newest);
    byDay.set(d, [...(byDay.get(d) || []), e]);
  }
  const out = [...byDay.keys()]
    .sort((a, b) => b.localeCompare(a))
    .flatMap((d) => takeTurns(byDay.get(d)!))
    .slice(0, MAX_EVENTS);
  // The page doesn't open on a war when something else happened too.
  const lead = out.findIndex((e) => !HARD.has(e.section));
  if (lead > 0) out.unshift(...out.splice(lead, 1));
  return out;
}

/** Two events, then a story from the open press, down the page. */
export function weave(events: FeedStory[], press: FeedStory[]): FeedStory[] {
  const out: FeedStory[] = [];
  const more = [...press];
  for (const [i, e] of events.entries()) {
    out.push(e);
    if (i % 2 && more.length) out.push(more.shift()!);
  }
  return [...out, ...more];
}

/** The open press, newest first and never the same outlet twice in a row where
 *  there's another to go between. */
export function pressStories(lists: ReturnType<typeof wireItems>[], now = Date.now()): FeedStory[] {
  const seen = new Set<string>();
  const waiting = lists
    .flat()
    .filter((i) => {
      const fresh = now - Date.parse(i.date) < PRESS_DAYS * DAY;
      if (!fresh || NOT_NEWS.test(i.title) || seen.has(i.url)) return false;
      seen.add(i.url);
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date));
  const out: FeedStory[] = [];
  while (waiting.length) {
    const last = out[out.length - 1]?.sources[0].name;
    const at = Math.max(
      0,
      waiting.findIndex((i) => i.source !== last),
    );
    const [i] = waiting.splice(at, 1);
    out.push({
      links: [i.url],
      title: i.title,
      deck: i.snippet,
      section: i.desk,
      date: i.date,
      sources: [{ name: i.source, url: i.url }],
      picture:
        i.source === "NASA" && i.image
          ? { url: i.image, caption: "", credit: "NASA", page: i.url }
          : undefined,
    });
  }
  return out;
}

async function readText(url: string, cap = 2_000_000): Promise<string> {
  const r = await fetchWithTimeout(url, { headers: WIKI_UA }, 10_000);
  if (!r.ok) throw new Error(`${new URL(url).hostname} ${r.status}`);
  return readCapped(r, cap);
}

const dayPage = (at: number): string => {
  const d = new Date(at);
  const month = d.toLocaleString("en-US", { month: "long", timeZone: "UTC" });
  return `Portal:Current events/${d.getUTCFullYear()} ${month} ${d.getUTCDate()}`;
};
const midnight = (at: number): string => new Date(Math.floor(at / DAY) * DAY).toISOString();

async function readEvents(now: number): Promise<WorldEvent[]> {
  const days = Array.from({ length: DAYS }, (_, i) => now - i * DAY);
  const titles = [...days.map(dayPage), "Template:In the news"];
  const j = JSON.parse(
    await readText(
      `${WIKI_API}action=query&prop=revisions&rvprop=content&rvslots=main&titles=${encodeURIComponent(titles.join("|"))}`,
    ),
  );
  const pages = new Map<string, string>(
    (j?.query?.pages || []).map((p: any) => [
      String(p?.title || ""),
      String(p?.revisions?.[0]?.slots?.main?.content || ""),
    ]),
  );
  return orderEvents(
    joinEvents(
      readFrontPage(pages.get("Template:In the news") || "", now),
      days.flatMap((d) => readDay(pages.get(dayPage(d)) || "", midnight(d))),
    ),
  );
}

type Read = { at: number; stories: FeedStory[] };
let kept: Read | null = null;
let loading: Promise<Read> | null = null;
// What each source last gave, for when it doesn't answer.
let lastEvents: FeedStory[] = [];
const lastPress = new Map<string, ReturnType<typeof wireItems>>();

async function load(): Promise<Read> {
  const now = Date.now();
  // The day's top headlines where there's a licence for them; the open press
  // where there isn't, or when that service doesn't answer.
  const key = process.env.GNEWS_API_KEY || "";
  const top = key ? await topHeadlines(key, now) : [];
  if (top.length >= ENOUGH) return { at: now, stories: top };
  return { at: now, stories: await openStories(now) };
}

async function openStories(now: number): Promise<FeedStory[]> {
  const events = readEvents(now)
    .then(async (list) => {
      const pictures = await creditedPictures(list.map((e) => e.about)).catch((e) => {
        swallow(e);
        return [] as (FeedPicture | undefined)[];
      });
      if (list.length)
        lastEvents = list.map(({ topic: _t, big: _b, about: _a, ...e }, i) => ({
          ...e,
          picture: pictures[i],
        }));
    })
    .catch(swallow);
  const press = OPEN_PRESS.map(async (f) => {
    try {
      const items = wireItems(await readText(f.url), f, now);
      if (items.length) lastPress.set(f.url, items);
    } catch (e) {
      swallow(e);
    }
  });
  await Promise.all([events, ...press]);
  return weave(lastEvents, pressStories([...lastPress.values()], now));
}

/** The world's news and when it was last read; read again every 20 minutes,
 *  whoever asks. */
export async function worldNews(): Promise<Read> {
  if (kept && Date.now() - kept.at < TTL) return kept;
  loading ||= load()
    .then((r) => (kept = r))
    .finally(() => {
      loading = null;
    });
  return kept || loading;
}
