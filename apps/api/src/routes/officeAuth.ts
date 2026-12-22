import type { FastifyInstance } from "fastify";
import { joinByDomain } from "./floorAffiliation";
import jwt from "jsonwebtoken";
import { randomBytes } from "crypto";
import { OAuth2Client } from "google-auth-library";
import { prisma } from "../lib/prisma";
import { log, swallow } from "../lib/logger";
import { adoptAvatarSoon } from "../lib/adoptPicture";
import { registrationBlock } from "../lib/registration";
import { readCookie, setAuthCookie } from "../lib/authCookie";
import { accountForIdentity, type ProviderField } from "../lib/googleLink";
import { appealPass } from "../lib/banAppeal";
import { cleanDisplayName } from "../lib/displayName";
import { commonsLobbyId } from "../lib/officeFloors";
import { affiliationOf, readAff } from "../lib/floorAffiliation";
import { proOf } from "../lib/proProfile";
import { OFFICE_SOURCE, cardLine, linkedinPage, officeHandle, safeNext } from "../lib/officeMember";

// Signing in at the office (James 2026-11-30: "We will also need LinkIn Sign
// on Oauth and Gmail"). A visitor gives a name at the door; a member signs in
// with the LinkedIn or Google account they already have, and is the same
// person every time, with a floor of their own to run if they have one.
//
//   GET  /office/signin                 which ways in are switched on
//   GET  /auth/linkedin                 off to LinkedIn
//   GET  /auth/linkedin/callback        back from LinkedIn
//   GET  /auth/office/google            off to Google, with the office's own client
//   GET  /auth/office/google/callback   back from Google
//   GET  /auth/google/callback          the same, on the office's host only
//   GET  /office/profile                the member's own card
//   GET  /office/people?ids=a,b,c       the cards of people on a floor
//   PATCH /office/profile               their title, firm and LinkedIn page
//
// Everything runs on the office's own host: the provider sends the browser
// back to it, the session cookie is that host's alone (lib/authCookie.ts), and
// the member lands on a floor of it. The state carries a nonce that must match
// a short cookie set on the way out, so a sign-in only finishes in the browser
// that started it, as Google's and Discord's do. An address links to an
// account already here only when the provider vouches for it
// (lib/googleLink.ts). Nothing here touches Weered's own sign-in.
//
// Switched on by its keys in apps/api/.env; without them the way in is simply
// not offered:
//   LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET
//   OFFICE_GOOGLE_CLIENT_ID, OFFICE_GOOGLE_CLIENT_SECRET
//   OFFICE_ORIGIN (default https://office.eastcoastemployeebenefits.com)
//   NETWORK_ORIGIN (default https://replyall.group)
//
// Two hosts (James 2026-12-04, both return addresses saved with LinkedIn and
// Google): the office's and Reply All's own name. A sign-in goes back to the
// host it started on, named in the signed state and checked on the way back;
// it fails to that host's own page (the office's door, Reply All's sign-in).
type Opts = {
  JWT_SECRET: string;
  getSiteConfig: (key: string) => Promise<string | null>;
  authFromHeader: (h?: string) => { id: string; isGuest?: boolean } | null;
  /** Tests stand in for LinkedIn and Google here. */
  fetchImpl?: typeof fetch;
  googleIdentity?: (code: string, callback: string) => Promise<Identity | null>;
};

type Identity = {
  id: string;
  name: string;
  email: string | null;
  emailVerified: boolean;
  picture: string | null;
};

const STATE_COOKIE = "office_oauth";

const httpsPicture = (v: unknown): string | null =>
  typeof v === "string" && /^https:\/\/[^\s"'<>]{8,600}$/.test(v) ? v : null;

export default async function officeAuthRoutes(app: FastifyInstance, opts: Opts) {
  const { JWT_SECRET, getSiteConfig, authFromHeader } = opts;
  const http = opts.fetchImpl || fetch;
  const ORIGIN = (process.env.OFFICE_ORIGIN || "https://office.eastcoastemployeebenefits.com")
    .trim()
    .replace(/\/+$/, "");
  const LI_ID = process.env.LINKEDIN_CLIENT_ID || "";
  const LI_SECRET = process.env.LINKEDIN_CLIENT_SECRET || "";
  const G_ID = process.env.OFFICE_GOOGLE_CLIENT_ID || "";
  const G_SECRET = process.env.OFFICE_GOOGLE_CLIENT_SECRET || "";
  const linkedinOn = !!(LI_ID && LI_SECRET);
  const googleOn = !!(G_ID && G_SECRET);
  const NETWORK_ORIGIN = (process.env.NETWORK_ORIGIN || "https://replyall.group")
    .trim()
    .replace(/\/+$/, "");
  const ORIGINS = [ORIGIN, NETWORK_ORIGIN];
  const hostOf = (o: string) => new URL(o).host.toLowerCase();
  /** The host this request came in on, as one of ours; the office's otherwise. */
  const originOf = (req: any): string => {
    const h = String(req?.headers?.["x-forwarded-host"] || req?.headers?.host || "")
      .split(",")[0]
      .trim()
      .toLowerCase()
      .replace(/:\d+$/, "");
    return ORIGINS.find((o) => hostOf(o) === h) || ORIGIN;
  };
  const liCallback = (o: string) => `${o}/api/auth/linkedin/callback`;
  // The address Google sends the browser back to must be one saved on the
  // office's Google client, to the letter. The one saved there (2026-11-30) is
  // <office>/api/auth/google/callback, so that is what is asked for; set
  // OFFICE_GOOGLE_CALLBACK to another saved address to change it. Both that
  // path (on the office's host only, see below) and /auth/office/google/callback
  // are answered here.
  const gCallback = (o: string) =>
    o === ORIGIN && process.env.OFFICE_GOOGLE_CALLBACK
      ? process.env.OFFICE_GOOGLE_CALLBACK.trim()
      : `${o}/api/auth/google/callback`;

  // The door, with what went wrong in words it can show.
  const fail = (reply: any, error: string, origin = ORIGIN) =>
    reply.redirect(
      origin === ORIGIN
        ? `${origin}/foyer?signin=${encodeURIComponent(error)}`
        : `${origin}/login?lobby=commons&error=${encodeURIComponent(error)}`,
    );
  const home = () => {
    const commons = commonsLobbyId();
    return commons ? `/lobby/${commons}` : "/foyer";
  };

  app.get("/office/signin", async () => ({ ok: true, linkedin: linkedinOn, google: googleOn }));

  /** Out to a provider: the nonce in a cookie, the nonce and the way back in the state. */
  function leave(reply: any, provider: "linkedin" | "google", next: unknown, origin: string) {
    const nonce = randomBytes(16).toString("hex");
    const state = jwt.sign(
      { p: provider, n: nonce, to: safeNext(next, home()), o: origin },
      JWT_SECRET,
      { expiresIn: "10m" },
    );
    // The browser sees the API under /api on the office's host.
    reply.header(
      "Set-Cookie",
      `${STATE_COOKIE}=${nonce}; HttpOnly; Secure; SameSite=Lax; Path=/api/auth; Max-Age=600`,
    );
    return state;
  }

  /** Back from a provider: the state must be ours, for this provider, and this browser's. */
  function back(req: any, provider: "linkedin" | "google"): { to: string; origin: string } | null {
    try {
      const d: any = jwt.verify(String(req.query?.state || ""), JWT_SECRET);
      if (d?.p !== provider || !d.n) return null;
      if (readCookie(req, STATE_COOKIE) !== String(d.n)) return null;
      // Back on the host it left from (a state from before two hosts is the office's).
      const origin = originOf(req);
      if ((d.o || ORIGIN) !== origin) return null;
      return { to: safeNext(d.to, home()), origin };
    } catch {
      return null;
    }
  }

  /** Sign the person in as the account this identity belongs to, making one if
   *  it is new, and send the browser to the office's landing page for it. */
  async function arrive(
    reply: any,
    field: ProviderField,
    who: Identity,
    to: string,
    origin: string,
  ) {
    const found = await accountForIdentity(
      prisma,
      field,
      { id: who.id, email: who.email, emailVerified: who.emailVerified },
      who.picture,
    );
    let user = found.user;
    const isNew = !user;
    if (!user) {
      const blocked = await registrationBlock(getSiteConfig);
      if (blocked) return fail(reply, blocked, origin);
      const name = (await cleanDisplayName(who.name)) || "Member";
      user = await prisma.user.create({
        data: {
          name,
          usernameKey: officeHandle(name, randomBytes(2).toString("hex")),
          [field]: who.id,
          email: found.email,
          avatar: who.picture,
          signupSource: OFFICE_SOURCE,
        } as any,
      });
    }
    if (user.banned)
      return origin === ORIGIN
        ? fail(reply, "account_suspended", origin)
        : reply.redirect(
            `${origin}/login?lobby=commons&error=account_suspended#appeal=${appealPass(user.id)}`,
          );
    // The provider's picture is copied in and screened (lib/adoptPicture.ts).
    adoptAvatarSoon(user.id).catch(swallow);
    // A provider-vouched work address on a firm's domain joins its floor.
    void joinByDomain(user.id).catch(swallow);
    const token = jwt.sign({ sub: user.id, name: user.name }, JWT_SECRET, { expiresIn: "7d" });
    setAuthCookie(reply, token);
    // The session is the cookie; the page only needs who signed in and where to.
    const who_ = encodeURIComponent(JSON.stringify({ id: user.id, name: user.name }));
    return reply.redirect(
      `${origin}/foyer/welcome?user=${who_}&to=${encodeURIComponent(to)}${isNew ? "&new=1" : ""}`,
    );
  }

  // ── LinkedIn (OpenID Connect) ─────────────────────────────────────────────

  app.get("/auth/linkedin", async (req, reply) => {
    const origin = originOf(req);
    if (!linkedinOn) return fail(reply, "linkedin_unavailable", origin);
    const state = leave(reply, "linkedin", (req as any).query?.next, origin);
    const u = new URL("https://www.linkedin.com/oauth/v2/authorization");
    u.searchParams.set("response_type", "code");
    u.searchParams.set("client_id", LI_ID);
    u.searchParams.set("redirect_uri", liCallback(origin));
    u.searchParams.set("scope", "openid profile email");
    u.searchParams.set("state", state);
    return reply.redirect(u.toString());
  });

  app.get("/auth/linkedin/callback", async (req, reply) => {
    const q: any = (req as any).query || {};
    const here = originOf(req);
    if (q.error) return fail(reply, "cancelled", here);
    const ok = back(req, "linkedin");
    if (!ok) return fail(reply, "oauth_state", here);
    if (!linkedinOn || !q.code) return fail(reply, "no_code", here);
    try {
      const tok = await http("https://www.linkedin.com/oauth/v2/accessToken", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code: String(q.code),
          client_id: LI_ID,
          client_secret: LI_SECRET,
          redirect_uri: liCallback(ok.origin),
        }).toString(),
      });
      if (!tok.ok) return fail(reply, "oauth_failed", here);
      const access = String(((await tok.json()) as any)?.access_token || "");
      if (!access) return fail(reply, "oauth_failed", here);
      const meRes = await http("https://api.linkedin.com/v2/userinfo", {
        headers: { Authorization: `Bearer ${access}` },
      });
      if (!meRes.ok) return fail(reply, "oauth_failed", here);
      const me: any = await meRes.json();
      const id = String(me?.sub || "");
      if (!/^[A-Za-z0-9_-]{4,64}$/.test(id)) return fail(reply, "oauth_failed", here);
      return await arrive(
        reply,
        "linkedinId",
        {
          id,
          name: String(me.name || [me.given_name, me.family_name].filter(Boolean).join(" ") || ""),
          email: typeof me.email === "string" && me.email ? me.email.toLowerCase() : null,
          // LinkedIn sends true, or the word.
          emailVerified: me.email_verified === true || me.email_verified === "true",
          picture: httpsPicture(me.picture),
        },
        ok.to,
        ok.origin,
      );
    } catch (e) {
      log.error("[linkedin callback]", e);
      return fail(reply, "oauth_failed", here);
    }
  });

  // ── Google, with the office's own client ──────────────────────────────────

  const googleIdentity =
    opts.googleIdentity ||
    (async (code: string, callback: string): Promise<Identity | null> => {
      const client = new OAuth2Client(G_ID, G_SECRET, callback);
      const { tokens } = await client.getToken(code);
      if (!tokens.id_token) return null;
      const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: G_ID });
      const p = ticket.getPayload();
      if (!p?.sub) return null;
      return {
        id: p.sub,
        name: String(p.name || ""),
        email: p.email ? p.email.toLowerCase() : null,
        emailVerified: p.email_verified === true,
        picture: httpsPicture(p.picture),
      };
    });

  app.get("/auth/office/google", async (req, reply) => {
    const origin = originOf(req);
    if (!googleOn) return fail(reply, "google_unavailable", origin);
    const state = leave(reply, "google", (req as any).query?.next, origin);
    const client = new OAuth2Client(G_ID, G_SECRET, gCallback(origin));
    return reply.redirect(
      client.generateAuthUrl({ scope: ["profile", "email"], prompt: "select_account", state }),
    );
  });

  const googleBack = async (req: any, reply: any) => {
    const q: any = (req as any).query || {};
    const here = originOf(req);
    if (q.error) return fail(reply, "cancelled", here);
    const ok = back(req, "google");
    if (!ok) return fail(reply, "oauth_state", here);
    if (!googleOn || !q.code) return fail(reply, "no_code", here);
    try {
      const who = await googleIdentity(String(q.code), gCallback(ok.origin));
      if (!who) return fail(reply, "oauth_failed", here);
      return await arrive(reply, "googleId", who, ok.to, ok.origin);
    } catch (e) {
      log.error("[office google callback]", e);
      return fail(reply, "oauth_failed", here);
    }
  };
  app.get("/auth/office/google/callback", googleBack);
  // The same, at the addresses saved on the office's Google client. Weered's own
  // Google sign-in comes back to this path too, on api.weered.ca: the host is
  // what tells them apart, so this one answers only on the office's hosts
  // and Weered's handler (routes/auth.ts) is as it was everywhere else.
  for (const o of ORIGINS)
    app.get("/auth/google/callback", { constraints: { host: hostOf(o) } }, googleBack);

  // ── The member's own card ─────────────────────────────────────────────────

  const CARD = { id: true, name: true, avatar: true, proTitle: true, proFirm: true, proLink: true };
  const card = (u: any) => ({
    id: u.id,
    name: u.name,
    avatar: u.avatar || null,
    title: u.proTitle || "",
    firm: u.proFirm || "",
    link: u.proLink || "",
  });

  app.get("/office/profile", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u || u.isGuest) return reply.code(401).send({ ok: false, error: "unauthorized" });
    // The @username is for the member's own corner only (MemberCard.tsx), never
    // the floor's list of cards.
    const row = await prisma.user.findUnique({
      where: { id: u.id },
      select: { ...CARD, usernameKey: true } as any,
    });
    if (!row) return reply.code(404).send({ ok: false, error: "not_found" });
    return reply.send({
      ok: true,
      profile: { ...card(row), username: (row as any).usernameKey || "" },
    });
  });

  // The cards of the people on a floor, for the list of who is there: what
  // each does and where, and their LinkedIn page. Only what a member put on
  // their own card; a visitor with a name only has none. Public, like the
  // directory: it is what a name badge says.
  app.get(
    "/office/people",
    { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const ids = String(((req as any).query || {}).ids || "")
        .split(",")
        .map((s) => s.trim())
        .filter((s) => /^[A-Za-z0-9_-]{1,64}$/.test(s))
        .slice(0, 60);
      if (!ids.length) return reply.send({ ok: true, people: [] });
      const rows = await prisma.user.findMany({
        where: { id: { in: ids }, isGuest: false, banned: false, deletedAt: null },
        select: CARD as any,
      });
      // A firm that confirmed them (lib/floorAffiliation.ts) stands in for the
      // firm they typed (James 2026-12-06: "it should be your firm"): its floor's
      // name, marked confirmed. Anyone else keeps their own words, unconfirmed.
      const aff = readAff();
      const hits = new Map<string, string>();
      for (const r of rows as any[]) {
        const h = affiliationOf(aff, r.id);
        if (h && h.who.status === "approved") hits.set(r.id, h.floor);
      }
      const floors = hits.size
        ? await prisma.lobby.findMany({
            where: { id: { in: [...new Set(hits.values())] }, deletedAt: null },
            select: { id: true, name: true, logoUrl: true },
          })
        : [];
      const floorName = new Map(floors.map((l) => [l.id, l.name]));
      const floorMark = new Map(floors.map((l) => [l.id, l.logoUrl || ""]));
      return reply.send({
        ok: true,
        people: rows
          .map((r: any) => {
            // Credentials and a line of bio, for the hover card only (James
            // 2026-12-06: never "credential acronyms on their names").
            const pro = proOf(r.id);
            const c = {
              ...card(r),
              credentials: pro.designations.join(", "),
              bio: pro.bio,
            };
            const fl = hits.get(r.id);
            const name = fl ? floorName.get(fl) : undefined;
            return name
              ? { ...c, firm: name, confirmed: true, floor: fl, mark: floorMark.get(fl!) || "" }
              : c;
          })
          .filter((p) => p.title || p.firm || p.link || p.credentials || p.bio),
      });
    },
  );

  app.patch(
    "/office/profile",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u || u.isGuest) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const body: any = (req as any).body || {};
      const data: any = {};
      if ("title" in body) data.proTitle = cardLine(body.title, 80);
      if ("firm" in body) data.proFirm = cardLine(body.firm, 80);
      if ("link" in body) {
        const typed = typeof body.link === "string" ? body.link.trim() : "";
        const page = linkedinPage(typed);
        if (typed && !page)
          return reply.code(400).send({
            ok: false,
            error: "bad_link",
            message:
              "That isn't a LinkedIn profile address. It looks like linkedin.com/in/your-name.",
          });
        data.proLink = page;
      }
      if (!Object.keys(data).length)
        return reply.code(400).send({ ok: false, error: "nothing_to_update" });
      const row = await prisma.user.update({ where: { id: u.id }, data, select: CARD as any });
      return reply.send({ ok: true, profile: card(row) });
    },
  );
}
