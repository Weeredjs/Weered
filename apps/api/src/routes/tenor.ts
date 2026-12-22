import type { FastifyInstance } from "fastify";
import { fetchWithTimeout } from "../lib/fetchWithTimeout";
import { sharedReads } from "../lib/sharedRead";

export default async function tenorRoutes(app: FastifyInstance) {
  const GIPHY_KEY = process.env.GIPHY_API_KEY || "";
  const read = sharedReads(200);

  async function giphyFetch(endpoint: "trending" | "search", params: Record<string, string>) {
    if (!GIPHY_KEY) return { data: [] };
    const qs = new URLSearchParams({
      api_key: GIPHY_KEY,
      limit: "20",
      rating: "pg-13",
      ...params,
    }).toString();
    // "Slow down" isn't a list of GIFs: it was kept for ten minutes, and the
    // picker was empty for everyone (hardening 2026-12-22).
    return read<any>(
      `${endpoint}?${JSON.stringify(params)}`,
      {
        freshMs: 10 * 60_000,
        behindMs: 3600_000,
        staleMs: 24 * 3600_000,
        good: (j) => Array.isArray(j?.data) && (endpoint === "search" || j.data.length > 0),
      },
      async () => {
        const res = await fetchWithTimeout(`https://api.giphy.com/v1/gifs/${endpoint}?${qs}`);
        if (!res.ok) throw new Error(`giphy answered ${res.status}`);
        return res.json();
      },
    ).catch(() => ({ data: [] }));
  }

  function normalizeGiphy(items: any[]) {
    return items.map((g: any) => {
      const tiny =
        g.images?.fixed_width_small || g.images?.fixed_height_small || g.images?.preview_gif;
      const full = g.images?.original || g.images?.fixed_height || tiny;
      return {
        id: g.id,
        media_formats: {
          tinygif: {
            url: tiny?.url,
            dims: [Number(tiny?.width) || 200, Number(tiny?.height) || 200],
          },
          gif: { url: full?.url },
        },
      };
    });
  }

  app.get("/tenor/featured", async (_req, reply) => {
    const data = await giphyFetch("trending", {});
    return reply.send({ ok: true, results: normalizeGiphy(data.data || []) });
  });

  app.get(
    "/tenor/search",
    {
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
    },
    async (req, reply) => {
      const q = String((req as any).query?.q || "")
        .trim()
        .toLowerCase()
        .slice(0, 60);
      if (!q) return reply.send({ ok: true, results: [] });
      const data = await giphyFetch("search", { q });
      return reply.send({ ok: true, results: normalizeGiphy(data.data || []) });
    },
  );
}
