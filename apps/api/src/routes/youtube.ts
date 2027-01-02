import { log } from "../lib/logger";
import type { FastifyInstance } from "fastify";
import { fetchWithTimeout } from "../lib/fetchWithTimeout";
import { BoundedMap } from "../lib/boundedMap";

export default async function youtubeRoutes(
  app: FastifyInstance,
  opts: { authFromHeader?: (h?: string) => any } = {},
) {
  // YT Data API default quota is ~100 search calls/day TOTAL. Cache aggressively,
  // rate-limit per IP, and give each member a share of the day, so one person
  // can't use up everybody's.
  const ytCache = new BoundedMap<string, { results: any[]; expiresAt: number }>(300);
  const YT_TTL = 60 * 60 * 1000;
  const MOST_A_DAY = 25;
  const asked = new BoundedMap<string, number>(5_000); // by day and member
  let usedUpOn = "";
  /** The day YouTube counts by, which starts at midnight in California. */
  const today = () => new Date(Date.now() - 8 * 60 * 60_000).toISOString().slice(0, 10);

  app.get(
    "/youtube/search",
    {
      config: { rateLimit: { max: 15, timeWindow: "1 minute" } },
    },
    async (req, reply) => {
      // The day's quota is the whole site's: a signed-in member's search only
      // (hardening 2026-12-11).
      const who = opts.authFromHeader?.((req as any).headers?.authorization);
      if (!who || who.guest)
        return reply.code(401).send({ ok: false, error: "sign_in", results: [] });
      const q = String((req.query as any).q || "")
        .trim()
        .slice(0, 100)
        .toLowerCase();
      if (!q) return reply.send({ results: [] });

      const hit = ytCache.get(q);
      if (hit && hit.expiresAt > Date.now())
        return reply.send({ results: hit.results, cached: true });

      const no = (error: string) => reply.code(503).send({ results: [], error });
      const ytKey = process.env.YOUTUBE_API_KEY;
      if (!ytKey) return no("search_unavailable");
      const day = today();
      const mine = `${day}:${who.id}`;
      const before = asked.get(mine) || 0;
      if (usedUpOn === day || before >= MOST_A_DAY) return no("used_up");
      asked.set(mine, before + 1);

      try {
        const apiUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=8&q=${encodeURIComponent(q)}&key=${ytKey}`;
        const res = await fetchWithTimeout(apiUrl);
        const data = await res.json();
        if (data.error) {
          log.error("[yt-search] API error:", data.error.message);
          // Google's own words stay in the log: they name the project and the
          // quota (fan-out audit, 2026-11-13).
          if (/quota/i.test(String(data.error.errors?.[0]?.reason || ""))) usedUpOn = day;
          return no(usedUpOn === day ? "used_up" : "search_unavailable");
        }
        const results = (data.items || []).map((item: any) => ({
          videoId: item.id?.videoId,
          title: item.snippet?.title,
          channel: item.snippet?.channelTitle,
          thumbnail:
            item.snippet?.thumbnails?.medium?.url || item.snippet?.thumbnails?.default?.url,
          publishedAt: item.snippet?.publishedAt,
        }));
        ytCache.set(q, { results, expiresAt: Date.now() + YT_TTL });
        return reply.send({ results });
      } catch (e: any) {
        log.error("[yt-search]", e);
        return reply.code(500).send({ results: [], error: "Search failed" });
      }
    },
  );
}
