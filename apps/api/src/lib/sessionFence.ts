import jwt from "jsonwebtoken";
import { prisma } from "./prisma";
import type { AuthedUser } from "./roomState";
import { bearerToken } from "./sessionToken";
import { clearAuthCookie } from "./authCookie";
import { guestMayCall, hostMayCall } from "./guestAllow";
import { hostPassStands } from "./hostPass";
import { isLobbyGuest } from "./guestScope";
import { accountChecks, issuedBeforeCutoff } from "./sessionCutoff";

// What every request's credential is checked for before a route sees it. Out of
// index.ts (2026-12-22) so it can be tested.

type Opts = {
  secret: string;
  authFromHeader: (h?: string) => AuthedUser | null;
  isOfficeStaff: (userId?: string) => Promise<boolean>;
};

const pathOf = (req: any) => String(req.url || "").split("?")[0];

/**
 * A credential that no longer counts. A key someone sent is refused. A cookie
 * is only what the browser still holds, sent with every request: refused, it
 * kept that browser from signing in, signing up, appealing a ban or reading a
 * public page until it ran out days later (hardening 2026-12-22). So the
 * request goes on as nobody's, and every route that needs somebody says so.
 *
 * The cookie is taken back by the one call every page makes as it opens. Doing
 * it on any answer could wipe the new cookie of someone signing in meanwhile.
 */
function ended(req: any, reply: any, error: string) {
  if (!req.fromCookie) return reply.code(401).send({ ok: false, error });
  delete req.headers.authorization;
  if (pathOf(req) === "/auth/ws-ticket") clearAuthCookie(reply);
}

/**
 * Guest deny-by-default: a guest token is valid ONLY on a tiny allowlist
 * (lib/guestAllow.ts); every other route returns 403. Also enforces
 * revocation: a deleted, expired or banned guest row kills its live tokens.
 */
export function guestFence({ secret, isOfficeStaff }: Omit<Opts, "authFromHeader">) {
  return async (req: any, reply: any) => {
    const a = req.headers.authorization;
    if (!a) return;
    let decoded: any = null;
    try {
      decoded = jwt.verify(bearerToken(a), secret, { algorithms: ["HS256"] });
    } catch {
      return;
    }
    const path = pathOf(req);
    // A host pass is fenced the same way (lib/guestAllow.ts hostMayCall).
    if (decoded?.host) {
      if (!hostMayCall(path)) return reply.code(403).send({ ok: false, error: "host_forbidden" });
      if (!(await hostPassStands(decoded, isOfficeStaff))) return ended(req, reply, "pass_revoked");
      return;
    }
    if (!decoded?.guest) return;
    const gu = await prisma.user
      .findUnique({
        where: { id: String(decoded.sub || "") },
        select: { isGuest: true, banned: true, guestExpiresAt: true },
      })
      .catch(() => null);
    if (
      !gu ||
      !gu.isGuest ||
      gu.banned ||
      (gu.guestExpiresAt && gu.guestExpiresAt.getTime() < Date.now())
    )
      return ended(req, reply, "guest_revoked");
    const lobbyGuestRead = isLobbyGuest(decoded) && req.method === "GET";
    if (!guestMayCall(String(req.method || ""), path, lobbyGuestRead))
      return reply.code(403).send({
        ok: false,
        error: "guest_forbidden",
        message: "That's for people with an account here. Ask whoever invited you.",
      });
  };
}

const ACCOUNT_CHECK_MS = 15_000;

/**
 * Revocation for ordinary sessions (audit 2026-09-26). A JWT is checked by
 * signature alone, so a user banned or deleted after signing in kept a working
 * REST session for the token's full 7 days, while login and the WebSocket
 * handshake already refused them (proven: a banned account's old token still
 * edited its profile). The account is re-read here, cached briefly per user so
 * a busy page does not cost a query per request. A DB error fails open, as the
 * maintenance gate does: a blip must not sign everyone out.
 * Tokens issued before the account's tokensValidAfter cut-off (a password
 * reset) are refused here too; the cut-off is cached with the account.
 */
export function accountFence({ authFromHeader }: Pick<Opts, "authFromHeader">) {
  return async (req: any, reply: any) => {
    const au = authFromHeader(req.headers.authorization);
    if (!au || (au as any).guest || (au as any).host) return;
    const now = Date.now();
    let hit = accountChecks.get(au.id);
    if (!hit || now - hit.at > ACCOUNT_CHECK_MS) {
      const row = await prisma.user
        .findUnique({
          where: { id: au.id },
          select: { banned: true, deletedAt: true, tokensValidAfter: true },
        })
        .catch(() => undefined);
      if (row === undefined) return;
      // Self-deleted accounts keep their row (deletedAt is set), so check it too.
      hit = {
        ok: !!row && !row.banned && !row.deletedAt,
        validAfter: row?.tokensValidAfter ?? null,
        at: now,
      };
      accountChecks.set(au.id, hit); // lib/sessionCutoff.ts: forgotten on every sign-out
    }
    if (hit.ok && !issuedBeforeCutoff((au as any).iat, hit.validAfter)) return;
    if (pathOf(req) === "/auth/logout") return; // let the cookie be cleared
    return ended(req, reply, "session_revoked");
  };
}

export function registerSessionFences(
  app: { addHook: (name: any, fn: (req: any, reply: any) => Promise<unknown>) => unknown },
  opts: Opts,
) {
  app.addHook("onRequest", guestFence(opts));
  app.addHook("onRequest", accountFence(opts));
}
