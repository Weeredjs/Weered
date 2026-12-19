// Reply All's room setup (lib/officeRoomAccess.ts). The room itself is made by
// POST /rooms, with every check that has; this sets who may come in.
//
//   GET /office/rooms/:roomId/access    the room's privacy, and (to its owner) who's invited
//   PUT /office/rooms/:roomId/access    { privacy, allowed: [userId] }  the room's owner
import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma";
import { swallow } from "../lib/logger";
import { rooms, broadcast, publishState } from "../lib/roomState";
import { isOfficeFloor } from "../lib/officeFloors";
import { PRIVACIES, roomAccess, setRoomAccess, type Privacy } from "../lib/officeRoomAccess";
import { isMyOfficeRoom, officeOfUser, ownerOfOffice } from "../lib/myOffice";
import { myOfficeShouldBeLocked } from "../lib/officeDoor";

type Opts = {
  authFromHeader: (h?: string) => { id: string; name?: string; guest?: boolean } | null;
};

const ID = /^[A-Za-z0-9_-]{1,64}$/;

export default async function officeRoomRoutes(app: FastifyInstance, opts: Opts) {
  const member = (req: any) => {
    const u = opts.authFromHeader(req.headers.authorization);
    return u && !(u as any).guest && !(u as any).isGuest ? u : null;
  };

  app.get("/office/rooms/:roomId/access", async (req, reply) => {
    const roomId = String((req.params as any).roomId || "");
    const a = roomAccess(roomId);
    const u = member(req);
    const mine = !!u && !!a && a.ownerId === u.id;
    return reply.send({
      ok: true,
      privacy: a?.privacy || "open",
      invited: !!u && !!a && (a.ownerId === u.id || a.allowed.includes(u.id)),
      ...(mine ? { allowed: a!.allowed } : {}),
    });
  });

  app.put(
    "/office/rooms/:roomId/access",
    { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const u = member(req);
      if (!u) return reply.code(401).send({ ok: false, error: "sign_in" });
      const roomId = String((req.params as any).roomId || "");
      if (!ID.test(roomId)) return reply.code(400).send({ ok: false, error: "room" });
      const row = await prisma.room.findUnique({
        where: { id: roomId },
        select: { ownerId: true, lobbyId: true },
      });
      if (!row || row.ownerId !== u.id)
        return reply
          .code(403)
          .send({ ok: false, error: "owner", message: "Only its owner sets that." });
      if (!isOfficeFloor(row.lobbyId))
        return reply.code(403).send({ ok: false, error: "not_a_floor" });
      const b = ((req as any).body || {}) as Record<string, unknown>;
      const privacy = PRIVACIES.includes(b.privacy as Privacy) ? (b.privacy as Privacy) : "open";
      const allowed = (Array.isArray(b.allowed) ? b.allowed : [])
        .map((x) => String(x || ""))
        .filter((x) => ID.test(x) && x !== u.id)
        .slice(0, 200);
      setRoomAccess(
        roomId,
        privacy === "open" && !allowed.length ? null : { privacy, ownerId: u.id, allowed, at: 0 },
      );
      // A member's own office also has its door (lib/officeDoor.ts): making it
      // Open in room setup doesn't open a door set to Knock first, or one shut
      // behind a client.
      const owner = isMyOfficeRoom(roomId) ? ownerOfOffice(roomId) : null;
      const locked = isMyOfficeRoom(roomId)
        ? myOfficeShouldBeLocked(
            owner ? officeOfUser(owner)?.door : null,
            rooms.get(roomId) as any,
            privacy,
          )
        : privacy !== "open";
      try {
        await prisma.room.update({ where: { id: roomId }, data: { locked } });
      } catch (e) {
        swallow(e);
      }
      const live: any = rooms.get(roomId);
      if (live && live.locked !== locked) {
        live.locked = locked;
        broadcast(live, { type: "room:locked", roomId, locked });
        publishState(live);
      }
      return reply.send({ ok: true, privacy, allowed });
    },
  );
}
