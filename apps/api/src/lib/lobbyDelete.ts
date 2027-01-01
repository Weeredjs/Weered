import { forgetRoomMaps } from "./roomMaps";
import { prisma } from "./prisma";
import { log, swallow } from "./logger";
import { leaveRoom, rooms, send } from "./roomState";
import { forgetWeeredHosts } from "./weeredHosts";
import { getSiteConfig, setSiteConfig } from "./siteConfig";
import { logLobbyAudit } from "./lobbyAudit";
import { createNotification } from "./notifications";
import { closeFloor, stopRenewal, uncloseFloor } from "./floorCheckout";
import { forgetFloor } from "./floorForget";
import { moveOfficesOff } from "./officeRows";
import { commonsLobbyId } from "./officeFloors";
import { endLobbyTier } from "./lobbyTierEnd";
import { STRIPE_LIVE_STATUSES } from "./stripeTier";
import { endCall } from "./livekitAdmin";
import { applyLobbyRank } from "./lobbyRankLive";
import { giveRooms } from "./lobbyRooms";

/**
 * Deleting a lobby.
 *
 * A delete hides the lobby everywhere at once: off every list, its address and
 * custom domain released, its invites dead, everyone in its rooms sent out,
 * and its owner's free slot back. For 30 days staff can bring it back and
 * nobody can take its id (the row is still there); then purgeDeletedLobbies
 * erases it and everything filed under its id, so a new lobby that takes the
 * name later starts empty.
 *
 * An owner who deletes their account hands each lobby to its top moderator
 * (highest rank of 3 and up, the longest-standing first); a lobby with none is
 * deleted the same way, and their own place too.
 */
export const HOLD_DAYS = 30;
const HOLD_MS = HOLD_DAYS * 24 * 3600_000;

// Lobbies deleted and not yet erased: read on every room join, so in memory.
const deleted = new Set<string>();
export const isLobbyDeleted = (id?: string | null) => !!id && deleted.has(id);
export const deletedLobbyIds = () => [...deleted];

export async function loadDeletedLobbies() {
  try {
    const rows = await prisma.lobby.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true },
    });
    deleted.clear();
    for (const r of rows) deleted.add(r.id);
  } catch (e) {
    swallow(e);
  }
}

type Who = { id: string; name: string };
type Result = { ok: true } | { ok: false; error: string; message: string };

/** The rooms that belong to a lobby: its own chat, its admin room, the rest. */
async function roomIdsOf(lobbyId: string): Promise<string[]> {
  const rows = await prisma.room
    .findMany({ where: { OR: [{ lobbyId }, { id: lobbyId }] }, select: { id: true } })
    .catch(() => [] as { id: string }[]);
  return [...new Set([...rows.map((r) => r.id), lobbyId, `@admin-${lobbyId}`])];
}

/** Everyone in the lobby's live rooms goes back to the Home Lobby. */
function closeLiveRooms(lobbyId: string, by: string) {
  for (const [rid, room] of [...rooms]) {
    if (room.lobbyId !== lobbyId && rid !== lobbyId && rid !== `@admin-${lobbyId}`) continue;
    for (const s of [...room.sockets]) {
      send(s, { type: "room:closed", roomId: rid, by });
      leaveRoom(s);
    }
    for (const s of [...room.pending.values()].flatMap((set) => [...set])) {
      send(s, { type: "room:closed", roomId: rid, by }); // still at its door
      s.pendingRoomId = undefined;
    }
    rooms.delete(rid);
    void endCall(rid).catch(swallow); // the call is a connection of its own
  }
}

export async function deleteLobby(lobbyId: string, by: Who, note?: string): Promise<Result> {
  const lobby = await prisma.lobby.findUnique({
    where: { id: lobbyId },
    select: {
      id: true,
      name: true,
      unlisted: true,
      subdomain: true,
      featured: true,
      pinned: true,
      customDomain: true,
      deletedAt: true,
    },
  });
  if (!lobby || lobby.deletedAt)
    return { ok: false, error: "not_found", message: "That lobby doesn't exist." };
  const paying = await prisma.lobbyTierSub.count({
    where: { lobbyId, status: { in: STRIPE_LIVE_STATUSES } },
  });
  if (paying > 0)
    return {
      ok: false,
      error: "paying_members",
      message: `${paying} member${paying === 1 ? " pays" : "s pay"} this lobby every month. Their memberships have to end before it can be deleted.`,
    };

  await moveOfficesOff(lobbyId, commonsLobbyId()).catch(swallow);
  const roomIds = await roomIdsOf(lobbyId);
  await prisma.lobby.update({
    where: { id: lobbyId },
    data: {
      deletedAt: new Date(),
      deletedById: by.id,
      deletedRestore: {
        unlisted: lobby.unlisted,
        subdomain: lobby.subdomain,
        featured: lobby.featured,
        pinned: lobby.pinned,
        customDomain: lobby.customDomain,
      },
      unlisted: true,
      subdomain: false,
      featured: false,
      pinned: false,
      customDomain: null,
      domainStatus: null,
      domainVerifiedAt: null,
    },
  });
  deleted.add(lobbyId);
  // A firm's floor: out of the building, and its card isn't charged again.
  await closeFloor(lobbyId).catch((e) => log.error("[lobby delete] floor billing", lobbyId, e));

  // Its invites stop working now, not in 30 days; nobody's recents list it.
  await prisma.invite.deleteMany({ where: { targetId: { in: roomIds } } }).catch(swallow);
  await prisma.recentVisit.deleteMany({ where: { lobbyId } }).catch(swallow);
  if ((await getSiteConfig("featuredLobbyId").catch(() => null)) === lobbyId)
    await setSiteConfig("featuredLobbyId", "").catch(swallow);
  closeLiveRooms(lobbyId, by.name);
  forgetWeeredHosts();
  await logLobbyAudit({
    lobbyId,
    type: "lobby_deleted",
    actorId: by.id,
    actorName: by.name,
    note: note || lobby.name,
  }).catch(swallow);
  return { ok: true };
}

export async function restoreLobby(lobbyId: string, by: Who): Promise<Result> {
  const lobby = await prisma.lobby.findUnique({
    where: { id: lobbyId },
    select: { deletedAt: true, deletedRestore: true },
  });
  if (!lobby?.deletedAt)
    return { ok: false, error: "not_deleted", message: "That lobby isn't deleted." };
  const was: any = lobby.deletedRestore || {};
  // Its custom domain comes back only if nobody has claimed it since.
  const domain =
    was.customDomain &&
    !(await prisma.lobby.findFirst({
      where: { customDomain: was.customDomain },
      select: { id: true },
    }))
      ? String(was.customDomain)
      : null;
  await prisma.lobby.update({
    where: { id: lobbyId },
    data: {
      deletedAt: null,
      deletedById: null,
      deletedRestore: null as any,
      unlisted: !!was.unlisted,
      subdomain: !!was.subdomain,
      featured: !!was.featured,
      pinned: !!was.pinned,
      customDomain: domain,
      domainStatus: domain ? "pending" : null,
    },
  });
  deleted.delete(lobbyId);
  uncloseFloor(lobbyId);
  forgetWeeredHosts();
  await logLobbyAudit({
    lobbyId,
    type: "lobby_restored",
    actorId: by.id,
    actorName: by.name,
  }).catch(swallow);
  return { ok: true };
}

/**
 * Tables that file things under a lobby's id without a link the database
 * follows: erased by hand, so a lobby that takes the name later starts empty.
 * (Everything linked to Lobby goes with it; rooms are only unlinked by the
 * database, so they're removed here too.)
 */
const FILED_BY_LOBBY = [
  "featureRequest",
  "lfgPost",
  "challengeDefinition",
  "tournament",
  "paperAccount",
  "tradingCompetition",
  "windroseBounty",
  "flairContest",
  "forumSection",
  "forumModAction",
  "forumAutoModRule",
  "startggAuth",
  "slippiEntry",
  "musterMember",
  "drill",
  "stationAssignment",
  "station",
  "vaSlotClaim",
  "lobbyTierSub",
  "recentVisit",
] as const;

/** Erase one lobby for good. False when something wouldn't go: it stays held. */
export async function purgeLobby(lobbyId: string): Promise<boolean> {
  let clean = true;
  const roomIds = await roomIdsOf(lobbyId);
  const events = await prisma.event
    .findMany({ where: { lobbyId }, select: { id: true } })
    .catch(() => [] as { id: string }[]);
  for (const model of FILED_BY_LOBBY) {
    try {
      await (prisma as any)[model].deleteMany({ where: { lobbyId } });
    } catch (e) {
      clean = false;
      log.warn(`[lobby purge] ${lobbyId}: ${model} would not clear`, e);
    }
  }
  try {
    await prisma.invite.deleteMany({ where: { targetId: { in: roomIds } } });
    await prisma.room.deleteMany({ where: { id: { in: roomIds } } });
    for (const id of roomIds) await forgetRoomMaps(id);
  } catch (e) {
    clean = false;
    log.warn(`[lobby purge] ${lobbyId}: rooms would not clear`, e);
  }
  // What Reply All files by the floor's address (lib/floorForget.ts): the firm
  // that takes the address next would have been shown the last one's clients.
  try {
    forgetFloor(
      lobbyId,
      roomIds,
      events.map((e) => e.id),
    );
  } catch (e) {
    clean = false;
    log.warn(`[lobby purge] ${lobbyId}: its files would not clear`, e);
  }
  if (!clean) return false;
  try {
    await prisma.lobby.delete({ where: { id: lobbyId } });
    deleted.delete(lobbyId);
    return true;
  } catch (e) {
    log.warn(`[lobby purge] ${lobbyId}: the lobby would not go`, e);
    return false;
  }
}

/** Erase every lobby whose 30 days are up. */
export async function purgeDeletedLobbies(now = Date.now()): Promise<number> {
  const due = await prisma.lobby
    .findMany({
      where: { deletedAt: { lt: new Date(now - HOLD_MS) } },
      select: { id: true },
      take: 50,
    })
    .catch(() => [] as { id: string }[]);
  let n = 0;
  for (const l of due) if (await purgeLobby(l.id)) n++;
  return n;
}

/** A lobby's moderators whose accounts are deleted or banned: not its next owner. */
async function goneAmong(lobbyId: string): Promise<string[]> {
  const mods = await prisma.lobbyMember.findMany({
    where: { lobbyId, roleLevel: { gte: 3 } },
    select: { userId: true },
  });
  const rows = await prisma.user.findMany({
    where: {
      id: { in: mods.map((m) => m.userId) },
      deletedAt: null,
      banned: false,
    },
    select: { id: true },
  });
  const here = new Set(rows.map((r) => r.id));
  return mods.map((m) => m.userId).filter((id) => !here.has(id));
}

/** An owner deleting their account: each lobby to its top moderator, or gone. */
export async function handOffLobbies(userId: string, name: string) {
  const owned = await prisma.lobby
    .findMany({
      where: { ownerId: userId, deletedAt: null },
      select: { id: true, name: true },
    })
    .catch(() => [] as { id: string; name: string }[]);
  for (const l of owned) {
    try {
      const heir = l.id.startsWith("u-")
        ? null
        : await prisma.lobbyMember.findFirst({
            where: {
              lobbyId: l.id,
              userId: { not: userId, notIn: await goneAmong(l.id) },
              roleLevel: { gte: 3 },
            },
            orderBy: [{ roleLevel: "desc" }, { createdAt: "asc" }],
            select: { id: true, userId: true, name: true },
          });
      if (!heir) {
        const r = await deleteLobby(l.id, { id: userId, name }, "owner deleted their account");
        // Its members still pay for it: none of that renews, and the sweep
        // below deletes it when the last paid month is out.
        if (!r.ok && r.error === "paying_members") {
          const subs = await prisma.lobbyTierSub.findMany({
            where: {
              lobbyId: l.id,
              status: { in: STRIPE_LIVE_STATUSES },
              cancelAtPeriodEnd: false,
            },
            select: { userId: true },
          });
          for (const s of subs) await endLobbyTier(l.id, s.userId);
        }
        continue;
      }
      await prisma.$transaction([
        prisma.lobby.update({ where: { id: l.id }, data: { ownerId: heir.userId } }),
        prisma.lobbyMember.update({
          where: { id: heir.id },
          data: { role: "OWNER", roleLevel: 5 },
        }),
        prisma.lobbyMember.deleteMany({ where: { lobbyId: l.id, userId } }),
      ]);
      forgetWeeredHosts();
      applyLobbyRank(l.id, userId, 0);
      applyLobbyRank(l.id, heir.userId, 5);
      await giveRooms(l.id, userId, heir.userId).catch(swallow);
      const paidFloor = await stopRenewal(l.id).catch(() => false);
      await logLobbyAudit({
        lobbyId: l.id,
        type: "owner_handoff",
        actorId: userId,
        actorName: name,
        targetId: heir.userId,
        note: `${heir.name || "their top moderator"} now owns it`,
      }).catch(swallow);
      await createNotification({
        userId: heir.userId,
        type: "SYSTEM",
        title: `You now own ${l.name || l.id}`,
        body: paidFloor
          ? "Its owner deleted their account, and you were its top moderator. It's paid up for now, and you can take over its plan when that ends."
          : "Its owner deleted their account, and you were its top moderator.",
        actionUrl: `/lobby/${encodeURIComponent(l.id)}`,
      }).catch(swallow);
    } catch (e) {
      log.warn(`[lobby handoff] ${l.id}`, e);
    }
  }
}

/** Lobbies whose owner's account is gone and which couldn't be handed on then. */
export async function handOffOrphans(): Promise<void> {
  const owned = await prisma.lobby.findMany({
    where: { deletedAt: null, ownerId: { not: null } },
    distinct: ["ownerId"],
    select: { ownerId: true },
  });
  const owners = await prisma.user.findMany({
    where: { id: { in: owned.map((o) => String(o.ownerId)) }, deletedAt: { not: null } },
    select: { id: true, name: true },
  });
  for (const o of owners) await handOffLobbies(o.id, o.name);
}

let sweeping = false;
export function startLobbyPurgeSweep() {
  if (sweeping) return;
  sweeping = true;
  void loadDeletedLobbies();
  const run = () =>
    void purgeDeletedLobbies()
      .then((n) => n && log.info(`[lobby purge] erased ${n} lobb${n === 1 ? "y" : "ies"}`))
      .catch(swallow)
      .then(() => handOffOrphans())
      .catch(swallow);
  setTimeout(run, 60_000).unref();
  setInterval(run, 6 * 3600_000).unref();
}
