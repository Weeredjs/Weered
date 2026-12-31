import { log } from "../lib/logger";
import type { FastifyInstance } from "fastify";
import { fetchWithTimeout } from "../lib/fetchWithTimeout";
import { listLimit } from "../lib/listLimit";
import { sharedReads } from "../lib/sharedRead";

async function getJson(url: string): Promise<any> {
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error(`espn answered ${res.status}`);
  return res.json();
}

export default async function pgaRoutes(app: FastifyInstance) {
  const ESPN_PGA = "https://site.api.espn.com/apis/site/v2/sports/golf/pga";
  // Each of these went to ESPN for every visitor (hardening 2026-12-22). The
  // leaderboard and the field are the same reply.
  const read = sharedReads(60);
  const scoreboard = () =>
    read("scoreboard", { freshMs: 60_000, behindMs: 5 * 60_000, staleMs: 30 * 60_000 }, () =>
      getJson(`${ESPN_PGA}/scoreboard`),
    );

  app.get("/pga/leaderboard", async (req, reply) => {
    try {
      const data = await scoreboard();
      const event = data?.events?.[0];
      if (!event) return reply.send({ ok: true, event: null, players: [] });

      const comp = event.competitions?.[0];
      const broadcasts = (comp?.broadcasts || []).flatMap((b: any) => b.names || []);
      const players = (comp?.competitors || []).map((c: any, i: number) => ({
        position: i + 1,
        name: c.athlete?.displayName || "Unknown",
        country: c.athlete?.flag?.alt || "",
        score: c.score || "E",
        rounds: (c.linescores || []).map((l: any) => l.value),
        today: c.linescores?.length ? c.linescores[c.linescores.length - 1]?.value : null,
        todayDisplay: c.linescores?.length
          ? c.linescores[c.linescores.length - 1]?.displayValue
          : null,
        thru: c.status?.thru || c.status?.displayValue || "",
        status: c.status?.type?.description || "",
        holeByHole: c.linescores?.length
          ? (c.linescores[c.linescores.length - 1]?.linescores || []).map((h: any, hi: number) => ({
              hole: hi + 1,
              score: h.value,
              display: h.displayValue,
              toPar: h.scoreType?.displayValue || "E",
            }))
          : [],
      }));

      return reply.send({
        ok: true,
        event: {
          name: event.name || event.shortName,
          date: event.date,
          status: event.status?.type?.description || "",
          round: event.status?.period || null,
          venue: comp?.venue?.fullName || "",
          location: event.location || "",
          purse: event.purse || event.displayPurse || null,
          broadcasts,
        },
        players,
      });
    } catch (e) {
      log.error("[pga leaderboard]", e);
      return reply.send({ ok: true, event: null, players: [], error: "fetch_failed" });
    }
  });

  app.get("/pga/news", async (req, reply) => {
    try {
      const limit = listLimit((req as any).query?.limit, 15, 30);
      const data = await read(
        `news:${limit}`,
        { freshMs: 10 * 60_000, behindMs: 3600_000, staleMs: 24 * 3600_000 },
        () => getJson(`${ESPN_PGA}/news?limit=${limit}`),
      );
      const articles = (data?.articles || []).map((a: any) => ({
        headline: a.headline,
        description: a.description || "",
        published: a.published,
        image: a.images?.[0]?.url || "",
        link: a.links?.web?.href || a.links?.api?.href || "",
        premium: a.premium || false,
      }));
      return reply.send({ ok: true, articles });
    } catch (e) {
      log.error("[pga news]", e);
      return reply.send({ ok: true, articles: [], error: "fetch_failed" });
    }
  });

  app.get("/pga/schedule", async (req, reply) => {
    try {
      const year = new Date().getFullYear();
      const calData = await read(
        `calendar:${year}`,
        { freshMs: 3600_000, behindMs: 24 * 3600_000, staleMs: 7 * 24 * 3600_000 },
        () => getJson(`${ESPN_PGA}/calendar?dates=${year}`),
      );

      let events: any[] = [];
      if (calData?.events) {
        events = calData.events;
      } else if (calData?.leagues?.[0]?.calendar) {
        const cal = calData.leagues[0].calendar;
        events = (Array.isArray(cal) ? cal : [])
          .flatMap((c: any) => c.entries || [c])
          .filter((e: any) => e.label || e.detail);
      }

      const schedule = events.slice(0, 30).map((e: any) => ({
        name: e.label || e.name || e.alternateLabel || "",
        startDate: e.startDate || e.date || "",
        endDate: e.endDate || "",
        detail: e.detail || "",
        value: e.value || "",
      }));

      return reply.send({ ok: true, schedule });
    } catch (e) {
      log.error("[pga schedule]", e);
      return reply.send({ ok: true, schedule: [], error: "fetch_failed" });
    }
  });

  app.get("/pga/field", async (req, reply) => {
    try {
      const data = await scoreboard();
      const event = data?.events?.[0];
      if (!event) return reply.send({ ok: true, event: null, field: [] });

      const comp = event.competitions?.[0];
      const field = (comp?.competitors || []).map((c: any, i: number) => ({
        position: i + 1,
        name: c.athlete?.displayName || "Unknown",
        id: c.athlete?.id,
        country: c.athlete?.flag?.alt || "",
        score: c.score || "E",
        today: c.linescores?.length ? c.linescores[c.linescores.length - 1]?.value : null,
        rounds: (c.linescores || []).map((l: any) => l.value),
        thru: c.status?.thru || c.status?.displayValue || "",
        status: c.status?.type?.description || "",
        roundScores: (c.linescores || []).map((l: any, ri: number) => ({
          round: ri + 1,
          score: l.value,
        })),
      }));

      return reply.send({
        ok: true,
        event: {
          name: event.name,
          status: event.status?.type?.description,
          round: event.status?.period,
        },
        field,
      });
    } catch (e) {
      log.error("[pga field]", e);
      return reply.send({ ok: true, event: null, field: [], error: "fetch_failed" });
    }
  });
}
