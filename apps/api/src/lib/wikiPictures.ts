// A free picture for each of the world's stories (lib/worldNews.ts): the lead
// picture of an article the story is about, from Wikimedia Commons, with what
// it shows, who made it and its licence. A picture without both a maker and a
// licence is not used. It is a picture of the subject, not of the event, so
// what it shows is said under it.
import { fetchWithTimeout } from "./fetchWithTimeout";
import { readCapped } from "./htmlScan";
import { htmlToText } from "./htmlText";
import { swallow } from "./logger";
import { WIKI_API, WIKI_UA } from "./worldNews";

export type FeedPicture = {
  url: string;
  /** What it shows. */
  caption: string;
  /** Its maker and licence. */
  credit: string;
  /** Where it and its licence are. */
  page: string;
};

/** Wikipedia answers for this many titles at a time. */
const BATCH = 50;
/** One of the widths Wikimedia keeps ready. */
const WIDTH = 960;
// A map, a flag or a crest is not a picture of what happened.
const NOT_A_PHOTO =
  /\b(?:flag|map|locator|location|logo|seal|crest|coat[ _]of[ _]arms|emblem|diagram|chart|graph|icon|insignia|signature|poster|track)\b/i;

const batches = <T>(list: T[]): T[][] =>
  Array.from({ length: Math.ceil(list.length / BATCH) }, (_, i) =>
    list.slice(i * BATCH, (i + 1) * BATCH),
  );

async function ask(query: string): Promise<any> {
  const r = await fetchWithTimeout(`${WIKI_API}${query}`, { headers: WIKI_UA }, 10_000);
  if (!r.ok) throw new Error(`wikipedia ${r.status}`);
  return JSON.parse(await readCapped(r, 2_000_000))?.query || {};
}

type Lead = { url: string; file: string; article: string };

/** Each article's lead picture, by the title it was asked under. */
export function leadPictures(asked: string[], query: any): Map<string, Lead> {
  const moved = new Map<string, string>();
  for (const m of [...(query.normalized || []), ...(query.redirects || [])])
    moved.set(String(m.from), String(m.to));
  const follow = (t: string): string => {
    let to = t;
    for (let i = 0; i < 3 && moved.has(to); i++) to = moved.get(to)!;
    return to;
  };
  const pages = new Map<string, any>((query.pages || []).map((p: any) => [String(p.title), p]));
  const out = new Map<string, Lead>();
  for (const title of asked) {
    const p = pages.get(follow(title));
    const url = String(p?.thumbnail?.source || "");
    const file = String(p?.pageimage || "");
    const words = file.replaceAll("_", " ");
    if (!/^https:\/\/(?:upload|thumb)\.wikimedia\.org\//.test(url)) continue;
    if (!/\.(?:jpe?g|webp|png)$/i.test(file) || NOT_A_PHOTO.test(words)) continue;
    // Small, or a tall sliver: nothing that fills a card.
    if (p.thumbnail.width < 400 || p.thumbnail.height > p.thumbnail.width * 1.6) continue;
    out.set(title, { url, file, article: String(p.title) });
  }
  return out;
}

/** Each file's credit line and its page, by file name with spaces. */
export function readCredits(query: any): Map<string, { credit: string; page: string }> {
  const out = new Map<string, { credit: string; page: string }>();
  for (const p of query.pages || []) {
    const info = p?.imageinfo?.[0];
    const meta = info?.extmetadata || {};
    const maker = htmlToText(String(meta.Artist?.value || "").slice(0, 2000)).slice(0, 60);
    const licence = htmlToText(String(meta.LicenseShortName?.value || "").slice(0, 200));
    const page = String(info?.descriptionurl || "");
    if (!maker || !licence || !page.startsWith("https://commons.wikimedia.org/")) continue;
    out.set(
      String(p.title)
        .replace(/^File:/, "")
        .replaceAll("_", " "),
      {
        credit: `${maker}, ${licence}`,
        page,
      },
    );
  }
  return out;
}

/** For each story, a picture from the first of its articles that has a usable
 *  one; no picture twice on the page. */
export function choosePictures(
  wanted: string[][],
  leads: Map<string, Lead>,
  credits: Map<string, { credit: string; page: string }>,
): (FeedPicture | undefined)[] {
  const used = new Set<string>();
  return wanted.map((titles) => {
    for (const t of titles) {
      const lead = leads.get(t);
      const from = lead && credits.get(lead.file.replaceAll("_", " "));
      if (!lead || !from || used.has(lead.file)) continue;
      used.add(lead.file);
      return { url: lead.url, caption: lead.article, ...from };
    }
    return undefined;
  });
}

const gather = async (queries: string[]): Promise<any[]> =>
  Promise.all(
    queries.map((q) =>
      ask(q).catch((e) => {
        swallow(e);
        return {};
      }),
    ),
  );

/** A credited picture for each list of articles, in the same order. */
export async function creditedPictures(wanted: string[][]): Promise<(FeedPicture | undefined)[]> {
  const groups = batches([...new Set(wanted.flat())].slice(0, 250));
  const answers = await gather(
    groups.map(
      (g) =>
        `action=query&prop=pageimages&redirects=1&piprop=thumbnail%7Cname&pilicense=free&pilimit=${BATCH}` +
        `&pithumbsize=${WIDTH}&titles=${encodeURIComponent(g.join("|"))}`,
    ),
  );
  const leads = new Map(groups.flatMap((g, i) => [...leadPictures(g, answers[i])]));
  const files = [...new Set([...leads.values()].map((l) => l.file))];
  const infos = await gather(
    batches(files).map(
      (g) =>
        `action=query&prop=imageinfo&iiprop=url%7Cextmetadata&iiextmetadatafilter=Artist%7CLicenseShortName` +
        `&titles=${encodeURIComponent(g.map((f) => `File:${f}`).join("|"))}`,
    ),
  );
  return choosePictures(wanted, leads, new Map(infos.flatMap((q) => [...readCredits(q)])));
}
