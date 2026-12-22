// A founding floor handed to its firm (lib/floorClaims.ts; James 2026-12-06).
//
//   staff (Weered's staff roles):
//   GET    /floors/:id/claims              the switch and every link
//   POST   /floors/:id/claims              { note }  a new one-time link
//   POST   /floors/:id/claims/switch       { on }    links work, or none do
//   DELETE /floors/:id/claims/:token       revoke one
//
//   anyone signed in:
//   GET    /claim/:token                   which floor, and whether it's ready
//   POST   /claim/:token                   take it: owner now, James an admin
import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma";
import { log, swallow } from "../lib/logger";
import { staffHere } from "../lib/isStaffUser";
import { isOfficeFloor } from "../lib/officeFloors";
import { readTenants, writeTenants } from "../lib/officeTenants";
import { floorPeople, readAff, writeAff } from "../lib/floorAffiliation";
import { floorOpened } from "../lib/floorOnboarding";
import {
  FREE_DAYS,
  claimable,
  findClaim,
  mintClaim,
  readClaims,
  spendClaim,
  stateOf,
  writeClaims,
} from "../lib/floorClaims";
import { verifiedEmailOf } from "./floorAffiliation";

const ORIGIN = "https://replyall.group";
type Opts = { authFromHeader: (h?: string) => any };

export default async function floorClaimRoutes(app: FastifyInstance, opts: Opts) {
  const member = (req: any) => {
    const u = opts.authFromHeader(req.headers?.authorization);
    return u && !u.guest && !u.isGuest ? u : null;
  };
  const staff = async (req: any) => {
    const u = member(req);
    return u && (await staffHere(u.id, String(req.params?.id || ""))) ? u : null;
  };
  /** Someone who already runs the floor (its admins) or Reply All's staff: a
   *  hand-over link is for the person it names, never spent by them (James
   *  12-06 opened Canadian Shield's while changing its logo). */
  const runsIt = async (userId: string, floorId: string) => {
    if (await staffHere(userId, floorId)) return true;
    const m = await prisma.lobbyMember
      .findUnique({
        where: { lobbyId_userId: { lobbyId: floorId, userId } },
        select: { roleLevel: true },
      })
      .catch(() => null);
    return (m?.roleLevel ?? 0) >= 4;
  };
  const floorOf = async (id: string) => {
    if (!isOfficeFloor(id)) return null;
    const l = await prisma.lobby.findUnique({
      where: { id },
      select: { id: true, name: true, logoUrl: true, ownerId: true, deletedAt: true },
    });
    return l && !l.deletedAt ? l : null;
  };
  const listOf = (floor: string) => {
    const c = readClaims();
    return {
      open: claimable(c, floor),
      links: c.links
        .filter((l) => l.floor === floor)
        .map((l) => ({
          token: l.token,
          url: `${ORIGIN}/claim/${l.token}`,
          note: l.note,
          at: l.at,
          expiresAt: l.expiresAt,
          usedAt: l.usedAt || null,
          state: stateOf(c, l),
        }))
        .reverse(),
    };
  };

  app.get("/floors/:id/claims", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const u = await staff(req);
    if (!u) return reply.code(403).send({ ok: false, error: "staff_only" });
    const f = await floorOf(String((req.params as any).id || ""));
    if (!f) return reply.code(404).send({ ok: false, error: "not_found" });
    return reply.send({ ok: true, ...listOf(f.id) });
  });

  app.post("/floors/:id/claims", async (req, reply) => {
    const u = await staff(req);
    if (!u) return reply.code(403).send({ ok: false, error: "staff_only" });
    const f = await floorOf(String((req.params as any).id || ""));
    if (!f) return reply.code(404).send({ ok: false, error: "not_found" });
    const c = readClaims();
    mintClaim(c, f.id, String((req.body as any)?.note || ""), u.id);
    writeClaims(c);
    return reply.send({ ok: true, ...listOf(f.id) });
  });

  app.post("/floors/:id/claims/switch", async (req, reply) => {
    const u = await staff(req);
    if (!u) return reply.code(403).send({ ok: false, error: "staff_only" });
    const f = await floorOf(String((req.params as any).id || ""));
    if (!f) return reply.code(404).send({ ok: false, error: "not_found" });
    const c = readClaims();
    c.floors[f.id] = { open: (req.body as any)?.on === true };
    writeClaims(c);
    return reply.send({ ok: true, ...listOf(f.id) });
  });

  app.delete("/floors/:id/claims/:token", async (req, reply) => {
    const u = await staff(req);
    if (!u) return reply.code(403).send({ ok: false, error: "staff_only" });
    const id = String((req.params as any).id || "");
    const c = readClaims();
    const l = findClaim(c, String((req.params as any).token || ""));
    if (!l || l.floor !== id) return reply.code(404).send({ ok: false, error: "not_found" });
    if (!l.usedBy && !l.revokedAt) l.revokedAt = new Date().toISOString();
    writeClaims(c);
    return reply.send({ ok: true, ...listOf(id) });
  });

  app.get(
    "/claim/:token",
    { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (req, reply) => {
      reply.header("Cache-Control", "no-store");
      const c = readClaims();
      const l = findClaim(c, String((req.params as any).token || ""));
      if (!l) return reply.code(404).send({ ok: false, error: "not_found" });
      const f = await floorOf(l.floor);
      if (!f) return reply.code(404).send({ ok: false, error: "not_found" });
      const u = member(req);
      return reply.send({
        ok: true,
        state: stateOf(c, l),
        mine: !!u && f.ownerId === u.id,
        staffSide: !!u && f.ownerId !== u.id && (await runsIt(u.id, f.id)),
        floor: { id: f.id, name: f.name, logoUrl: f.logoUrl || null },
        freeDays: FREE_DAYS,
      });
    },
  );

  app.post(
    "/claim/:token",
    { config: { rateLimit: { max: 10, timeWindow: "10 minutes" } } },
    async (req, reply) => {
      const u = member(req);
      if (!u) return reply.code(401).send({ ok: false, error: "sign_in" });
      const c = readClaims();
      const l = findClaim(c, String((req.params as any).token || ""));
      if (!l) return reply.code(404).send({ ok: false, error: "not_found" });
      const state = stateOf(c, l);
      if (state !== "ready") return reply.code(409).send({ ok: false, error: state });
      const f = await floorOf(l.floor);
      if (!f) return reply.code(404).send({ ok: false, error: "not_found" });
      const was = f.ownerId;
      if (was === u.id) return reply.code(409).send({ ok: false, error: "already_yours" });
      if (await runsIt(u.id, f.id)) return reply.code(409).send({ ok: false, error: "staff_side" });
      const acct = await prisma.user.findUnique({ where: { id: u.id }, select: { name: true } });
      const name = acct?.name || u.name || "Member";
      const email = await verifiedEmailOf(u.id).catch(() => null);
      const now = Date.now();

      // Spend the link FIRST, on a fresh read with no await before the write:
      // a second claim racing this one (another person, or a double click)
      // finds it spent and is refused. Nothing moves until it is ours.
      const fresh = readClaims();
      const fl = findClaim(fresh, String((req.params as any).token || ""));
      if (!fl || stateOf(fresh, fl) !== "ready")
        return reply.code(409).send({ ok: false, error: fl ? stateOf(fresh, fl) : "not_found" });
      spendClaim(fresh, fl, u.id, now);
      writeClaims(fresh);

      // The floor is theirs; whoever had it stays on as an admin.
      await prisma.lobby.update({ where: { id: f.id }, data: { ownerId: u.id } });
      await prisma.lobbyMember.upsert({
        where: { lobbyId_userId: { lobbyId: f.id, userId: u.id } },
        create: { lobbyId: f.id, userId: u.id, name, role: "OWNER", roleLevel: 5 },
        update: { role: "OWNER", roleLevel: 5 },
      });
      if (was)
        await prisma.lobbyMember
          .update({
            where: { lobbyId_userId: { lobbyId: f.id, userId: was } },
            data: { role: "MOD", roleLevel: 4 },
          })
          .catch(swallow);

      const t = readTenants();
      const tf = t.floors.find((x) => x.id === f.id);
      if (tf) {
        tf.ownerId = u.id;
        tf.claimedAt = new Date(now).toISOString();
        tf.freeUntil = new Date(now + FREE_DAYS * 86400_000).toISOString();
        writeTenants(t);
      }

      // Their card shows the firm, confirmed (one firm per person).
      const a = readAff();
      for (const [id, other] of Object.entries(a.floors))
        if (id !== f.id) delete other.people?.[u.id];
      floorPeople(a, f.id).people[u.id] = {
        status: "approved",
        via: "owner",
        name,
        ...(email ? { email } : {}),
        at: new Date(now).toISOString(),
      };
      writeAff(a);
      log.info("[floor] claimed", f.id, "by", u.id);
      // James hears of it, and the new owner's first day begins (lib/floorOnboarding.ts).
      void floorOpened({ id: f.id, name: f.name, ownerId: u.id, plan: "founding" }).catch(swallow);
      return reply.send({ ok: true, floor: f.id });
    },
  );
}
