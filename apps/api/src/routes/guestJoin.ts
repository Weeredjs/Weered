import type { FastifyInstance } from "fastify";
import jwt from "jsonwebtoken";
import { randomBytes } from "crypto";
import { prisma } from "../lib/prisma";
import { setAuthCookie } from "../lib/authCookie";
import { isOfficeRoom } from "../lib/officeRooms";
import { isStaffRole } from "../lib/lobbyAuth";
import { cleanDisplayName } from "../lib/displayName";

// A lobby's guest link (James 2026-11-01: "a very nice Microsoft Teams/Zoom"):
// someone without an account types a name and is in, as a guest of that one
// lobby, for the length of the link or 12 hours at most.
//
//   POST /auth/guest-lobby { inviteToken, name }
//
// The owner makes the link (a GUEST invite whose target is the lobby; routes/
// invites.ts lets only the owner). The session is a cookie like anyone's, but
// its token is scoped: lib/guestScope.ts lets it into that lobby's rooms only,
// and index.ts lets it read but not change anything over HTTP. The ECEB
// office's guests are a different flow (routes/auth.ts /auth/guest, the foyer).
const GUEST_HOURS_MAX = 12;

// The office's Commons (James 2026-11-29: "a 1% weered build on office.ECEB...
// People put their names in, drop in the foyer. See rooms, messenger, all the
// normal shit just rebranded"). One lobby, named by OFFICE_COMMONS_LOBBY, that
// anyone at the office's door can walk into with a name: a lobby guest like a
// guest link's, with no link. The office host's skin is its look. Unset the
// variable and the door to it is gone.
function commonsLobbyId(): string {
  return String(process.env.OFFICE_COMMONS_LOBBY || "").trim();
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
) {
  const ttlSec = Math.max(60, Math.floor((expMs - Date.now()) / 1000));
  const user = await prisma.user.create({
    data: {
      usernameKey: `guest_${randomBytes(12).toString("hex")}`,
      name,
      isGuest: true,
      guestExpiresAt: new Date(expMs),
    },
    select: { id: true, name: true },
  });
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
      const maker = await prisma.user.findUnique({
        where: { id: invite.createdBy },
        select: { globalRole: true },
      });
      if (lobby.ownerId !== invite.createdBy && !isStaffRole(maker?.globalRole))
        return reply
          .code(403)
          .send({ ok: false, error: "invite_revoked", message: "This link no longer works." });

      const used = await prisma.invite.updateMany({
        where:
          invite.maxUses > 0
            ? { token: inviteToken, uses: { lt: invite.maxUses } }
            : { token: inviteToken },
        data: { uses: { increment: 1 } },
      });
      if (used.count !== 1)
        return reply
          .code(410)
          .send({ ok: false, error: "exhausted", message: "This link is full." });

      const cap = Date.now() + GUEST_HOURS_MAX * 3600_000;
      const expMs = invite.expiresAt ? Math.min(invite.expiresAt.getTime(), cap) : cap;
      return reply.send(await mintLobbyGuest(reply, JWT_SECRET, lobby.id, name, expMs));
    },
  );

  // Is there a Commons, and what is it called? The foyer asks before it shows
  // the way in.
  app.get("/office/commons", async (_req, reply) => {
    const id = commonsLobbyId();
    const lobby = id
      ? await prisma.lobby.findUnique({ where: { id }, select: { id: true, name: true } })
      : null;
    if (!lobby) return reply.send({ ok: true, open: false });
    return reply.send({ ok: true, open: true, lobbyId: lobby.id, name: lobby.name });
  });

  //   POST /office/commons { name }: in, as a guest of the Commons, for 12 hours.
  app.post(
    "/office/commons",
    { config: { rateLimit: { max: 20, timeWindow: "1 hour" } } },
    async (req, reply) => {
      const id = commonsLobbyId();
      const lobby = id
        ? await prisma.lobby.findUnique({ where: { id }, select: { id: true } })
        : null;
      if (!lobby)
        return reply
          .code(404)
          .send({ ok: false, error: "closed", message: "The Commons isn't open right now." });
      const named = await guestName(((req as any).body || {}).name);
      if ("error" in named) return reply.code(400).send(named.error);
      const expMs = Date.now() + GUEST_HOURS_MAX * 3600_000;
      return reply.send(await mintLobbyGuest(reply, JWT_SECRET, lobby.id, named.name, expMs));
    },
  );
}
