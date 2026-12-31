import { swallow } from "../lib/logger";
import type { FastifyInstance } from "fastify";
import { fetchWithTimeout } from "../lib/fetchWithTimeout";
import { sharedReads } from "../lib/sharedRead";
import { ownerEmail } from "../lib/owner";

type Opts = {};

const userAgent = () => `Weered/1.0 (+https://weered.ca; contact: ${ownerEmail()})`;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const NEG_TTL_MS = 30 * 60 * 1000;
const RETRY_MS = 60 * 1000;

/** The site's reply for a deck: null when it says there's no such deck. A slow
 *  or refused call throws, and used to be remembered as "no such deck". */
async function deckJson(url: string): Promise<any | null> {
  const res = await fetchWithTimeout(url, {
    headers: { "User-Agent": userAgent(), Accept: "application/json" },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`the deck site answered ${res.status}`);
  return res.json();
}

type DeckLite = {
  source: "moxfield" | "archidekt";
  id: string;
  name: string;
  format: string | null;
  author: string | null;
  cardCount: number | null;
  colors: string[];
  commanders: string[];
  url: string;
  thumbnail: string | null;
};

async function fetchMoxfield(deckId: string): Promise<DeckLite | null> {
  const j = await deckJson(`https://api.moxfield.com/v2/decks/all/${encodeURIComponent(deckId)}`);
  if (!j) return null;
  const commanders: string[] = [];
  const commandersBlock = j?.commanders ?? j?.boards?.commanders?.cards ?? {};
  for (const k of Object.keys(commandersBlock)) {
    const c = commandersBlock[k];
    const n = c?.card?.name || c?.name;
    if (n) commanders.push(n);
  }
  const colors: string[] = Array.isArray(j?.colors)
    ? j.colors
    : Array.isArray(j?.colorIdentity)
      ? j.colorIdentity
      : [];
  const cardCount =
    typeof j?.mainboardCount === "number"
      ? j.mainboardCount
      : typeof j?.boards?.mainboard?.count === "number"
        ? j.boards.mainboard.count
        : null;
  const thumbnail = commanders[0]
    ? `https://api.scryfall.com/cards/named?format=image&version=art_crop&fuzzy=${encodeURIComponent(commanders[0])}`
    : null;
  return {
    source: "moxfield",
    id: deckId,
    name: String(j?.name || "Untitled deck"),
    format: j?.format ?? null,
    author: j?.createdByUser?.userName ?? j?.createdByUser?.displayName ?? null,
    cardCount,
    colors,
    commanders,
    url: `https://www.moxfield.com/decks/${deckId}`,
    thumbnail,
  };
}

async function fetchArchidekt(deckId: string): Promise<DeckLite | null> {
  const j = await deckJson(`https://archidekt.com/api/decks/${encodeURIComponent(deckId)}/`);
  if (!j) return null;
  const commanders: string[] = [];
  if (Array.isArray(j?.cards)) {
    for (const c of j.cards) {
      const cats: string[] = Array.isArray(c?.categories) ? c.categories : [];
      if (cats.some((x) => /commander/i.test(x))) {
        const n = c?.card?.oracleCard?.name || c?.card?.name;
        if (n) commanders.push(n);
      }
    }
  }
  const colors = Array.isArray(j?.deckFormat?.colors)
    ? j.deckFormat.colors
    : Array.isArray(j?.colors)
      ? j.colors
      : [];
  const cardCount = typeof j?.size === "number" ? j.size : null;
  const thumbnail = commanders[0]
    ? `https://api.scryfall.com/cards/named?format=image&version=art_crop&fuzzy=${encodeURIComponent(commanders[0])}`
    : null;
  return {
    source: "archidekt",
    id: deckId,
    name: String(j?.name || "Untitled deck"),
    format: j?.deckFormat?.name ?? j?.format ?? null,
    author: j?.owner?.username ?? null,
    cardCount,
    colors,
    commanders,
    url: `https://archidekt.com/decks/${deckId}`,
    thumbnail,
  };
}

function parseUrl(raw: string): { source: "moxfield" | "archidekt"; id: string } | null {
  try {
    const u = new URL(raw);
    if (/(^|\.)moxfield\.com$/.test(u.hostname)) {
      const m = u.pathname.match(/^\/decks\/([\w-]+)/);
      if (m) return { source: "moxfield", id: m[1] };
    }
    if (/(^|\.)archidekt\.com$/.test(u.hostname)) {
      const m = u.pathname.match(/^\/decks\/(\d+)/);
      if (m) return { source: "archidekt", id: m[1] };
    }
  } catch (e) {
    swallow(e);
  }
  return null;
}

export default async function mtgRoutes(app: FastifyInstance, _opts: Opts) {
  const read = sharedReads(500);

  app.get("/mtg/deck", async (req, reply) => {
    const url = String((req.query as any)?.url || "")
      .trim()
      .slice(0, 500);
    if (!url) return reply.code(400).send({ ok: false, error: "missing_url" });
    const parsed = parseUrl(url);
    if (!parsed) return reply.code(400).send({ ok: false, error: "unsupported_url" });
    try {
      const deck = await read<DeckLite | null>(
        `${parsed.source}:${parsed.id}`,
        {
          freshMs: (d) => (d ? CACHE_TTL_MS : NEG_TTL_MS),
          staleMs: 7 * 24 * 3600_000,
          retryMs: RETRY_MS,
        },
        () => (parsed.source === "moxfield" ? fetchMoxfield(parsed.id) : fetchArchidekt(parsed.id)),
      );
      if (!deck) return reply.code(404).send({ ok: false, error: "not_found" });
      return reply.send({ ok: true, deck });
    } catch (e) {
      swallow(e);
      return reply.code(503).send({ ok: false, error: "unavailable" });
    }
  });
}
