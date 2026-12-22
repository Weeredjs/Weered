import type { FastifyInstance } from "fastify";
import jwt from "jsonwebtoken";
import { readCookieToken, setAuthCookie } from "../lib/authCookie";
import { TICKET_CLAIM } from "../lib/sessionToken";

// GET /auth/ws-ticket: a 60-second ticket the socket signs in with. The web
// asks for one on every page load (and its session check does,
// web lib/staleSession.ts), so this is where sessions roll.
//
// Rolling sessions (James 2026-11-03, "Go"): someone who uses the site at
// least once a week is never asked to sign in again. A session cookie more
// than a day old comes back as a fresh 7-day one. Only an ordinary cookie
// session: a guest's or a host's ends with its invite. The phone app keeps its own
// token and asks POST /auth/renew, so it isn't signed out every seventh day
// (hardening 2026-12-22). A banned, deleted or reset account never
// gets here: the account hook in index.ts answers 401 first.
type Opts = {
  authFromHeader: (h?: string) => { id: string; name: string } | null;
  JWT_SECRET: string;
};

export const ROLL_AFTER_S = 24 * 3600;

/** Seven more days for an ordinary session more than a day old, or null. */
function freshSession(token: string, secret: string): string | null {
  let d: any;
  try {
    d = jwt.verify(token, secret, { algorithms: ["HS256"] });
  } catch {
    return null;
  }
  if (!d?.sub || !d.name || d.guest || d.host || d.scope || d[TICKET_CLAIM]) return null;
  if (Date.now() / 1000 - Number(d.iat || 0) < ROLL_AFTER_S) return null;
  return jwt.sign({ sub: d.sub, name: d.name }, secret, { expiresIn: "7d" });
}
const bearerOf = (req: any) => String(req.headers?.authorization || "").replace(/^Bearer\s+/i, "");

/** A fresh 7-day session cookie for one more than a day old; true when swapped. */
export function rollSession(req: any, reply: any, secret: string): boolean {
  const cookie = readCookieToken(req);
  if (!cookie || cookie !== bearerOf(req)) return false;
  const fresh = freshSession(cookie, secret);
  if (fresh) setAuthCookie(reply, fresh);
  return !!fresh;
}

export default function wsTicketRoute(app: FastifyInstance, opts: Opts) {
  const { authFromHeader, JWT_SECRET } = opts;
  // For an app that holds its own token. A browser's session is a cookie no page
  // can read, so it's renewed as a cookie and never handed over here.
  app.post("/auth/renew", async (req, reply) => {
    if (!authFromHeader((req.headers as any).authorization))
      return reply.code(401).send({ ok: false });
    if (readCookieToken(req) === bearerOf(req)) {
      rollSession(req, reply, JWT_SECRET);
      return reply.send({ ok: true });
    }
    const token = freshSession(bearerOf(req), JWT_SECRET);
    return reply.send(token ? { ok: true, token } : { ok: true });
  });
  app.get("/auth/ws-ticket", async (req, reply) => {
    const u = authFromHeader((req.headers as any).authorization);
    if (!u) return reply.code(401).send({ ok: false });
    rollSession(req, reply, JWT_SECRET);
    // Marked as a ticket: it signs a socket in and is refused everywhere else,
    // this route included, so it can't be traded for another (lib/sessionToken.ts).
    const claims: any = { sub: u.id, name: u.name, [TICKET_CLAIM]: 1 };
    if ((u as any).guest) {
      claims.guest = true;
      claims.scope = (u as any).scope ?? null;
    } else if ((u as any).host) {
      claims.host = true;
      claims.scope = (u as any).scope ?? null;
      // Who issued the pass and when it ends, for the socket it opens.
      if ((u as any).by) claims.by = (u as any).by;
      if ((u as any).passExp) claims.passExp = (u as any).passExp;
    }
    return reply.send({
      ok: true,
      ticket: jwt.sign(claims, JWT_SECRET, { expiresIn: "60s" }),
    });
  });
}
