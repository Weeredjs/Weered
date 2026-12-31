// Gaming news for the top of Weered's Home.
//
// From places a business may show, each story credited and linked:
//   - what the most played games post themselves, through Steam's public API
//     (their words, their art);
//   - trailers and video news from the channels below, played in YouTube's own
//     player, which their makers leave open for that;
//   - with a GNews subscription (GNEWS_API_KEY), the day's written gaming press.
//
// The gaming sites' own feeds are not read here: PC Gamer, Polygon, Kotaku and
// the PlayStation blog allow personal use only (terms read 2026-12-28).
import { fetchWithTimeout } from "./fetchWithTimeout";
import { elementBlocks, readCapped } from "./htmlScan";
import { parsePress, steamItem } from "./gameNews";
import { swallow } from "./logger";
import { headlineStories } from "./topHeadlines";
import type { FeedStory } from "./worldNews";

const UA = { "User-Agent": "Mozilla/5.0 (compatible; WeeredBot/1.0; +https://weered.ca)" };
const TTL = 20 * 60_000;
const GAMES_TTL = 12 * 3600_000;
const DAY = 24 * 3600_000;
const MAX_AGE = 10 * DAY;
const MAX_STORIES = 48;
/** Of the most played. */
const TOP_GAMES = 40;
const AT_ONCE = 8;

/** A story, how much it matters, and the game it is about. */
export type Ranked = { story: FeedStory; game: string; kind: Kind; score: number };
type Kind = "game" | "video" | "press";

export type SteamGame = { appid: number; name: string; rank: number; art?: string };

/** Games with a community here: always read, and their stories lead to it. */
const HERE: { lobby: string; steam?: number; names: string[] }[] = [
  { lobby: "destiny2", steam: 1085660, names: ["Destiny 2"] },
  { lobby: "division2", steam: 2221490, names: ["The Division 2", "Division 2"] },
  { lobby: "eve", steam: 8500, names: ["EVE Online"] },
  { lobby: "hll", steam: 686810, names: ["Hell Let Loose"] },
  { lobby: "windrose", steam: 3041230, names: ["Windrose"] },
  { lobby: "helldivers2", steam: 553850, names: ["Helldivers 2"] },
  { lobby: "poe2", steam: 2694490, names: ["Path of Exile 2"] },
  { lobby: "poe", steam: 238960, names: ["Path of Exile"] },
  { lobby: "counter-strike-2", steam: 730, names: ["Counter-Strike 2", "CS2"] },
  { lobby: "dota-2", steam: 570, names: ["Dota 2"] },
  { lobby: "pubg", steam: 578080, names: ["PUBG"] },
  { lobby: "apex-legends", steam: 1172470, names: ["Apex Legends"] },
  { lobby: "warframe", steam: 230410, names: ["Warframe"] },
  { lobby: "rocket-league", steam: 252950, names: ["Rocket League"] },
  // Its name is an everyday word, so only its own posts lead there.
  { lobby: "marathon", steam: 3065800, names: [] },
  { lobby: "call-of-duty", steam: 1938090, names: ["Call of Duty"] },
  { lobby: "gta6", names: ["Grand Theft Auto VI", "Grand Theft Auto 6", "GTA VI", "GTA 6"] },
  { lobby: "gta-online", steam: 3240220, names: ["GTA Online", "Grand Theft Auto V"] },
  { lobby: "fortnite", names: ["Fortnite"] },
  { lobby: "league-of-legends", names: ["League of Legends"] },
  { lobby: "valorant", names: ["Valorant"] },
];

type Channel = { source: string; id: string; max: number; films?: boolean };
export const CHANNELS: Channel[] = [
  // IGN's channel carries film and television trailers too.
  { source: "IGN", id: "UCKy1dAqELo0zrOtPkf0eTMw", max: 6, films: true },
  { source: "GameSpot", id: "UCbu2SsF-Or3Rsn3NxqODImw", max: 4, films: true },
  { source: "Game Informer", id: "UCK-65DO2oOxxMwphl2tYtcw", max: 3 },
  { source: "Digital Foundry", id: "UC9PBzalIcEQCsiIkq36PyUA", max: 3 },
  { source: "GameTrailers", id: "UCJx5KP-pCUmL9eZUv-mIcNw", max: 4 },
  { source: "PlayStation", id: "UC-2Y8dQb0S6DtpxNgAKoJKA", max: 5 },
  { source: "Xbox", id: "UCjBp_7RuDBUYbd1LegWEJ8g", max: 5 },
  { source: "Nintendo", id: "UCGIY_O-8vW4rfX98KlMkvRg", max: 5 },
  { source: "Rockstar Games", id: "UC6VcWc1rAoWdBCM0JxrRQ3A", max: 2 },
  { source: "The Game Awards", id: "UCqDS7KWjAPKv-7ZSlro9OiQ", max: 2 },
  { source: "Fortnite", id: "UClG8odDC8TS6Zpqk9CGVQiQ", max: 2 },
  { source: "Call of Duty", id: "UC9YydG57epLqxA9cTzZXSeQ", max: 2 },
  { source: "League of Legends", id: "UC2t5bjwHdUX4vM2g8TRDq5g", max: 1 },
];

const FILMS =
  /\((?:19|20)\d\d\)|\b(?:season|episode|series|movies?|films?|netflix|hulu|hbo|prime video|paramount|disney|peacock|apple tv|anime)\b/i;
/** Housekeeping, in a game's posts: who was banned, what's on sale, a server down. */
const CHORES =
  /\b(?:bans?|banned|sanctions?|penalt(?:y|ies)|restrictions?|enforcement|maintenance|hot ?fix(?:es)?|known issues|server (?:status|issues?)|sales?|discounts?|bundles?|microtransactions?|mystery box|crates?|vote for|survey|merch|notices?|anti-?cheat|twitch drops|update released|screenshot competition)\b|^update\W*$/i;
/** A greeting isn't news. */
const GREETING =
  /\b(?:happy (?:holidays?|new year|halloween|easter|thanksgiving|lunar)|merry christmas|season'?s greetings)\b/i;
const STEAM_PICTURE = /^https:\/\/[a-z.]+\.steamstatic\.com\/[^?]+\.(?:jpe?g|png|webp)(?:\?|$)/i;
/** A list of fixes: news to its players, not to everyone. */
const FIXES = /\bpatch\b|\bbug ?fix|^(?:v|version|update|build)[\s.]*\d/i;

const plainName = (s: string): string =>
  String(s || "")
    .replace(/[\u2122\u00AE\u00A9]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
const keyOf = (s: string): string =>
  plainName(s)
    .toLowerCase()
    .replace(/[^\p{L}\d]+/gu, "");
const words = (name: string): RegExp =>
  new RegExp(
    `(^|[^\\p{L}\\d])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}\\d])`,
    "iu",
  );
const HERE_NAMES = HERE.flatMap((h) => h.names.map((n) => ({ lobby: h.lobby, rx: words(n) })));

/** The community here for the game a headline names. */
export const lobbyFor = (title: string): string | undefined =>
  HERE_NAMES.find((h) => h.rx.test(title))?.lobby;

/** The game a video is about: what its title says before the first dash or bar. */
export const gameOf = (title: string): string =>
  keyOf(title.split(/\s+[-\u2013\u2014|]\s+|\s*\||:\s/)[0]) || keyOf(title);

/** "Cast n Chill - Official Launch Trailer | PS5 Games", without where it is sold. */
export function videoTitle(raw: string): string {
  return String(raw || "")
    .replace(
      /\s*[|\u2013-]\s*(?:PS5|PS4|XBOX|Nintendo Switch|PC)\b[^|\u2013]{0,40}(?:Games?|2|X\|S|Trailer)?\s*$/i,
      "",
    )
    .replace(/\s*\|\s*Game Informer\s*$/i, "")
    .trim();
}

/** One game, or one name inside the other ("The Legend of Zelda", "The Legend
 *  of Zelda (Movie) Direct"). */
const sameGame = (a: string, b: string): boolean =>
  a === b || (Math.min(a.length, b.length) >= 8 && (a.startsWith(b) || b.startsWith(a)));

const age = (iso: string, now: number): number => Math.max(0, now - Date.parse(iso)) / DAY;
/** How much a day costs a story. */
const FADE = 0.5;

/** A channel's videos worth showing, the most watched first. Clips shot for a
 *  phone (Shorts) are left out. */
export function channelStories(xml: string, ch: Channel, now = Date.now()): Ranked[] {
  const out: Ranked[] = [];
  for (const block of elementBlocks(xml, ["entry"], { limit: 30 })) {
    if (block.includes("youtube.com/shorts/")) continue;
    const [v] = parsePress(block, ch.source);
    if (!v?.video || now - Date.parse(v.date) > MAX_AGE) continue;
    if (Date.parse(v.date) > now + 3600_000 || (ch.films && FILMS.test(v.title))) continue;
    if (GREETING.test(v.title)) continue;
    const views = Number(/<media:statistics[^>]{0,80}\bviews="(\d{1,12})"/i.exec(block)?.[1] || 0);
    const title = videoTitle(v.title);
    out.push({
      game: gameOf(title),
      kind: "video",
      // Ten times the views is worth two days.
      score: Math.log10(views + 3000) - age(v.date, now) * FADE,
      story: {
        links: [`https://www.youtube.com/watch?v=${v.video}`],
        title,
        deck: opening(v.snippet),
        section: /\b(?:trailer|teaser)\b/i.test(title) ? "Trailer" : "Video",
        date: v.date,
        sources: [{ name: ch.source, url: `https://www.youtube.com/watch?v=${v.video}` }],
        image: `https://i.ytimg.com/vi/${v.video}/hq720.jpg`,
        video: v.video,
      },
    });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, ch.max);
}

const PROMO =
  /\b(?:subscribe|patreon|supporters?|sign up|follow us|merch|sponsor(?:ed|s)?|newsletter)\b/i;
/** A description's opening, without the asks in it or the links and tags after it. */
function opening(text: string): string {
  const s = String(text || "")
    .split(/https?:\/\/|#\w/)[0]
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?])\s+/)
    .filter((x) => !PROMO.test(x))
    .join(" ");
  return s.length < 20 ? "" : s.replace(/[\s:,;(-]+$/, "");
}

/** A game's own posts worth showing. */
export function gameStories(items: any[], g: SteamGame, now = Date.now()): Ranked[] {
  const out: Ranked[] = [];
  const lobby = HERE.find((h) => h.steam === g.appid)?.lobby || lobbyFor(g.name);
  for (const n of Array.isArray(items) ? items : []) {
    const i = steamItem(n, g.appid, g.art);
    if (!i || now - Date.parse(i.date) > MAX_AGE || CHORES.test(i.title)) continue;
    if (GREETING.test(i.title)) continue;
    // Its picture is Steam's own, or the game's art: a post can use one from
    // anywhere, or an animation of ten megabytes.
    const image = STEAM_PICTURE.test(i.image || "") ? i.image : g.art;
    const fixes = FIXES.test(i.title) || (n?.tags || []).includes?.("patchnotes");
    out.push({
      game: keyOf(g.name),
      kind: "game",
      score:
        4.4 -
        Math.min(g.rank, TOP_GAMES) * 0.02 -
        age(i.date, now) * FADE +
        (image === g.art ? 0 : 0.3) +
        (lobby ? 0.3 : 0) -
        (fixes ? 0.9 : 0),
      story: {
        links: [i.url],
        title: i.title,
        deck: i.snippet,
        section: plainName(g.name),
        date: i.date,
        sources: [{ name: "Steam", url: i.url }],
        image,
        lobby: lobby ? { id: lobby } : undefined,
      },
    });
  }
  return out;
}

/** The page: what matters most first, each game once, the same channel never
 *  twice running, and no more than two of a kind in a row. */
export function arrange(all: Ranked[]): FeedStory[] {
  const waiting: Ranked[] = [];
  for (const r of [...all].sort((a, b) => b.score - a.score)) {
    const told = waiting.find((w) => sameGame(w.game, r.game));
    if (!told) {
      waiting.push(r);
      continue;
    }
    // Two channels with one trailer: one story, both credited.
    const same = told.kind === r.kind && told.story.section === r.story.section;
    const from = told.story.sources;
    if (same && r.kind === "video" && from.length < 3)
      if (!from.some((s) => s.name === r.story.sources[0].name)) {
        from.push(...r.story.sources);
        told.story.links.push(...r.story.links);
      }
  }
  const out: Ranked[] = [];
  while (waiting.length && out.length < MAX_STORIES) {
    const [a, b] = [out[out.length - 1], out[out.length - 2]];
    const fits = (r: Ranked) =>
      (!a || r.kind === "game" || r.story.sources[0].name !== a.story.sources[0].name) &&
      !(a && b && a.kind === r.kind && b.kind === r.kind);
    const at = waiting.findIndex(fits);
    out.push(...waiting.splice(Math.max(0, at), 1));
  }
  return out.map((r) => {
    const lobby = r.story.lobby?.id || lobbyFor(r.story.title);
    return { ...r.story, lobby: lobby ? { id: lobby } : undefined };
  });
}

async function readText(url: string, cap = 3_000_000): Promise<string> {
  const r = await fetchWithTimeout(url, { headers: UA }, 10_000);
  if (!r.ok) throw new Error(`${new URL(url).hostname} ${r.status}`);
  return readCapped(r, cap);
}

const STEAM = "https://api.steampowered.com";
const ART = "https://shared.akamai.steamstatic.com/store_item_assets/";

/** Steam's answer about the games asked for, in the order asked. Nothing that
 *  isn't a game, and nothing sold as adult (its descriptors 3 and 4). */
export function readGames(answer: any, ids: number[]): SteamGame[] {
  const out: SteamGame[] = [];
  for (const g of answer?.response?.store_items || []) {
    const rank = ids.indexOf(Number(g?.appid));
    const name = plainName(g?.name);
    const adult = (g?.content_descriptorids || []).some((d: number) => d === 3 || d === 4);
    if (rank < 0 || !name || Number(g.type) !== 0 || adult) continue;
    const file = String(g.assets?.main_capsule || g.assets?.header || "");
    const path = String(g.assets?.asset_url_format || "").replace("${FILENAME}", file);
    out.push({
      appid: Number(g.appid),
      name,
      rank,
      art: file && /^[\w./?=&-]+$/.test(path) ? `${ART}${path}` : undefined,
    });
  }
  return out.sort((a, b) => a.rank - b.rank);
}

let games: { at: number; list: SteamGame[] } | null = null;
async function playedGames(now: number): Promise<SteamGame[]> {
  if (games && now - games.at < GAMES_TTL) return games.list;
  try {
    const top = JSON.parse(await readText(`${STEAM}/ISteamChartsService/GetMostPlayedGames/v1/`));
    const ranks: number[] = (top?.response?.ranks || []).map((r: any) => Number(r?.appid));
    const ids = [
      ...new Set([
        ...ranks.slice(0, TOP_GAMES),
        ...HERE.flatMap((h) => (h.steam ? [h.steam] : [])),
      ]),
    ].filter((n) => Number.isSafeInteger(n) && n > 0);
    const ask = {
      ids: ids.map((appid) => ({ appid })),
      context: { language: "english", country_code: "CA" },
      data_request: { include_assets: true },
    };
    const list = readGames(
      JSON.parse(
        await readText(
          `${STEAM}/IStoreBrowseService/GetItems/v1?input_json=${encodeURIComponent(JSON.stringify(ask))}`,
        ),
      ),
      ids,
    );
    if (list.length) games = { at: now, list };
  } catch (e) {
    swallow(e);
  }
  return games?.list || [];
}

// What each source last gave, for when it doesn't answer.
const last = new Map<string, Ranked[]>();
async function fromSource(key: string, read: () => Promise<Ranked[]>): Promise<Ranked[]> {
  try {
    last.set(key, await read());
  } catch (e) {
    swallow(e);
  }
  return last.get(key) || [];
}

/** Every job, a few at a time. */
async function inTurns<T, R>(jobs: T[], run: (job: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, jobs.length) }, async () => {
      while (next < jobs.length) {
        const i = next++;
        out[i] = await run(jobs[i]);
      }
    }),
  );
  return out;
}

const PRESS_QUERY = '"video game" OR PlayStation OR Xbox OR Nintendo OR "PC gaming" OR Steam';
async function pressStories(key: string, now: number): Promise<Ranked[]> {
  const r = await fetchWithTimeout(
    `https://gnews.io/api/v4/search?q=${encodeURIComponent(PRESS_QUERY)}&in=title&lang=en&max=10&sortby=relevance&truncate=content`,
    { headers: { ...UA, "X-Api-Key": key } },
    10_000,
  );
  if (!r.ok) throw new Error(`gnews ${r.status}`);
  return headlineStories(JSON.parse(await readCapped(r, 2_000_000)), "News", now).map(
    (story, i) => ({
      // The same paper's story can be on Reply All's page: what is said there
      // stays there.
      story: { ...story, links: story.links.map((l) => `${l}#gaming`) },
      game: keyOf(story.title),
      kind: "press" as const,
      score: 5 - i * 0.05 - age(story.date, now) * FADE,
    }),
  );
}

type Read = { at: number; stories: FeedStory[] };
let kept: Read | null = null;
let loading: Promise<Read> | null = null;

async function load(): Promise<Read> {
  const now = Date.now();
  const key = process.env.GNEWS_API_KEY || "";
  const list = await playedGames(now);
  const [posts, videos, press] = await Promise.all([
    inTurns(list, (g) =>
      fromSource(`steam:${g.appid}`, async () =>
        gameStories(
          JSON.parse(
            await readText(
              `${STEAM}/ISteamNews/GetNewsForApp/v2/?appid=${g.appid}&count=5&maxlength=0&format=json&feeds=steam_community_announcements`,
            ),
          )?.appnews?.newsitems,
          g,
          now,
        ),
      ),
    ),
    inTurns(CHANNELS, (c) =>
      fromSource(`yt:${c.id}`, async () =>
        channelStories(
          await readText(`https://www.youtube.com/feeds/videos.xml?channel_id=${c.id}`),
          c,
          now,
        ),
      ),
    ),
    key ? fromSource("press", () => pressStories(key, now)) : Promise.resolve([]),
  ]);
  const stories = arrange([...posts.flat(), ...videos.flat(), ...press]);
  // A bad hour for every source keeps the page that was up.
  return { at: now, stories: stories.length ? stories : kept?.stories || [] };
}

/** The gaming news and when it was last read; read again every 20 minutes,
 *  whoever asks. */
export async function gamingNews(): Promise<Read> {
  if (kept && Date.now() - kept.at < TTL) return kept;
  loading ||= load()
    .then((r) => (kept = r))
    .finally(() => {
      loading = null;
    });
  return kept || loading;
}
