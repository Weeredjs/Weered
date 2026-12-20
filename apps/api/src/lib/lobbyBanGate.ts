import { isLobbyBanned } from "./lobbyBanCache";

type Auth = (h?: string) => { id: string; globalRole?: string } | null;

/** A request's lobby, as it names one: ?lobbyId / body.lobbyId / :lobbyId, or
 *  the :id of a /lobbies/:id/... route. */
function lobbyOf(req: any): string {
  const p = req.params || {};
  const b = req.body && typeof req.body === "object" ? req.body : {};
  const q = req.query || {};
  const raw =
    p.lobbyId ||
    b.lobbyId ||
    q.lobbyId ||
    (String(req.url || "").startsWith("/lobbies/") ? p.id : "") ||
    "";
  return typeof raw === "string" ? raw.slice(0, 120) : "";
}

/** A preHandler for a route file: a change in a lobby (an RSVP, a looking-for-
 *  group post, a tournament, a challenge, a block's data) is refused to
 *  someone banned from it. Only eight route files checked the ban (hardening
 *  2026-12-20). Reading is left to each route. */
export function lobbyBanGate(authFromHeader: Auth) {
  return async (req: any, reply: any) => {
    if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return;
    const lobbyId = lobbyOf(req);
    if (!lobbyId) return;
    const u = authFromHeader(req.headers?.authorization);
    if (!u) return;
    if (await isLobbyBanned(lobbyId, u.id).catch(() => false))
      return reply.code(403).send({ ok: false, error: "lobby_banned" });
  };
}
