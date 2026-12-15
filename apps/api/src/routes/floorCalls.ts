// "I'd like a call" on a Reply All floor (lib/floorCalls.ts; James 2026-12-15).
//
// - GET    /floors/:id/calls/offer?room=  a guest of this floor: is it offered here?
// - POST   /floors/:id/calls              a guest of this floor asks
// - GET    /floors/:id/calls              the floor's owner or admin: the list
// - POST   /floors/:id/calls/offer        host: offer it in a room, or stop
// - POST   /floors/:id/calls/:cid         host: called, or not yet
// - DELETE /floors/:id/calls/:cid         host: take it off for good
//
// Nobody but the owner and admins is ever told who asked, or how many have.
import type { FastifyInstance } from "fastify";
import { askForCall, callsOf, offeredIn, readCalls, writeCalls } from "../lib/floorCalls";
import { isOfficeFloor } from "../lib/officeFloors";
import { prisma } from "../lib/prisma";

type Person = { id: string; guest?: boolean; scope?: { lobby?: string } };
type Opts = { authFromHeader: (h?: string) => Person | null };

const SAY: Record<string, string> = {
  name_required: "Add your name.",
  reach_required: "Add a phone number or an email address they can reach you at.",
  about_required: "Pick what it's about.",
  full: "This didn't go through. Tell them in the room and they'll take it down.",
  not_offered: "They've stopped taking these here. Tell them in the room.",
};

export default async function floorCallsRoutes(app: FastifyInstance, opts: Opts) {
  const idOf = (req: any) => String(req.params?.id || "").slice(0, 64);
  const who = (req: any) => opts.authFromHeader(req.headers?.authorization);
  const missing = { ok: false, error: "not_found" };

  /** The floor, when this person runs it: its owner or an admin. */
  async function hosted(req: any): Promise<string | null> {
    const u = who(req);
    const id = idOf(req);
    if (!u || u.guest || !isOfficeFloor(id)) return null;
    const l = await prisma.lobby.findUnique({
      where: { id },
      select: { ownerId: true, deletedAt: true },
    });
    if (!l || l.deletedAt) return null;
    if (l.ownerId === u.id) return id;
    const m = await prisma.lobbyMember.findUnique({
      where: { lobbyId_userId: { lobbyId: id, userId: u.id } },
      select: { roleLevel: true },
    });
    return (m?.roleLevel ?? 0) >= 4 ? id : null;
  }
  /** The guest, when their pass is for this floor. */
  function guestOf(req: any): Person | null {
    const u = who(req);
    const id = idOf(req);
    return u?.guest && u.scope?.lobby === id && isOfficeFloor(id) ? u : null;
  }
  const listed = (id: string, c = readCalls()) => {
    const f = callsOf(c, id);
    return {
      ok: true,
      offers: Object.keys(f.offers),
      // Still to call first, newest first. The guest's own id stays here.
      calls: [...f.asks]
        .sort((a, b) => Number(!!a.doneAt) - Number(!!b.doneAt) || b.at.localeCompare(a.at))
        .map(({ by: _by, ...a }) => a),
    };
  };

  app.get("/floors/:id/calls/offer", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const u = guestOf(req);
    if (!u) return reply.send({ ok: true, on: false });
    const f = callsOf(readCalls(), idOf(req));
    return reply.send({
      ok: true,
      on: offeredIn(f, String((req.query as any)?.room || "")),
      asked: f.asks.some((a) => a.by === u.id && !a.doneAt),
    });
  });

  app.post(
    "/floors/:id/calls",
    // A whole office can be behind one address.
    { config: { rateLimit: { max: 120, timeWindow: "1 hour" } } },
    async (req, reply) => {
      const u = guestOf(req);
      if (!u) return reply.code(403).send({ ok: false, error: "guests_only" });
      const b = (req.body || {}) as Record<string, unknown>;
      const room = String(b.room || "");
      const c = readCalls();
      const f = callsOf(c, idOf(req));
      if (!offeredIn(f, room))
        return reply.code(409).send({ ok: false, error: "not_offered", message: SAY.not_offered });
      const r = askForCall(f, { by: u.id, name: b.name, reach: b.reach, about: b.about, room });
      if (!r.ok) return reply.code(400).send({ ...r, message: SAY[r.error] });
      writeCalls(c);
      return reply.send({ ok: true });
    },
  );

  app.get("/floors/:id/calls", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const id = await hosted(req);
    return id ? reply.send(listed(id)) : reply.code(404).send(missing);
  });

  app.post("/floors/:id/calls/offer", async (req, reply) => {
    const id = await hosted(req);
    if (!id) return reply.code(404).send(missing);
    const b = (req.body || {}) as Record<string, unknown>;
    const room = String(b.room || "");
    const r = await prisma.room.findUnique({ where: { id: room }, select: { lobbyId: true } });
    if (r?.lobbyId !== id || typeof b.on !== "boolean")
      return reply.code(400).send({ ok: false, error: "bad_request" });
    const c = readCalls();
    const f = callsOf(c, id);
    if (b.on) f.offers[room] = new Date().toISOString();
    else delete f.offers[room];
    writeCalls(c);
    return reply.send(listed(id, c));
  });

  app.post("/floors/:id/calls/:cid", async (req, reply) => {
    const id = await hosted(req);
    const done = (req.body as any)?.done;
    if (!id) return reply.code(404).send(missing);
    if (typeof done !== "boolean") return reply.code(400).send({ ok: false, error: "bad_request" });
    const c = readCalls();
    const a = callsOf(c, id).asks.find((x) => x.id === String((req.params as any).cid));
    if (!a) return reply.code(404).send(missing);
    if (done) a.doneAt = new Date().toISOString();
    else delete a.doneAt;
    writeCalls(c);
    return reply.send(listed(id, c));
  });

  app.delete("/floors/:id/calls/:cid", async (req, reply) => {
    const id = await hosted(req);
    if (!id) return reply.code(404).send(missing);
    const c = readCalls();
    const f = callsOf(c, id);
    const keep = f.asks.filter((x) => x.id !== String((req.params as any).cid));
    if (keep.length === f.asks.length) return reply.code(404).send(missing);
    f.asks = keep;
    writeCalls(c);
    return reply.send(listed(id, c));
  });
}
