// A firm's public page on Reply All (lib/floorPage.ts; James 2026-12-15).
//
// - GET  /floors/:id/page/public   anyone: the page, when it's on
// - GET  /office/pages             anyone: the pages that are on (the sitemap)
// - GET  /floors/:id/page          the owner: the page as written;
//                                  someone the firm confirmed: their own part
// - POST /floors/:id/page          the owner: write it, turn it on or off
// - POST /floors/:id/page/me       the person themselves: on it, or off it
import type { FastifyInstance } from "fastify";
import { readAff } from "../lib/floorAffiliation";
import { floorCal, readCal } from "../lib/floorCalendar";
import {
  PLACES,
  editPage,
  mayHavePage,
  pageOf,
  peopleListed,
  readPages,
  shownPeople,
  worksThere,
  writePages,
} from "../lib/floorPage";
import { prisma } from "../lib/prisma";
import { proOf } from "../lib/proProfile";

type Opts = { authFromHeader: (h?: string) => any };

export default async function floorPageRoutes(app: FastifyInstance, opts: Opts) {
  const missing = { ok: false, error: "not_found" };
  const idOf = (req: any) => String(req.params?.id || "").slice(0, 64);
  const member = (req: any) => {
    const u = opts.authFromHeader(req.headers?.authorization);
    return u && !u.guest && !u.isGuest ? u : null;
  };
  const floorOf = async (id: string) => {
    const may = mayHavePage(id);
    if (!may) return null;
    const l = await prisma.lobby.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        ownerId: true,
        deletedAt: true,
        logoUrl: true,
        bannerUrl: true,
        accentColor: true,
      },
    });
    return l && !l.deletedAt ? { ...l, demo: may.demo } : null;
  };

  app.get(
    "/floors/:id/page/public",
    { config: { rateLimit: { max: 240, timeWindow: "1 minute" } } },
    async (req, reply) => {
      reply.header("Cache-Control", "no-store");
      const id = idOf(req);
      const page = pageOf(readPages(), id);
      const f = page.on ? await floorOf(id) : null;
      if (!f) return reply.code(404).send(missing);
      const ids = shownPeople(readAff(), id, page, f.ownerId);
      const rows = ids.length
        ? await prisma.user.findMany({
            where: { id: { in: ids }, isGuest: false, banned: false, deletedAt: null },
            select: { id: true, name: true, avatar: true, proTitle: true, proLink: true },
          })
        : [];
      const byId = new Map(rows.map((r) => [r.id, r]));
      return reply.send({
        ok: true,
        page: {
          id: f.id,
          name: f.name,
          demo: f.demo,
          logoUrl: f.logoUrl || null,
          bannerUrl: f.bannerUrl || null,
          accent: f.accentColor || null,
          about: page.about,
          services: page.services,
          places: page.places.map((p) => PLACES[p]).filter(Boolean),
          town: page.town,
          website: page.website,
          phone: page.phone,
          email: page.email,
          booking: floorCal(readCal(), f.id, f.name).open,
          // The card they wrote, and nothing that finds their account.
          people: ids
            .map((uid) => byId.get(uid))
            .filter((r) => !!r)
            .map((r) => ({
              name: r.name,
              avatar: r.avatar || null,
              title: r.proTitle || "",
              designations: proOf(r.id).designations,
              link: r.proLink || "",
            })),
          updatedAt: page.updatedAt,
        },
      });
    },
  );

  app.get("/office/pages", async (_req, reply) => {
    const on = Object.entries(readPages().floors).filter(
      ([id, p]) => p.on && mayHavePage(id)?.demo === false,
    );
    const live = on.length
      ? await prisma.lobby.findMany({
          where: { id: { in: on.map(([id]) => id) }, deletedAt: null },
          select: { id: true },
        })
      : [];
    const there = new Set(live.map((l) => l.id));
    return reply.send({
      ok: true,
      pages: on.filter(([id]) => there.has(id)).map(([id, p]) => ({ id, at: p.updatedAt })),
    });
  });

  app.get("/floors/:id/page", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const u = member(req);
    const f = u ? await floorOf(idOf(req)) : null;
    const aff = readAff();
    if (!u || !f || !worksThere(aff, f.id, u.id, f.ownerId)) return reply.code(404).send(missing);
    const { people: _p, ...page } = pageOf(readPages(), f.id);
    const shown = shownPeople(aff, f.id, pageOf(readPages(), f.id), f.ownerId);
    const owner = u.id === f.ownerId;
    return reply.send({
      ok: true,
      owner,
      on: page.on,
      listing: peopleListed(),
      me: shown.includes(u.id),
      ...(owner
        ? {
            page,
            people: shown.length,
            places: Object.entries(PLACES),
            booking: floorCal(readCal(), f.id, f.name).open,
          }
        : {}),
    });
  });

  app.post(
    "/floors/:id/page",
    { config: { rateLimit: { max: 60, timeWindow: "10 minutes" } } },
    async (req, reply) => {
      const u = member(req);
      const f = u ? await floorOf(idOf(req)) : null;
      if (!u || !f || u.id !== f.ownerId) return reply.code(404).send(missing);
      const store = readPages();
      const r = editPage(pageOf(store, f.id), (req.body || {}) as Record<string, unknown>);
      if (!r.ok) return reply.code(400).send({ ok: false, error: "form", message: r.message });
      store.floors[f.id] = r.page;
      writePages(store);
      const { people: _p, ...page } = r.page;
      return reply.send({ ok: true, on: page.on, page });
    },
  );

  app.post(
    "/floors/:id/page/me",
    { config: { rateLimit: { max: 30, timeWindow: "10 minutes" } } },
    async (req, reply) => {
      const u = member(req);
      const f = u ? await floorOf(idOf(req)) : null;
      const on = (req.body as any)?.on;
      if (!u || !f || typeof on !== "boolean") return reply.code(404).send(missing);
      // Anyone may take themselves off; only someone who works there goes on.
      if (on && !(peopleListed() && worksThere(readAff(), f.id, u.id, f.ownerId)))
        return reply.code(404).send(missing);
      const store = readPages();
      const page = pageOf(store, f.id);
      if (on) page.people[u.id] = new Date().toISOString();
      else delete page.people[u.id];
      store.floors[f.id] = page;
      writePages(store);
      return reply.send({ ok: true, me: on });
    },
  );
}
