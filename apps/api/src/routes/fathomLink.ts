// Reply All ↔ Fathom routes (lib/fathomLink.ts, lib/fathomRooms.ts).
//
//   GET  /fathom/link?next=        a member starts a link: off to Fathom's sign-in
//   GET  /fathom/callback          Fathom sends them back (/api/fathom/callback)
//   GET  /fathom/me                linked or not, and to what (never a token)
//   POST /fathom/unlink            forget the link here
//   GET  /fathom/cases?q=          the member's Fathom cases
//   GET  /fathom/room?roomId=      the case open in a room, for someone in it
//   POST /fathom/room/open         a floor's host opens a case in a room
//   POST /fathom/room/close        and closes it
//   POST /fathom/room/view         a fresh single-use view for someone in it
//   POST /fathom/room/show         the case's team shows the client deck to someone
//                                  who walked in after it was opened, or not now
//   POST /fathom/room/email        the client email, drafted by Fathom, to people here
//                                  and any others; it lands as a draft, never sent
//   GET  /fathom/room/pulse        who's on the case and what was done lately, for
//                                  someone here linked to the case's workspace
//
// The two room reads are on the guest allowlist: the client in the room is a
// guest. Everything else is for signed-in members.
import type { FastifyInstance } from "fastify";
import { fathomAllowed, readAff } from "../lib/floorAffiliation";
import { verifiedEmailOf } from "./floorAffiliation";
import { readCookie } from "../lib/authCookie";
import crypto from "node:crypto";
import { BoundedMap } from "../lib/boundedMap";
import { prisma } from "../lib/prisma";
import { log } from "../lib/logger";
import {
  authorizeUrl,
  checkedLink,
  completeLink,
  dropLink,
  fathomCall,
  fathomLinkOn,
  linkOf,
  pkcePair,
  publicLink,
  FATHOM_ORIGIN,
} from "../lib/fathomLink";
import {
  answerFor,
  caseFrame,
  maySee,
  presentIds,
  roomCase,
  setRoomCase,
  teamAllowed,
} from "../lib/fathomRooms";
import { rooms } from "../lib/roomState";
import { isOfficeFloor } from "../lib/officeFloors";
import { fathomOffOn } from "../lib/officeTenants";
import { lobbyLevelOf } from "../lib/lobbyAccess";

type Opts = {
  authFromHeader: (h?: string) => { id: string; name?: string; guest?: boolean } | null;
};

// Fathom's registered return addresses, exactly (Fathom Build 4d8a1e66).
// A local filming copy names its own (FATHOM_RETURN_ORIGINS, comma list).
const ORIGINS = String(process.env.FATHOM_RETURN_ORIGINS || "")
  .split(",")
  .map((x) => x.trim())
  .filter((x) => /^https?:\/\/[A-Za-z0-9.-]+(:\d+)?$/.test(x)).length
  ? String(process.env.FATHOM_RETURN_ORIGINS)
      .split(",")
      .map((x) => x.trim())
      .filter((x) => /^https?:\/\/[A-Za-z0-9.-]+(:\d+)?$/.test(x))
  : ["https://replyall.group", "https://office.eastcoastemployeebenefits.com"];
const hostOf = (o: string) => new URL(o).hostname;
function originOf(req: any): string {
  const h = String(req.headers["x-forwarded-host"] || req.headers.host || "")
    .split(",")[0]
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, "")
    .replace(/^www\./, "");
  return ORIGINS.find((o) => hostOf(o) === h) || ORIGINS[0];
}
const callbackOf = (origin: string) => `${origin}/api/fathom/callback`;
const LINK_COOKIE = "ra_fathom_link";
/** Where to land: a path on the same host, nothing else. */
export function safeNext(v: unknown): string {
  const s = String(v || "");
  return /^\/(?!\/)[A-Za-z0-9/_\-?=&.%]{0,300}$/.test(s) ? s : "/lobby/commons";
}
const withParam = (path: string, k: string, v: string) =>
  `${path}${path.includes("?") ? "&" : "?"}${k}=${encodeURIComponent(v)}`;

/** The host's floor role needed to open a case in a room: a floor admin. */
export const HOST_LEVEL = 3;

type Pending = { userId: string; verifier: string; origin: string; next: string; at: number };

/** The room is this member's own (their office, or a room they made). */
async function ownsRoom(userId: string, roomId: string): Promise<boolean> {
  const r = await prisma.room
    .findUnique({ where: { id: roomId }, select: { ownerId: true } })
    .catch(() => null);
  return !!r?.ownerId && r.ownerId === userId;
}

export default async function fathomLinkRoutes(app: FastifyInstance, opts: Opts) {
  const pending = new BoundedMap<string, Pending>(5000);
  const member = (req: any) => {
    const u = opts.authFromHeader(req.headers.authorization);
    return u && !(u as any).guest && !(u as any).isGuest ? u : null;
  };
  const anyone = (req: any) => opts.authFromHeader(req.headers.authorization);

  app.get(
    "/fathom/link",
    { config: { rateLimit: { max: 20, timeWindow: "10 minutes" } } },
    async (req, reply) => {
      const origin = originOf(req);
      const next = safeNext((req.query as any)?.next);
      const u = member(req);
      if (!u)
        return reply.redirect(`${origin}/login?lobby=commons&next=${encodeURIComponent(next)}`);
      if (!fathomLinkOn()) return reply.redirect(withParam(next, "fathom", "off"));
      const { verifier, challenge } = pkcePair();
      const state = crypto.randomBytes(24).toString("base64url");
      pending.set(state, { userId: u.id, verifier, origin, next, at: Date.now() });
      // The state is this browser's too: with Approve skipped, a link started
      // here can't be finished in someone else's browser (Fathom Build 12-06).
      reply.header(
        "Set-Cookie",
        `${LINK_COOKIE}=${state}; HttpOnly; Secure; SameSite=Lax; Path=/api/fathom; Max-Age=600`,
      );
      const loginHint = await verifiedEmailOf(u.id).catch(() => null);
      return reply.redirect(
        authorizeUrl({ redirectUri: callbackOf(origin), challenge, state, loginHint }),
      );
    },
  );

  app.get(
    "/fathom/callback",
    { config: { rateLimit: { max: 30, timeWindow: "10 minutes" } } },
    async (req, reply) => {
      const q = (req.query || {}) as Record<string, string>;
      // Only the browser that started it (its cookie holds the state).
      const mine = readCookie(req, LINK_COOKIE) === String(q.state || "");
      reply.header(
        "Set-Cookie",
        `${LINK_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/api/fathom; Max-Age=0`,
      );
      const p = mine ? pending.get(String(q.state || "")) : undefined;
      if (p) pending.delete(String(q.state || ""));
      const origin = p?.origin || originOf(req);
      const back = (outcome: string) =>
        reply.redirect(`${origin}${withParam(p?.next || "/lobby/commons", "fathom", outcome)}`);
      if (!p || Date.now() - p.at > 10 * 60_000) return back("expired");
      if (q.error) return back(q.error === "access_denied" ? "declined" : "failed");
      if (q.iss && q.iss !== FATHOM_ORIGIN) return back("failed");
      // The member who started it, on this browser.
      const u = member(req);
      if (!u || u.id !== p.userId) return back("failed");
      const done = await completeLink(p.userId, {
        code: String(q.code || ""),
        redirectUri: callbackOf(p.origin),
        verifier: p.verifier,
      });
      if (!done.ok) {
        log.warn("[fathom] link not made", { reason: done.reason });
        return back(
          done.reason === "contributor" || done.reason === "subscriber"
            ? "not_subscriber"
            : "failed",
        );
      }
      log.info("[fathom] linked", { tenant: done.link.tenantId });
      return back("linked");
    },
  );

  app.get("/fathom/me", async (req, reply) => {
    const u = member(req);
    if (!u) return reply.send({ ok: true, on: fathomLinkOn(), linked: false });
    return reply.send({
      ok: true,
      on: fathomLinkOn(),
      origin: FATHOM_ORIGIN,
      ...publicLink(await checkedLink(u.id)),
    });
  });

  app.post("/fathom/unlink", async (req, reply) => {
    const u = member(req);
    if (!u) return reply.code(401).send({ ok: false, error: "sign_in" });
    dropLink(u.id);
    return reply.send({ ok: true, linked: false });
  });

  app.get(
    "/fathom/cases",
    { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const u = member(req);
      if (!u) return reply.code(401).send({ ok: false, error: "sign_in" });
      if (!linkOf(u.id)) return reply.code(409).send({ ok: false, error: "not_linked" });
      const q = String((req.query as any)?.q || "").slice(0, 80);
      const r = await fathomCall(
        u.id,
        `/api/replyall/cases?limit=50${q ? `&q=${encodeURIComponent(q)}` : ""}`,
      );
      if (r.status === 401) return reply.code(409).send({ ok: false, error: "not_linked" });
      if (r.status !== 200) return reply.code(502).send({ ok: false, error: "fathom" });
      return reply.send({ ok: true, cases: Array.isArray(r.json?.cases) ? r.json.cases : [] });
    },
  );

  /** The room, when the asker is in it. */
  const roomWith = (roomId: string, userId: string) => {
    const room: any = rooms.get(roomId);
    return room && room.users?.has(userId) ? room : null;
  };

  app.get("/fathom/room", async (req, reply) => {
    const u = anyone(req);
    const roomId = String((req.query as any)?.roomId || "").slice(0, 80);
    // A floor without Fathom says so, and its rooms show no Fathom at all.
    const lobbyId = (rooms.get(roomId) as any)?.lobbyId;
    if (fathomOffOn(lobbyId)) return reply.send({ ...caseFrame(roomId, null, ""), off: true });
    if (!u || !roomWith(roomId, u.id)) return reply.send(caseFrame(roomId, null, ""));
    return reply.send(caseFrame(roomId, roomCase(roomId), u.id));
  });

  app.post(
    "/fathom/room/open",
    { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const u = member(req);
      if (!u) return reply.code(401).send({ ok: false, error: "sign_in" });
      const b = ((req as any).body || {}) as Record<string, unknown>;
      const roomId = String(b.roomId || "").slice(0, 80);
      const caseId = String(b.caseId || "").slice(0, 64);
      const audience = b.audience === "client" ? "client" : "team";
      const room = roomWith(roomId, u.id);
      if (!room)
        return reply
          .code(403)
          .send({ ok: false, error: "not_here", message: "Be in the room first." });
      if (!room.lobbyId || !isOfficeFloor(room.lobbyId))
        return reply
          .code(403)
          .send({ ok: false, error: "not_a_floor", message: "Cases open on Reply All's floors." });
      if (fathomOffOn(room.lobbyId))
        return reply
          .code(403)
          .send({ ok: false, error: "no_fathom", message: "Fathom isn't on this floor." });
      // The floor's admins, and a room's own owner: your office is yours
      // (James 2026-12-06: "It won't let me pull up a case in my own room").
      if (!(await ownsRoom(u.id, roomId)) && (await lobbyLevelOf(u.id, room.lobbyId)) < HOST_LEVEL)
        return reply.code(403).send({
          ok: false,
          error: "role",
          message: "Only the room's owner and the floor's admins open cases.",
        });
      // Fathom is the firm's to give, person by person (James 2026-12-05: "Only
      // approved users get access to the fathom subscription").
      const floorOwner = await prisma.lobby
        .findUnique({ where: { id: room.lobbyId }, select: { ownerId: true } })
        .then((l) => l?.ownerId === u.id)
        .catch(() => false);
      if (!fathomAllowed(readAff(), room.lobbyId, u.id, floorOwner))
        return reply.code(403).send({
          ok: false,
          error: "no_fathom_seat",
          message: "The floor's owner hasn't turned Fathom on for you yet.",
        });
      const link = await checkedLink(u.id);
      if (!link)
        return reply
          .code(409)
          .send({ ok: false, error: "not_linked", message: "Link your Fathom desk first." });
      if (audience === "client" && !link.canHostClients)
        return reply.code(403).send({
          ok: false,
          error: "role",
          message: "Your Fathom login can't show clients a deck.",
        });
      const r = await fathomCall(u.id, `/api/replyall/cases?limit=100`);
      if (r.status !== 200)
        return reply.code(502).send({
          ok: false,
          error: "fathom",
          message: "Fathom isn't answering just now. Try again in a minute.",
        });
      const found = (Array.isArray(r.json?.cases) ? r.json.cases : []).find(
        (c: any) => c?.caseId === caseId,
      );
      if (!found)
        return reply
          .code(404)
          .send({ ok: false, error: "case", message: "That case isn't on your desk." });
      if (audience === "client" && !found.clientDeck)
        return reply.code(409).send({
          ok: false,
          error: "no_client_deck",
          message: "That case has no client deck yet.",
        });
      setRoomCase(roomId, {
        caseId,
        client: String(found.client || "Case").slice(0, 120),
        audience,
        hostId: u.id,
        hostName: String(u.name || link.name || "The host").slice(0, 60),
        tenantId: link.tenantId,
        at: Date.now(),
        paused: false,
      });
      return reply.send({ ok: true, ...caseFrame(roomId, roomCase(roomId), u.id) });
    },
  );

  app.post("/fathom/room/show", async (req, reply) => {
    const u = member(req);
    if (!u) return reply.code(401).send({ ok: false, error: "sign_in" });
    const b = ((req as any).body || {}) as Record<string, unknown>;
    const roomId = String(b.roomId || "").slice(0, 80);
    const userId = String(b.userId || "").slice(0, 80);
    const room = roomWith(roomId, u.id);
    if (!room?.users.has(userId) || !answerFor(roomId, u.id, userId, b.yes === true))
      return reply.code(403).send({ ok: false, error: "role" });
    return reply.send({ ok: true });
  });

  app.post("/fathom/room/close", async (req, reply) => {
    const u = member(req);
    if (!u) return reply.code(401).send({ ok: false, error: "sign_in" });
    const roomId = String(((req as any).body || {}).roomId || "").slice(0, 80);
    const room = roomWith(roomId, u.id);
    const c = roomCase(roomId);
    if (!room || !c) return reply.send({ ok: true });
    if (
      c.hostId !== u.id &&
      !(await ownsRoom(u.id, roomId)) &&
      (await lobbyLevelOf(u.id, room.lobbyId)) < HOST_LEVEL
    )
      return reply.code(403).send({ ok: false, error: "role" });
    setRoomCase(roomId, null);
    return reply.send({ ok: true });
  });

  // The duplicate-work answer (James 2026-12-05): who has the case open in
  // Fathom, and what was done on it lately. Read with the viewer's own link, so
  // only someone in the case's workspace ever sees it; never the client.
  app.get(
    "/fathom/room/pulse",
    { config: { rateLimit: { max: 40, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const u = member(req);
      const roomId = String((req.query as any)?.roomId || "").slice(0, 80);
      const c = roomCase(roomId);
      const room = u ? roomWith(roomId, u.id) : null;
      if (!u || !c || !room) return reply.send({ ok: true, shown: false });
      const link = linkOf(u.id);
      if (!link || link.tenantId !== c.tenantId) return reply.send({ ok: true, shown: false });
      // The people here, for the email's "to": names only; a guest has no address.
      const people: { id: string; name: string; guest: boolean }[] = [];
      for (const [id, x] of room.users as Map<string, any>)
        if (id !== "operator" && id !== u.id)
          people.push({
            id,
            name: String(x?.name || "Someone").slice(0, 60),
            guest: !!(x?.guest || x?.isGuest || id.startsWith("guest")),
          });
      const id = encodeURIComponent(c.caseId);
      const [act, pres] = await Promise.all([
        fathomCall(u.id, `/api/replyall/cases/${id}/activity?limit=12`),
        fathomCall(u.id, `/api/replyall/cases/${id}/presence`),
      ]);
      return reply.send({
        ok: true,
        shown: true,
        items:
          act.status === 200 && Array.isArray(act.json?.items) ? act.json.items.slice(0, 12) : [],
        here:
          pres.status === 200 && Array.isArray(pres.json?.here) ? pres.json.here.slice(0, 20) : [],
        people: people.slice(0, 30),
      });
    },
  );

  // The client email from the room (James 2026-12-05): Fathom writes it, as its
  // composer's Mail to client does, to the people chosen here (those in the room
  // by name, their addresses looked up here) and any typed in. The broker gets
  // a draft (.eml) to send from their own mail; nothing is sent.
  app.post(
    "/fathom/room/email",
    { config: { rateLimit: { max: 20, timeWindow: "10 minutes" } } },
    async (req, reply) => {
      const u = member(req);
      const b = ((req as any).body || {}) as Record<string, unknown>;
      const roomId = String(b.roomId || "").slice(0, 80);
      const c = roomCase(roomId);
      const room = u ? roomWith(roomId, u.id) : null;
      if (!u || !c || !room) return reply.code(404).send({ ok: false, error: "closed" });
      const link = linkOf(u.id);
      if (!link || link.tenantId !== c.tenantId)
        return reply.code(403).send({
          ok: false,
          error: "workspace",
          message: "Only the case's own team drafts its email.",
        });
      const EMAIL = /^[^\s@<>",;]{1,64}@[^\s@<>",;]{1,190}\.[A-Za-z]{2,24}$/;
      const pick = (v: unknown) => (Array.isArray(v) ? v.slice(0, 20) : []);
      // People in the room, by id: their addresses from their accounts.
      const ids = pick(b.people)
        .map((x) => String(x || ""))
        .filter((id) => room.users.has(id));
      const users = ids.length
        ? await prisma.user.findMany({
            where: { id: { in: ids } },
            select: { name: true, email: true },
          })
        : [];
      const to = [
        ...users
          .filter((x: any) => x.email && EMAIL.test(x.email))
          .map((x: any) => ({ name: x.name || undefined, email: x.email })),
        ...pick(b.to)
          .map((x: any) => ({
            name: x?.name ? String(x.name).slice(0, 80) : undefined,
            email: String(x?.email || "").trim(),
          }))
          .filter((x) => EMAIL.test(x.email)),
      ];
      const cc = pick(b.cc)
        .map((x: any) => ({
          name: x?.name ? String(x.name).slice(0, 80) : undefined,
          email: String(x?.email || "").trim(),
        }))
        .filter((x) => EMAIL.test(x.email));
      if (!to.length)
        return reply.code(400).send({
          ok: false,
          error: "to",
          message: "Choose at least one person with an email address.",
        });
      const r = await fathomCall(
        u.id,
        `/api/replyall/cases/${encodeURIComponent(c.caseId)}/email`,
        {
          method: "POST",
          body: { to, ...(cc.length ? { cc } : {}) },
          // Fathom prints the deck's PDF for it, which can take a while.
          timeoutMs: 75_000,
        },
      );
      if (r.status === 200 && r.json?.eml)
        return reply.send({
          ok: true,
          subject: r.json.subject,
          text: r.json.text,
          eml: r.json.eml,
          fileName: r.json.fileName || "client-email.eml",
          to: r.json.to,
          cc: r.json.cc,
          pdfAttached: !!r.json.pdfAttached,
        });
      const message =
        r.status === 409
          ? String(r.json?.error_description || "The client deck isn't ready for an email yet.")
          : r.status === 403
            ? "Your Fathom login can't write the client email."
            : r.status === 429
              ? "That's a lot of drafts this hour. Try again later."
              : "Fathom couldn't write the email.";
      return reply
        .code(r.status === 400 ? 400 : r.status === 409 ? 409 : 502)
        .send({ ok: false, error: "fathom", message, status: r.status });
    },
  );

  app.post(
    "/fathom/room/view",
    { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const u = anyone(req);
      const roomId = String(((req as any).body || {}).roomId || "").slice(0, 80);
      const room = u ? roomWith(roomId, u.id) : null;
      const c = roomCase(roomId);
      if (!u || !room || !c) return reply.code(404).send({ ok: false, error: "closed" });
      let asUser: string;
      if (c.audience === "team") {
        if (!teamAllowed(presentIds(room), c.tenantId))
          return reply.code(409).send({ ok: false, error: "paused" });
        asUser = u.id;
      } else {
        if (!maySee(c, u.id, !!room.locked))
          return reply.code(403).send({ ok: false, error: "wait" });
        asUser = c.hostId;
      }
      const r = await fathomCall(asUser, "/api/replyall/views", {
        method: "POST",
        body: { caseId: c.caseId, audience: c.audience },
      });
      if (
        r.status === 200 &&
        typeof r.json?.url === "string" &&
        r.json.url.startsWith(`${FATHOM_ORIGIN}/`)
      )
        return reply.send({ ok: true, url: r.json.url, expiresAt: r.json.expiresAt });
      if (r.status === 401 && asUser === c.hostId) setRoomCase(roomId, null); // the host's link is gone
      return reply
        .code(r.status === 429 ? 429 : 502)
        .send({ ok: false, error: r.status === 429 ? "busy" : "fathom", status: r.status });
    },
  );
}
