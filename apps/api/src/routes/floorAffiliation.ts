// A firm's people on Reply All (lib/floorAffiliation.ts; James 2026-12-05).
//
// - GET    /floors/:id/people              the owner: domains and everyone;
//                                          anyone else: their own standing
// - POST   /floors/:id/people/domains      the owner: the firm's email domains
// - POST   /floors/:id/people/ask          a member asks (or joins, by domain)
// - POST   /floors/:id/people/:uid         the owner: approve, remove, Fathom on/off
// - DELETE /floors/:id/people/me           leave the firm
// - GET    /office/affiliation/me          my firm, and whether it's confirmed
import type { FastifyInstance } from "fastify";
import { STEPS, setupOf, preparedOf, firstDayPass, stopSetupMail } from "../lib/floorOnboarding";
import { prisma } from "../lib/prisma";
import { sendMail } from "../lib/email";
import { swallow } from "../lib/logger";
import { isOfficeFloor } from "../lib/officeFloors";
import { applyRoster } from "../lib/floorRoster";
import {
  affiliationOf,
  askFloor,
  cleanDomains,
  floorPeople,
  onDomain,
  readAff,
  takeOff,
  writeAff,
} from "../lib/floorAffiliation";
import { staffHere } from "../lib/isStaffUser";

const ORIGIN = "https://replyall.group";
type Opts = { authFromHeader: (h?: string) => any };

/** The address a person's sign-in has proven: a confirmed password account's,
 *  or the one LinkedIn or Google vouched for (lib/googleLink.ts keeps User.email
 *  only when the provider said it was verified). */
export async function verifiedEmailOf(userId: string): Promise<string | null> {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
      googleId: true,
      linkedinId: true,
      LocalAuth: { select: { email: true, emailVerified: true } },
    },
  });
  if (!u) return null;
  if (u.LocalAuth?.email) return u.LocalAuth.emailVerified ? u.LocalAuth.email.toLowerCase() : null;
  return (u.googleId || u.linkedinId) && u.email ? u.email.toLowerCase() : null;
}

const esc = (s: string) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!,
  );

/** The owner hears that someone asked, with the way to answer. */
async function tellOwner(
  f: { id: string; name: string; ownerId: string | null },
  name: string,
  what: "asked" | "joined",
  email?: string,
) {
  const owner = await prisma.user.findUnique({
    where: { id: f.ownerId! },
    select: { email: true, name: true },
  });
  if (!owner?.email) return;
  const link = `${ORIGIN}/lobby/${encodeURIComponent(f.id)}?people=1`;
  if (what === "joined") {
    const domain = String(email || "").split("@")[1] || "your firm's domain";
    await sendMail({
      to: owner.email,
      subject: `${name} joined ${f.name}`,
      fromName: "Reply All",
      fromAddress: process.env.CALENDAR_MAIL_FROM || undefined,
      html: `<p>${esc(name)} signed in with a verified <b>${esc(domain)}</b> address, so their Reply All card now shows <b>${esc(f.name)}</b>.</p><p>Not one of yours? <a href="${esc(link)}">Remove them on your floor</a> (front desk → Your people).</p><p style="color:#5b6b80;font-size:12px">Joining never opens Fathom; you switch that on person by person.</p>`,
      text: `${name} signed in with a verified ${domain} address, so their Reply All card now shows ${f.name}.\n\nNot one of yours? Remove them on your floor (front desk, Your people): ${link}\n\nJoining never opens Fathom; you switch that on person by person.`,
    });
    return;
  }
  await sendMail({
    to: owner.email,
    subject: `${name} asked to join ${f.name}`,
    fromName: "Reply All",
    fromAddress: process.env.CALENDAR_MAIL_FROM || undefined,
    html: `<p>${esc(name)} says they work at <b>${esc(f.name)}</b> and asked to show it on their Reply All card.</p><p><a href="${esc(link)}">Approve or decline on your floor</a> (front desk → Your people).</p><p style="color:#5b6b80;font-size:12px">Only you, the floor's owner, can approve. Approving never opens Fathom; you switch that on person by person.</p>`,
    text: `${name} says they work at ${f.name} and asked to show it on their Reply All card.\n\nApprove or decline on your floor (front desk, Your people): ${link}\n\nOnly you, the floor's owner, can approve. Approving never opens Fathom; you switch that on person by person.`,
  });
}

/** Join the floor whose domain a person's proven address is on, if they're on
 *  no firm yet, and tell its owner (the walk 12-06: "joins at once" needed them
 *  to pick their firm in the menu, after confirming). Run when an address is
 *  confirmed, after a Google or LinkedIn sign-in, and on the menu's check. */
export async function joinByDomain(userId: string): Promise<string | null> {
  const email = await verifiedEmailOf(userId);
  if (!email) return null;
  // On a founding floor's roster: set up in full (lib/floorRoster.ts).
  const rostered = await applyRoster(userId, email).catch(() => null);
  if (rostered) return rostered;
  const a = readAff();
  for (const f of Object.values(a.floors))
    if (f.people?.[userId]?.status === "approved") return null;
  const hit = Object.entries(a.floors).find(
    ([id, f]) => isOfficeFloor(id) && !f.out?.[userId] && onDomain(email, f.domains),
  );
  if (!hit) return null;
  const l = await prisma.lobby.findUnique({
    where: { id: hit[0] },
    select: { id: true, name: true, ownerId: true, deletedAt: true },
  });
  if (!l || l.deletedAt) return null;
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
  // Write on a fresh read (no await before it): `a` was a look, and an
  // owner's approval made during the lookups must survive.
  const fresh = readAff();
  const who = askFloor(fresh, l.id, {
    id: userId,
    name: u?.name || "Member",
    verifiedEmail: email,
  });
  writeAff(fresh);
  if (who.status === "approved" && l.ownerId && l.ownerId !== userId)
    void tellOwner(l, who.name, "joined", who.email).catch(swallow);
  return who.status === "approved" ? l.id : null;
}

export default async function floorAffiliationRoutes(app: FastifyInstance, opts: Opts) {
  const member = (req: any) => {
    const u = opts.authFromHeader((req.headers as any)?.authorization);
    return u && !u.guest && !u.isGuest ? u : null;
  };
  const floorOf = async (id: string) => {
    if (!isOfficeFloor(id)) return null;
    const l = await prisma.lobby.findUnique({
      where: { id },
      select: { id: true, name: true, ownerId: true, logoUrl: true, deletedAt: true },
    });
    return l && !l.deletedAt ? l : null;
  };

  const ownerView = async (id: string) => {
    const a = readAff();
    const f = floorPeople(a, id);
    const ids = Object.keys(f.people);
    const users = ids.length
      ? await prisma.user.findMany({
          where: { id: { in: ids } },
          select: { id: true, name: true, avatar: true, proTitle: true, deletedAt: true },
        })
      : [];
    const byId = new Map(users.map((u) => [u.id, u]));
    return {
      domains: f.domains,
      // A deleted account isn't listed, nor the email it was verified with.
      people: ids
        .filter((uid) => byId.has(uid) && !byId.get(uid)?.deletedAt)
        .map((uid) => {
          const p = f.people[uid];
          const u = byId.get(uid);
          return {
            id: uid,
            name: u?.name || p.name,
            avatar: u?.avatar || null,
            title: u?.proTitle || "",
            email: p.email || "",
            status: p.status,
            via: p.via,
            at: p.at,
            fathom: !!p.fathom,
          };
        })
        .sort((x, y) =>
          x.status === y.status ? y.at.localeCompare(x.at) : x.status === "requested" ? -1 : 1,
        ),
    };
  };

  app.get("/floors/:id/people", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const f = await floorOf(String((req.params as any).id || ""));
    if (!f) return reply.code(404).send({ ok: false, error: "not_found" });
    const u = member(req);
    const owner = !!u && u.id === f.ownerId;
    const mine = u ? readAff().floors[f.id]?.people?.[u.id] : undefined;
    return reply.send({
      ok: true,
      owner,
      mine: mine ? { status: mine.status, via: mine.via, fathom: !!mine.fathom } : null,
      ...(owner ? await ownerView(f.id) : {}),
    });
  });

  app.post("/floors/:id/people/domains", async (req, reply) => {
    const f = await floorOf(String((req.params as any).id || ""));
    if (!f) return reply.code(404).send({ ok: false, error: "not_found" });
    const u = member(req);
    if (!u || u.id !== f.ownerId) return reply.code(403).send({ ok: false, error: "owner_only" });
    const { domains: asked, refused } = cleanDomains((req.body as any)?.domains);
    // A domain is a firm's own (hardening 2026-12-11): one floor only, and only
    // one the owner's own confirmed address is on. Anything else, ask us; a
    // domain already on this floor's list stays. Looked up before the read
    // below, so nothing awaits between it and the write.
    const ownEmail = await verifiedEmailOf(u.id);
    const staff = await staffHere(u.id, f.id);
    const a = readAff();
    const fp = floorPeople(a, f.id);
    const takenBy = new Set(
      Object.entries(a.floors)
        .filter(([id]) => id !== f.id)
        .flatMap(([, x]) => x.domains || []),
    );
    const domains: string[] = [];
    const taken: string[] = [];
    const unproven: string[] = [];
    for (const d of asked) {
      if (takenBy.has(d)) taken.push(d);
      else if (staff || (fp.domains || []).includes(d) || onDomain(ownEmail, [d])) domains.push(d);
      else unproven.push(d);
    }
    fp.domains = domains;
    // Those already waiting whose proven address is now on the list are in.
    // Not someone the owner took off: they're the owner's to answer.
    for (const [uid, p] of Object.entries(fp.people))
      if (p.status === "requested" && fp.out?.[uid] !== "removed" && onDomain(p.email, domains)) {
        p.status = "approved";
        p.via = "domain";
      }
    writeAff(a);
    return reply.send({ ok: true, refused, taken, unproven, ...(await ownerView(f.id)) });
  });

  app.post(
    "/floors/:id/people/ask",
    { config: { rateLimit: { max: 10, timeWindow: "1 hour" } } },
    async (req, reply) => {
      const f = await floorOf(String((req.params as any).id || ""));
      if (!f) return reply.code(404).send({ ok: false, error: "not_found" });
      const u = member(req);
      if (!u) return reply.code(401).send({ ok: false, error: "sign_in" });
      const acct = await prisma.user.findUnique({ where: { id: u.id }, select: { name: true } });
      const verifiedEmail = await verifiedEmailOf(u.id);
      const a = readAff();
      const before = a.floors[f.id]?.people?.[u.id]?.status;
      const who = askFloor(a, f.id, {
        id: u.id,
        name: acct?.name || u.name || "Member",
        verifiedEmail,
      });
      // The owner is their own firm's.
      if (u.id === f.ownerId) {
        who.status = "approved";
        who.via = "owner";
      }
      writeAff(a);
      if (f.ownerId && u.id !== f.ownerId) {
        // Asked: the owner decides. Joined by the firm's domain: the owner is
        // told (James 2026-12-05: "The owner should just be notified").
        if (who.status === "requested" && before !== "requested")
          void tellOwner(f, who.name, "asked").catch(swallow);
        else if (who.status === "approved" && who.via === "domain" && before !== "approved")
          void tellOwner(f, who.name, "joined", who.email).catch(swallow);
      }
      return reply.send({ ok: true, status: who.status, via: who.via });
    },
  );

  app.post("/floors/:id/people/:uid", async (req, reply) => {
    const f = await floorOf(String((req.params as any).id || ""));
    if (!f) return reply.code(404).send({ ok: false, error: "not_found" });
    const u = member(req);
    if (!u || u.id !== f.ownerId) return reply.code(403).send({ ok: false, error: "owner_only" });
    const uid = String((req.params as any).uid || "");
    const action = String((req.body as any)?.action || "");
    const a = readAff();
    const fp = floorPeople(a, f.id);
    const p = fp.people[uid];
    if (!p) return reply.code(404).send({ ok: false, error: "not_found" });
    if (action === "approve") {
      // One firm per person: approving here takes them off any other floor.
      for (const [id, other] of Object.entries(a.floors))
        if (id !== f.id) delete other.people?.[uid];
      p.status = "approved";
      p.via = "owner";
      delete fp.out?.[uid];
    } else if (action === "remove") {
      takeOff(fp, uid, "removed");
      // Their place on the floor goes with it, unless they run it with the
      // owner (that is Admin's to change).
      void prisma.lobbyMember
        .deleteMany({ where: { lobbyId: f.id, userId: uid, roleLevel: { lt: 3 } } })
        .catch(swallow);
    } else if (action === "fathom_on" || action === "fathom_off") {
      if (p.status !== "approved")
        return reply.code(409).send({ ok: false, error: "not_approved" });
      p.fathom = action === "fathom_on";
    } else return reply.code(400).send({ ok: false, error: "bad_action" });
    writeAff(a);
    return reply.send({ ok: true, ...(await ownerView(f.id)) });
  });

  app.delete("/floors/:id/people/me", async (req, reply) => {
    const u = member(req);
    if (!u) return reply.code(401).send({ ok: false, error: "sign_in" });
    const id = String((req.params as any).id || "");
    const a = readAff();
    if (a.floors[id] && takeOff(a.floors[id], u.id, "left")) writeAff(a);
    return reply.send({ ok: true });
  });

  // A floor's setup checklist, for its owner (lib/floorOnboarding.ts): it ticks
  // itself off from what the floor already holds.
  app.get("/floors/:id/setup", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const f = await floorOf(String((req.params as any).id || ""));
    if (!f) return reply.code(404).send({ ok: false, error: "not_found" });
    const u = member(req);
    if (!u || u.id !== f.ownerId) return reply.code(403).send({ ok: false, error: "owner_only" });
    const [done, prep] = await Promise.all([setupOf(f.id), preparedOf(f.id)]);
    return reply.send({
      ok: true,
      steps: STEPS.map((s) => ({ ...s, done: done[s.key], prepared: !!prep[s.key] })),
    });
  });

  // One click in a setup email stops the rest (CASL; James 2026-12-06).
  app.get(
    "/office/setup-mail/stop",
    { config: { rateLimit: { max: 20, timeWindow: "10 minutes" } } },
    async (req, reply) => {
      const q = (req.query || {}) as Record<string, string>;
      const ok = stopSetupMail(String(q.u || "").slice(0, 64), String(q.t || "").slice(0, 64));
      const say = ok
        ? "Done. You won't get any more Reply All setup emails. Mail you need, like meeting invites, still comes."
        : "That link didn't work. Reply to any of our emails and a person will stop them for you.";
      reply.header("Cache-Control", "no-store").type("text/html; charset=utf-8");
      return reply.send(
        `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Reply All</title></head><body style="margin:0;background:#081a30;color:#E9EEF5;font-family:system-ui,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:20px"><div style="max-width:460px;background:#0e2340;border:1px solid rgba(239,159,39,.35);border-radius:14px;padding:28px"><div style="font-size:22px;font-weight:800">reply<span style="color:#EF9F27">all</span></div><p style="font-size:16px;line-height:1.55">${esc(say)}</p><p><a href="https://replyall.group" style="color:#F6C36A">replyall.group</a></p></div></body></html>`,
      );
    },
  );

  // The first-day pass, hourly (each floor is listed and nudged once).
  const day = setInterval(() => void firstDayPass().catch(swallow), 3600_000);
  day.unref?.();
  app.addHook("onClose", async () => clearInterval(day));

  app.get("/office/affiliation/me", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const u = member(req);
    if (!u) return reply.send({ ok: true, affiliation: null });
    let hit = affiliationOf(readAff(), u.id);
    if (!hit && (await joinByDomain(u.id).catch(() => null))) hit = affiliationOf(readAff(), u.id);
    return reply.send({
      ok: true,
      affiliation: hit
        ? { floor: hit.floor, status: hit.who.status, fathom: !!hit.who.fathom }
        : null,
    });
  });
}
