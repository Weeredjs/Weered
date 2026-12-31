// The wire: what the Canadian benefits and insurance trade press is running, on
// the office's landing floor. Each source's own public feed, the one it
// publishes for readers like this: headline, source, date, the feed's own
// one-line deck and picture, and the link to the story on the publisher's page.
// Nothing more of a story is read, kept or shown, and every link goes to the
// publisher.
//
// The feeds are read together at most every 15 minutes, whoever asks. A feed
// that fails keeps what it last gave, so one publisher's bad hour doesn't
// empty the board. Sources whose sites refuse automated readers are not here
// and are not worked around: Benefits Canada answers this server 403 (checked
// 2026-11-30), as do Canadian Underwriter, Advisor.ca and Investment Executive.
import { fetchWithTimeout } from "./fetchWithTimeout";
import { readCapped } from "./htmlScan";
import { decodeEntities, stripTags } from "./htmlText";
import { parsePress } from "./gameNews";
import { swallow } from "./logger";
import { industryOf, type WireFeed } from "./industries";

// Group benefits' desks; another trade's are its own (lib/industries.ts).
export type WireDesk = string;

export type WireItem = {
  title: string;
  url: string;
  /** ISO date. */
  date: string;
  source: string;
  desk: WireDesk;
  /** The feed's own deck, cut short. Empty when the feed carries none worth showing. */
  snippet: string;
  /** An https picture from the feed, when it has one. */
  image?: string;
};

type Feed = WireFeed;

// What makes a story from a general feed (wealth, HR, government) one for a
// benefits office: the plans, the people who sell and run them, the insurers,
// and the regulators. A fixed list of words, matched whole.
const TRADE =
  /\b(?:benefits?|group (?:insurance|plans?|retirement)|insur(?:ance|ers?|ed)|underwrit\w*|pharmacare|drug (?:plans?|costs?|coverage|prices?|spend\w*)|biosimilars?|dental|disabilit\w*|mental health|wellness|well-being|wellbeing|absen(?:ce|ces|teeism)|sick (?:leave|days?)|pensions?|CPP|QPP|EI premiums?|renewals?|brokers?|brokerages?|MGAs?|plan (?:sponsors?|members?)|health ?care|health (?:plans?|spending|benefits)|Sun ?Life|Manulife|Canada Life|Desjardins|Blue Cross|Medavie|GreenShield|Equitable|Empire Life|Beneva|iA Financial|Co-operators|CLHIA|OSFI|FSRA|life insurance|critical illness|workers[\u2019' ]? ?compensation|WSIB|actuar\w+)\b/i;

/** Is this story about the trade? Its headline or its deck says so. */
export function aboutTheTrade(title: string, deck: string): boolean {
  return TRADE.test(`${title} ${deck}`);
}

export const WIRE_FEEDS: Feed[] = [
  {
    source: "Benefits and Pensions Monitor",
    desk: "benefits",
    url: "https://www.benefitsandpensionsmonitor.com/rss/",
    hosts: ["benefitsandpensionsmonitor.com"],
    deck: true,
    trade: true,
  },
  {
    source: "Insurance Business Canada",
    desk: "insurance",
    url: "https://www.insurancebusinessmag.com/ca/rss/",
    hosts: ["insurancebusinessmag.com"],
    deck: true,
  },
  {
    source: "Insurance-Canada.ca",
    desk: "insurance",
    url: "https://www.insurance-canada.ca/feed/",
    hosts: ["insurance-canada.ca"],
    deck: true,
    max: 4,
  },
  {
    source: "Canadian HR Reporter",
    desk: "employers",
    url: "https://www.hrreporter.com/rss/",
    hosts: ["hrreporter.com"],
    deck: true,
    trade: true,
  },
  {
    source: "Wealth Professional",
    desk: "advisors",
    url: "https://www.wealthprofessional.ca/rss/",
    hosts: ["wealthprofessional.ca"],
    deck: true,
    trade: true,
  },
  {
    source: "OSFI",
    desk: "regulators",
    url: "https://www.osfi-bsif.gc.ca/en/rss.xml",
    hosts: ["osfi-bsif.gc.ca"],
    deck: false,
  },
  {
    source: "Finance Canada",
    desk: "regulators",
    url:
      "https://api.io.canada.ca/io-server/gc/news/en/v2?dept=departmentfinance" +
      "&type=newsreleases&sort=publishedDate&orderBy=desc&pick=10&format=atom&atomtitle=Finance",
    hosts: ["canada.ca"],
    deck: true,
    trade: true,
  },
];

// It says who is reading and where from, as a feed reader should.
const UA = {
  "User-Agent": "Mozilla/5.0 (compatible; ReplyAllWire/1.0; +https://replyall.group)",
  Accept: "application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.8",
};
const TTL = 15 * 60_000;
/** The newest few of each source, so a busy feed doesn't crowd out a quiet one. */
const PER_SOURCE = 8;
const MAX_ITEMS = 60;
const DECK_MAX = 180;
/** Older than this is not news. */
const MAX_AGE = 45 * 24 * 3600_000;

const onHost = (url: string, hosts: string[]): boolean => {
  try {
    const h = new URL(url).hostname.toLowerCase();
    return hosts.some((x) => h === x || h.endsWith(`.${x}`));
  } catch {
    return false;
  }
};

/** A feed's deck as one clean line: no "read more", no "the post appeared first on". */
export function cleanDeck(raw: string): string {
  // Some feeds carry the deck as escaped markup ("&lt;p&gt;..."), so what
  // arrives decoded once still has its tags, and a cut one at the end.
  // Hardening 2026-12-08: cut first (a feed may send megabytes) and fold the
  // whitespace BEFORE the trailer patterns. With runs of spaces or newlines
  // left in, "\s*(…)?\s*Read more" backtracked in cube time: 3,000 newlines
  // took 20 seconds, the API stopped meanwhile. Folded, each gap is one space.
  let s = decodeEntities(
    stripTags(
      String(raw || "")
        .slice(0, 3000)
        .replace(/<[^>]*$/, ""),
    ),
  )
    .replace(/\s+/g, " ")
    .replace(/ ?The post .{0,200} appeared first on .*$/i, "")
    .replace(/ ?(?:\.\.\.|…)? ?Read more ?(?:»|›|>)?.*$/i, "")
    .trim();
  // An address in a deck is somebody's, not news.
  if (/[\w.+-]+@[\w-]+\.[\w.-]+/.test(s)) return "";
  if (s.length > DECK_MAX) {
    const cut = s.slice(0, DECK_MAX - 1);
    s = `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 60)).replace(/[\s,;:.]+$/, "")}…`;
  }
  return s;
}

/** A publisher's card to its readers, not a story. */
const GREETING =
  /\b(?:happy holidays|season['\u2019]?s greetings|merry christmas|happy new year)\b/i;

/** One feed's stories for the wire: on the publisher's own host, newest first. */
export function wireItems(xml: string, feed: Feed, now = Date.now(), trade = TRADE): WireItem[] {
  const out: WireItem[] = [];
  const seen = new Set<string>();
  for (const p of parsePress(xml, feed.source)) {
    if (!onHost(p.url, feed.hosts) || seen.has(p.url) || GREETING.test(p.title)) continue;
    const at = Date.parse(p.date);
    if (Number.isNaN(at) || at > now + 3600_000 || now - at > MAX_AGE) continue;
    const deck = cleanDeck(p.snippet);
    if (feed.trade && !trade.test(`${p.title} ${deck}`)) continue;
    seen.add(p.url);
    out.push({
      title: p.title,
      url: p.url,
      date: p.date,
      source: feed.source,
      desk: feed.desk,
      snippet: feed.deck ? deck : "",
      image: p.image,
    });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date)).slice(0, feed.max || PER_SOURCE);
}

/** The whole wire from each feed's stories: newest first, one headline once,
 *  and never more than two in a row from one source. A regulator posting six
 *  reports in a minute would otherwise be the whole top of the board; the
 *  third in a run waits behind the next story from anyone else. */
export function mixWire(lists: WireItem[][]): WireItem[] {
  const seen = new Set<string>();
  const byDate = lists
    .flat()
    .sort((a, b) => b.date.localeCompare(a.date))
    .filter((i) => {
      const k = i.title.toLowerCase();
      return seen.has(k) ? false : (seen.add(k), true);
    });
  const out: WireItem[] = [];
  const waiting = [...byDate];
  while (waiting.length && out.length < MAX_ITEMS) {
    const n = out.length;
    const run = n >= 2 && out[n - 1].source === out[n - 2].source ? out[n - 1].source : "";
    const at = run ? waiting.findIndex((i) => i.source !== run) : 0;
    out.push(...waiting.splice(at < 0 ? 0 : at, 1));
  }
  return out;
}

const kept = new Map<string, WireItem[]>();
type Read = { at: number; items: WireItem[] };
const wires = new Map<string, Read>();
const loadings = new Map<string, Promise<Read>>();

/** A trade's wire (group benefits unless named), and when it was last read. */
export async function officeWire(industry = "benefits"): Promise<Read> {
  const ind = industryOf(industry);
  const wire = wires.get(ind.id);
  if (wire && Date.now() - wire.at < TTL) return wire;
  let loading = loadings.get(ind.id);
  if (!loading) {
    const feeds = ind.feeds || WIRE_FEEDS;
    const trade = ind.trade || TRADE;
    loading = Promise.all(
      feeds.map(async (f) => {
        const key = `${ind.id}:${f.source}`;
        try {
          const r = await fetchWithTimeout(f.url, { headers: UA }, 10_000);
          if (r.ok) {
            const items = wireItems(await readCapped(r, 2_000_000), f, Date.now(), trade);
            if (items.length) kept.set(key, items);
          }
        } catch (e) {
          swallow(e);
        }
        return kept.get(key) || [];
      }),
    )
      .then((lists) => {
        const read = { at: Date.now(), items: mixWire(lists) };
        wires.set(ind.id, read);
        return read;
      })
      .finally(() => {
        loadings.delete(ind.id);
      });
    loadings.set(ind.id, loading);
  }
  return wire || loading;
}
