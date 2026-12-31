// My office routes (lib/myOffice.ts).
//
//   GET   /office/mine            the member's own office, or none yet
//   POST  /office/mine            open it (once): { lobbyId? } the floor to pin it to
//   PATCH /office/mine            { door?, mode?, text?, pin? }  pin: a floor id, or "" to float
//   GET   /office/member-status?ids=     the office status of members who have an office
//   GET   /office/spots?userId=          a member's favourite spots, for their card
//   PUT   /office/spots                  { roomIds }  set mine (up to three)
//
// Members only, except the status read, which says nothing about anyone who
// hasn't opened an office (no one's Weered presence is shown through it).
import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma";
import { log, swallow } from "../lib/logger";
import { isUserOnline } from "../lib/notifications";
import { rooms, broadcast, officeDoorWant, publishState, pingFloorsOf } from "../lib/roomState";
import { commonsLobbyId, isOfficeFloor } from "../lib/officeFloors";
import { lobbyLevelOf } from "../lib/lobbyAccess";
import { listedFor } from "../lib/officeRoomAccess";
import { createOfficeRow, moveOfficeRow, restoreOfficeRow } from "../lib/officeRows";
import {
  DOORS,
  STATUS_MODES,
  cleanLook,
  cleanStatusText,
  newOfficeRoomId,
  ownerOfOffice,
  officeOfUser,
  saveOffice,
  saveSpots,
  spotsOf,
  shownStatus,
  type Door,
  type MyOffice,
  type StatusMode,
} from "../lib/myOffice";

type Opts = {
  authFromHeader: (h?: string) => { id: string; name?: string; guest?: boolean } | null;
};

const ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Who is in an office now, its owner apart. */
function whoIsIn(roomId: string, ownerId: string) {
  const users: Map<string, any> | undefined = (rooms.get(roomId) as any)?.users;
  let others = 0;
  let owner = false;
  for (const uid of users?.keys() || []) {
    if (uid === "operator") continue;
    if (uid === ownerId) owner = true;
    else others++;
  }
  return { owner, others };
}

/** A floor the member may pin their office to: the Commons, or one they belong to. */
async function mayPinTo(userId: string, lobbyId: string): Promise<boolean> {
  if (!ID.test(lobbyId) || !isOfficeFloor(lobbyId)) return false;
  if (lobbyId === commonsLobbyId()) return true;
  return (await lobbyLevelOf(userId, lobbyId).catch(() => 0)) >= 1;
}

/** The room follows the office: its floor and its door. Turning the door to
 *  Open with a client inside leaves it shut until they've gone (lib/officeDoor.ts). */
async function applyToRoom(o: MyOffice, ownerName: string) {
  await restoreOfficeRow(o.roomId).catch(swallow);
  const live: any = rooms.get(o.roomId);
  const locked = officeDoorWant(o.roomId, live);
  // The door first and by itself, so a floor that refuses the move can't leave
  // it open.
  await prisma.room.update({ where: { id: o.roomId }, data: { locked } }).catch(swallow);
  await moveOfficeRow(o, ownerName);
  if (!live) return;
  if (live.locked !== locked) {
    live.locked = locked;
    broadcast(live, { type: "room:locked", roomId: o.roomId, locked });
  }
  publishState(live);
}

export default async function myOfficeRoutes(app: FastifyInstance, opts: Opts) {
  const member = (req: any) => {
    const u = opts.authFromHeader(req.headers.authorization);
    return u && !(u as any).guest && !(u as any).isGuest ? u : null;
  };

  const view = async (userId: string, o: MyOffice | null) => {
    if (!o) return { ok: true, office: null };
    const row = await prisma.room
      .findUnique({ where: { id: o.roomId }, select: { name: true } })
      .catch(() => null);
    const floor = await prisma.lobby
      .findUnique({ where: { id: o.lobbyId }, select: { name: true } })
      .catch(() => null);
    return {
      ok: true,
      office: {
        roomId: o.roomId,
        name: row?.name || "My office",
        lobbyId: o.lobbyId,
        floorName: floor?.name || "",
        pinned: o.pinned,
        door: o.door,
        mode: o.mode,
        text: o.text,
        look: o.look || null,
        status: shownStatus(o, isUserOnline(userId), whoIsIn(o.roomId, userId)),
      },
    };
  };

  app.get("/office/mine", async (req, reply) => {
    const u = member(req);
    if (!u) return reply.send({ ok: true, office: null, signedIn: false });
    return reply.send(await view(u.id, officeOfUser(u.id)));
  });

  app.post(
    "/office/mine",
    { config: { rateLimit: { max: 10, timeWindow: "10 minutes" } } },
    async (req, reply) => {
      const u = member(req);
      if (!u) return reply.code(401).send({ ok: false, error: "sign_in" });
      const have = officeOfUser(u.id);
      if (have) return reply.send(await view(u.id, have));
      const want = String(((req as any).body || {}).lobbyId || "");
      const pinned = !!want && (await mayPinTo(u.id, want));
      const lobbyId = pinned ? want : commonsLobbyId();
      if (!lobbyId) return reply.code(503).send({ ok: false, error: "no_floor" });
      let roomId = newOfficeRoomId();
      for (let i = 0; i < 3; i++) {
        const clash = await prisma.room.findUnique({ where: { id: roomId }, select: { id: true } });
        if (!clash) break;
        roomId = newOfficeRoomId();
      }
      const o: MyOffice = {
        roomId,
        lobbyId,
        pinned,
        door: "knock",
        mode: "auto",
        text: "",
        at: Date.now(),
      };
      await createOfficeRow(u.id, o, String(u.name || ""));
      saveOffice(u.id, o);
      await applyToRoom(o, String(u.name || ""));
      log.info("[my-office] opened", { pinned });
      return reply.send(await view(u.id, o));
    },
  );

  app.patch(
    "/office/mine",
    { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const u = member(req);
      if (!u) return reply.code(401).send({ ok: false, error: "sign_in" });
      const cur = officeOfUser(u.id);
      if (!cur) return reply.code(404).send({ ok: false, error: "no_office" });
      const b = ((req as any).body || {}) as Record<string, unknown>;
      const next: MyOffice = { ...cur };
      if (b.door !== undefined) {
        if (!DOORS.includes(b.door as Door))
          return reply.code(400).send({ ok: false, error: "door" });
        next.door = b.door as Door;
      }
      if (b.mode !== undefined) {
        if (!STATUS_MODES.includes(b.mode as StatusMode))
          return reply.code(400).send({ ok: false, error: "mode" });
        next.mode = b.mode as StatusMode;
      }
      if (b.text !== undefined) next.text = cleanStatusText(b.text);
      if (b.look !== undefined) next.look = cleanLook(b.look);
      if (b.pin !== undefined) {
        const pin = String(b.pin || "");
        // Off the floor for real: it kept the old floor's id, so that floor's
        // bans and its closing still reached it.
        if (!pin) {
          next.pinned = false;
          next.lobbyId = commonsLobbyId() || cur.lobbyId;
        } else if (await mayPinTo(u.id, pin)) {
          next.lobbyId = pin;
          next.pinned = true;
        } else
          return reply
            .code(403)
            .send({ ok: false, error: "floor", message: "Pin it to a floor you belong to." });
      }
      saveOffice(u.id, next);
      // The office's colour is the room's own accent, so it tints the room for
      // everyone in it, live.
      if (next.look && next.look.tint !== (cur.look?.tint || "")) {
        const accentColor = next.look.tint || null;
        await prisma.room
          .update({ where: { id: next.roomId }, data: { accentColor } })
          .catch(swallow);
        const live: any = rooms.get(next.roomId);
        if (live) live.accentColor = accentColor || undefined;
      }
      if (next.door !== cur.door) {
        const live = rooms.get(next.roomId);
        if (live) live.lockHeld = false; // the door they just chose is the one that counts
      }
      if (next.door !== cur.door || next.lobbyId !== cur.lobbyId)
        await applyToRoom(next, String(u.name || ""));
      else {
        const live: any = rooms.get(next.roomId);
        if (live) publishState(live);
      }
      // Their status, live on whichever floor they're on (lib/roomState.ts).
      if (next.mode !== cur.mode || next.text !== cur.text) pingFloorsOf(u.id);
      return reply.send(await view(u.id, next));
    },
  );

  // How an office is done up, for whoever walks in (OfficeDecor.tsx).
  app.get(
    "/office/look/:roomId",
    { config: { rateLimit: { max: 120, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const roomId = String((req.params as any)?.roomId || "");
      const owner = ownerOfOffice(roomId);
      const o = owner ? officeOfUser(owner) : null;
      reply.header("Cache-Control", "no-store");
      return reply.send({ ok: true, look: o?.look || null });
    },
  );

  app.get(
    "/office/member-status",
    { config: { rateLimit: { max: 120, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const ids = String((req.query as any)?.ids || "")
        .split(",")
        .map((s) => s.trim())
        .filter((s) => ID.test(s))
        .slice(0, 80);
      const out: Record<string, { state: string; label: string; roomId: string }> = {};
      for (const id of ids) {
        const o = officeOfUser(id);
        if (o) out[id] = shownStatus(o, isUserOnline(id), whoIsIn(o.roomId, id));
      }
      reply.header("Cache-Control", "no-store");
      return reply.send({ ok: true, statuses: out });
    },
  );

  /** Rooms that may be a favourite spot: on a Reply All floor, not a private room. */
  const spotRows = async (ids: string[]) => {
    if (!ids.length) return [];
    const rows = await prisma.room.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, lobbyId: true },
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    return ids
      .map((id) => byId.get(id))
      .filter((r): r is { id: string; name: string; lobbyId: string | null } => !!r)
      .filter((r) => isOfficeFloor(r.lobbyId) && listedFor(r.id, null));
  };

  app.get(
    "/office/spots",
    { config: { rateLimit: { max: 120, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const userId = String((req.query as any)?.userId || "");
      if (!ID.test(userId)) return reply.send({ ok: true, spots: [] });
      const rows = await spotRows(spotsOf(userId));
      return reply.send({
        ok: true,
        spots: rows.map((r) => ({
          roomId: r.id,
          name: r.name || "Room",
          here: whoIsIn(r.id, "").others,
        })),
      });
    },
  );

  app.put(
    "/office/spots",
    { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const u = member(req);
      if (!u) return reply.code(401).send({ ok: false, error: "sign_in" });
      const want = (
        Array.isArray(((req as any).body || {}).roomIds) ? (req as any).body.roomIds : []
      )
        .map((x: unknown) => String(x || ""))
        .filter((x: string) => ID.test(x))
        .slice(0, 3);
      const rows = await spotRows(want);
      saveSpots(
        u.id,
        rows.map((r) => r.id),
      );
      return reply.send({
        ok: true,
        spots: rows.map((r) => ({ roomId: r.id, name: r.name || "Room" })),
      });
    },
  );
}
