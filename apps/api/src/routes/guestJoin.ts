import type { FastifyInstance } from "fastify";
import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma";
import { setAuthCookie } from "../lib/authCookie";
import { isOfficeRoom } from "../lib/officeRooms";
import { isStaffRole } from "../lib/lobbyAuth";
import { roleHere } from "../lib/floorStaff";
import { cleanDisplayName } from "../lib/displayName";
import { commonsLobbyId, listedFloors, officeFloors } from "../lib/officeFloors";
import { fathomOffOn } from "../lib/officeTenants";
import { cleanHost } from "../lib/build/jobs/people";
import { rooms } from "../lib/roomState";
import { onlineCounts } from "../lib/lobbyCount";
import { officeWire } from "../lib/officeWire";
import { readTenants } from "../lib/officeTenants";
import { industryOf } from "../lib/industries";
import { officeWeather } from "../lib/officeWeather";
import { floatingOfficeIds } from "../lib/myOffice";
import { founderOffice } from "../lib/founderOffice";
import { listedFor } from "../lib/officeRoomAccess";
import {
  carryBans,
  floorMaker,
  guestKeyFor,
  isFloorPass,
  newVisit,
  visitByLink,
  visitOfGuest,
  type Visit,
  NO_LINK,
} from "../lib/guestVisit";
import { takeInviteUse } from "../lib/invitePower";
import { bookedOn, hostOfBooking, tellHostTheyCame } from "../lib/bookedGuest";

// A lobby's guest link: someone without an account types a name and is in, as a
// guest of that one lobby, until the link ends: two hours at least, so a link
// opened near its end still gives a whole meeting, and 12 hours at most.
//
//   POST /auth/guest-lobby { inviteToken, name }
//
// The owner makes the link (a GUEST invite whose target is the lobby; routes/
// invites.ts lets only the owner). The session is a cookie like anyone's, but
// its token is scoped: lib/guestScope.ts lets it into that lobby's rooms only,
// and index.ts lets it read but not change anything over HTTP. The ECEB
// office's guests are a different flow (routes/auth.ts /auth/guest, the foyer).
const GUEST_HOURS_MAX = 12;
const GUEST_HOURS_MIN = 2;

// The office's Commons. One lobby, named by OFFICE_COMMONS_LOBBY, that anyone
// at the office's door can walk into with a name: a lobby guest like a guest
// link's, with no link. The office host's skin is its look. Unset the variable
// and the door to it is gone.
//
// The building: the Commons and the suites, partner firms' own lobbies
// (OFFICE_SUITES), are the office's floors (lib/officeFloors.ts). GET
// /office/directory lists them; POST /office/enter walks in to any of them the
// same way.

/** The base colour a floor's owner chose for it: its layout's own palette base
 *  (what Weered's builder sets too), or the office's first place for it. */
function floorLook(layout: unknown): string | null {
  const theme = (layout as any)?.theme;
  const base = theme?.base ?? theme?.office?.base;
  return typeof base === "string" && /^#[0-9a-f]{6}$/i.test(base) ? base : null;
}

async function guestName(raw: unknown): Promise<{ name: string } | { error: any }> {
  // A guest can't come in as the Operator or as Weered (lib/displayName.ts).
  const name = await cleanDisplayName(raw);
  if (name === null)
    return {
      error: {
        ok: false,
        error: "name_reserved",
        message: "That name is kept for Weered. Type your own.",
      },
    };
  if (name.length < 2)
    return {
      error: { ok: false, error: "name_required", message: "Type the name people will see." },
    };
  return { name };
}

/** A guest of one lobby: an account-less user and a scoped session cookie. */
async function mintLobbyGuest(
  reply: any,
  JWT_SECRET: string,
  lobbyId: string,
  name: string,
  expMs: number,
  visit: Visit,
  was?: string,
) {
  const ttlSec = Math.max(60, Math.floor((expMs - Date.now()) / 1000));
  const user = await prisma.user.create({
    data: {
      usernameKey: guestKeyFor(visit),
      name,
      isGuest: true,
      guestExpiresAt: new Date(expMs),
    },
    select: { id: true, name: true },
  });
  // A ban or a kick is on the person, not on the name they came in with.
  await carryBans(user.id, visit, was);
  const token = jwt.sign(
    { sub: user.id, name: user.name, guest: true, scope: { lobby: lobbyId } },
    JWT_SECRET,
    { expiresIn: ttlSec },
  );
  setAuthCookie(reply, token);
  return {
    ok: true,
    lobbyId,
    expiresIn: ttlSec,
    user: { id: user.id, name: user.name, isGuest: true },
  };
}

export default async function guestJoinRoutes(app: FastifyInstance, opts: { JWT_SECRET: string }) {
  const { JWT_SECRET } = opts;

  app.post(
    "/auth/guest-lobby",
    { config: { rateLimit: { max: 30, timeWindow: "1 hour" } } },
    async (req, reply) => {
      const body: any = (req as any).body || {};
      const inviteToken = String(body.inviteToken || "").trim();
      if (!inviteToken) return reply.code(400).send({ ok: false, error: "missing_invite" });
      const named = await guestName(body.name);
      if ("error" in named) return reply.code(400).send(named.error);
      const { name } = named;

      const invite = await prisma.invite.findUnique({ where: { token: inviteToken } });
      if (!invite || invite.type !== "GUEST" || !invite.targetId || isOfficeRoom(invite.targetId))
        return reply.code(404).send({ ok: false, error: "invalid_invite" });
      if (invite.expiresAt && invite.expiresAt.getTime() < Date.now())
        return reply
          .code(410)
          .send({ ok: false, error: "expired", message: "This link has expired." });
      const lobby = await prisma.lobby.findUnique({
        where: { id: invite.targetId },
        select: { id: true, ownerId: true },
      });
      if (!lobby) return reply.code(404).send({ ok: false, error: "invalid_invite" });
      // The link works only while its maker still owns the lobby (or is staff).
      // A floor's own pass (a booking's, an RSVP's) is the floor's: it used to
      // stop when the floor changed hands, with the mail already sent.
      const maker = isFloorPass(invite)
        ? null
        : await prisma.user.findUnique({
            where: { id: invite.createdBy },
            select: { globalRole: true },
          });
      const stands = isFloorPass(invite)
        ? invite.createdBy === floorMaker(lobby.id)
        : lobby.ownerId === invite.createdBy ||
          isStaffRole(roleHere(maker?.globalRole, invite.createdBy, lobby.id));
      if (!stands)
        return reply
          .code(403)
          .send({ ok: false, error: "invite_revoked", message: "This link no longer works." });

      // The same link again in the same browser is the same visit, and no new
      // use of it: one person's link ran out on the sixth time they typed a name.
      const was = currentGuest(req);
      const on = was ? await visitOfGuest(was.id) : null;
      const back = on?.link === invite.id ? on : null;
      if (!back && !(await takeInviteUse(invite)))
        return reply
          .code(410)
          .send({ ok: false, error: "exhausted", message: "This link is full." });

      const now = Date.now();
      const cap = now + GUEST_HOURS_MAX * 3600_000;
      const expMs = invite.expiresAt
        ? Math.min(Math.max(invite.expiresAt.getTime(), now + GUEST_HOURS_MIN * 3600_000), cap)
        : cap;
      const visit = back || visitByLink(invite);
      const guest = await mintLobbyGuest(reply, JWT_SECRET, lobby.id, name, expMs, visit);
      // They're in already: a slow look-up or a failed note never turns them away.
      const host = await hostOfBooking(invite, lobby.ownerId).catch(() => null);
      const booked = bookedOn(invite, host);
      const told = booked ? await tellHostTheyCame(invite, host, name).catch(() => "") : "";
      return reply.send({
        ...guest,
        ...(booked ? { booked: { ...booked, told: !!told, byMail: told === "mail" } } : {}),
      });
    },
  );

  // Is there a Commons, and what is it called? The foyer asks before it shows
  // the way in. (Pages from before the directory still ask this.)
  app.get("/office/commons", async (_req, reply) => {
    const id = commonsLobbyId();
    const lobby = id
      ? await prisma.lobby.findFirst({
          where: { id, deletedAt: null },
          select: { id: true, name: true },
        })
      : null;
    if (!lobby) return reply.send({ ok: true, open: false });
    return reply.send({ ok: true, open: true, lobbyId: lobby.id, name: lobby.name });
  });

  // The building's directory: every floor the door leads to, in order, with
  // what the directory and the floor's front desk show. Public: it is the
  // board in the lobby of a building, names and logos only.
  // A floor made ready for a firm that hasn't said yes (":preview") is on no
  // directory: it is listed only for someone who names it (?suite=<id>), which
  // its own link and its own page do.
  app.get("/office/directory", async (req, reply) => {
    const named = String(((req as any).query || {}).suite || "").slice(0, 64);
    const floors = listedFloors(named);
    if (!floors.length) return reply.send({ ok: true, founder: null, floors: [] });
    const rows = await prisma.lobby.findMany({
      where: { id: { in: floors.map((f) => f.id) }, deletedAt: null },
      select: {
        id: true,
        name: true,
        description: true,
        logoUrl: true,
        bannerUrl: true,
        accentColor: true,
        hostConfig: true,
        layout: true,
        _count: { select: { rooms: true } },
      } as any,
    });
    const byId = new Map(rows.map((r: any) => [r.id, r]));
    const founder = await founderOffice();
    // Each floor's rooms and who is in them now: the building's lit windows.
    const roomRows = await prisma.room.findMany({
      where: { lobbyId: { in: rows.map((r: any) => r.id) } },
      select: { id: true, name: true, lobbyId: true },
      orderBy: { name: "asc" },
      take: 200,
    });
    const floating = floatingOfficeIds(); // members' own offices that float (lib/myOffice.ts)
    const inRoom = (roomId: string): number => {
      const users: Map<string, any> | undefined = (rooms.get(roomId) as any)?.users;
      if (!users) return 0;
      let n = 0;
      for (const uid of users.keys()) if (uid !== "operator") n++;
      return n;
    };
    const online = onlineCounts(rooms);
    reply.header("Cache-Control", "no-store");
    return reply.send({
      ok: true,
      // Where the founder's office goes on Reply All.
      founder,
      floors: floors
        .filter((f) => byId.has(f.id))
        .map((f) => {
          const r: any = byId.get(f.id);
          // The floor's concierge is the lobby's own host (Admin → Host):
          // its name and first welcome line, which the front desk shows the
          // visitor. Nothing is posted and no model is asked.
          const host = r.hostConfig ? cleanHost(r.hostConfig) : null;
          return {
            id: r.id,
            name: r.name || r.id,
            kind: f.kind,
            demo: f.demo,
            tier: f.tier,
            preview: f.preview,
            // The floor's own base colour, when its owner chose one (the
            // office's looks: web lib/officeLooks.ts).
            look: floorLook(r.layout),
            description: r.description || "",
            logoUrl: r.logoUrl || null,
            // The floor's own banner: the directory's card (web OfficeDirectory).
            bannerUrl: r.bannerUrl || null,
            accentColor: r.accentColor || null,
            rooms: r._count?.rooms ?? 0,
            here: online(r.id),
            roomList: roomRows
              .filter(
                (x) =>
                  x.lobbyId === r.id &&
                  x.id !== r.id &&
                  !floating.has(x.id) &&
                  listedFor(x.id, null),
              )
              .slice(0, 12)
              .map((x) => ({ id: x.id, name: x.name || "Room", here: inRoom(x.id) })),
            // No Fathom on this floor (lib/officeTenants.ts).
            fathom: !fathomOffOn(r.id),
            // Its trade (lib/industries.ts): the benefits tools show on a benefits floor.
            trade: industryOf(readTenants().floors.find((x) => x.id === r.id)?.industry).id,
            concierge:
              host?.on && host.name
                ? { name: host.name, emoji: host.emoji || "", line: host.welcomeLines[0] || "" }
                : null,
          };
        }),
    });
  });

  // The wire: trade press headlines for the landing floor (lib/officeWire.ts).
  // The same for everyone, so a browser may keep it a couple of minutes.
  app.get(
    "/office/wire",
    { config: { rateLimit: { max: 120, timeWindow: "1 minute" } } },
    async (req, reply) => {
      // A floor reads its own trade's wire (lib/industries.ts); the building's is benefits.
      const floor = String(((req.query || {}) as any).floor || "");
      const t = floor ? readTenants().floors.find((f) => f.id === floor) : undefined;
      const ind = industryOf(t?.industry);
      const w = await officeWire(ind.id);
      reply.header("Cache-Control", "public, max-age=120");
      return reply.send({
        ok: true,
        items: w.items,
        updatedAt: new Date(w.at).toISOString(),
        // Group benefits counts down to January 1 (plans renew then); other trades don't.
        january: !!ind.january,
      });
    },
  );

  // The window: the sky where a member is (lib/officeWeather.ts). Asked with a
  // place already rounded by the page; the answer is the same for everyone
  // within half a degree.
  app.get(
    "/office/weather",
    { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const q = (req.query || {}) as { lat?: string; lon?: string };
      const w = await officeWeather(q.lat, q.lon);
      if (!w) return reply.code(503).send({ ok: false });
      reply.header("Cache-Control", "public, max-age=600");
      return reply.send({ ok: true, ...w });
    },
  );

  /** The guest session this request already carries, if any: a guest link's
   *  (one lobby) or a visitor in the ECEB office's Review Room. */
  function currentGuest(
    req: any,
  ): { id: string; exp: number; lobby: string; office: boolean; oneRoom: boolean } | null {
    const h = String(req.headers?.authorization || "");
    const t = h.replace(/^Bearer\s+/i, "").trim();
    if (!t) return null;
    try {
      const p: any = jwt.verify(t, JWT_SECRET);
      if (!p?.guest || typeof p.exp !== "number") return null;
      return {
        id: String(p.sub || ""),
        oneRoom: !!p.scope?.room,
        exp: p.exp * 1000,
        lobby: String(p.scope?.lobby || ""),
        office: String(p.scope?.office || "").startsWith("mtg-eceb"),
      };
    } catch {
      return null;
    }
  }

  /** In, as a guest of one floor. Reply All is accounts only: a guest comes in
   *  on an invite link of their own, which runs out, and everyone else signs
   *  in. A name alone no longer opens a floor. Someone already a guest may go
   *  on: the Review Room's visitors when the host takes everyone to a floor,
   *  and a guest link's guest to its own floor or one on the directory. Never
   *  past the session they came with. */
  async function enter(req: any, reply: any, lobbyId: string, rawName: unknown) {
    const guest = currentGuest(req);
    if (!guest)
      return reply.code(403).send({
        ok: false,
        error: "account_required",
        message: "Reply All is for members. Sign in, or make a free account, to come in.",
      });
    // Let in to see one office (routes/office.ts /office/door): this was a way
    // from there to the whole floor.
    if (guest.oneRoom)
      return reply.code(403).send({
        ok: false,
        error: "one_room",
        message: "Your pass is for one office. Ask its owner for a link to the floor.",
      });
    // On a link its owner has since deleted: it opens no more doors.
    const visit = await visitOfGuest(guest.id);
    if (
      visit &&
      visit.link !== NO_LINK &&
      !(await prisma.invite.findUnique({ where: { id: visit.link }, select: { id: true } }))
    )
      return reply.code(403).send({
        ok: false,
        error: "invite_revoked",
        message: "The link you came on was taken back. Ask for a new one.",
      });
    const floor = officeFloors().find((f) => f.id === lobbyId);
    if (floor && !guest.office && floor.id !== guest.lobby && floor.preview)
      return reply.code(403).send({
        ok: false,
        error: "invite_only",
        message: "That floor is by invitation. Ask its owner for a link.",
      });
    const lobby = floor
      ? await prisma.lobby.findFirst({
          where: { id: floor.id, deletedAt: null },
          select: { id: true },
        })
      : null;
    if (!lobby)
      return reply.code(404).send({
        ok: false,
        error: "closed",
        message:
          floor?.kind === "commons" || !lobbyId
            ? "The Commons isn't open right now."
            : "That floor isn't open right now.",
      });
    const named = await guestName(rawName);
    if ("error" in named) return reply.code(400).send(named.error);
    const expMs = Math.min(Date.now() + GUEST_HOURS_MAX * 3600_000, guest.exp);
    if (expMs - Date.now() < 60_000)
      return reply.code(403).send({
        ok: false,
        error: "expired",
        message: "Your guest pass has run out. Ask for a new link.",
      });
    return reply.send(
      await mintLobbyGuest(
        reply,
        JWT_SECRET,
        lobby.id,
        named.name,
        expMs,
        visit || newVisit(),
        guest.id,
      ),
    );
  }

  //   POST /office/commons { name }: in, as a guest of the Commons.
  app.post(
    "/office/commons",
    { config: { rateLimit: { max: 20, timeWindow: "1 hour" } } },
    async (req, reply) => enter(req, reply, commonsLobbyId(), ((req as any).body || {}).name),
  );

  //   POST /office/enter { lobby, name }: in, as a guest of any floor. Going
  //   from floor to floor asks again, so it allows a walk round the building.
  app.post(
    "/office/enter",
    { config: { rateLimit: { max: 40, timeWindow: "1 hour" } } },
    async (req, reply) => {
      const body: any = (req as any).body || {};
      return enter(req, reply, String(body.lobby || "").slice(0, 64), body.name);
    },
  );
}
