import { createHash, randomBytes } from "node:crypto";
import { prisma } from "./prisma";
import { rooms } from "./roomState";
import { swallow } from "./logger";

/**
 * Which visit a guest is on (hardening 2026-12-22).
 *
 * A guest gets a new account each time they go through a door: another floor,
 * the same link again. A room's ban and kick are kept by account, so going
 * through the door again, under any name, walked past both. A guest's
 * usernameKey now says which visit and which link they came on:
 *
 *   guest_<visit>_<the link's id>_<random>
 *
 * Every account of one visit answers for the others' bans and kicks. A link
 * made for one person (a booking's, an RSVP's) is always the same visit; a link
 * for many starts a new one each time it's opened, since it's a new person as
 * far as anyone can tell, and its owner can delete it.
 */
export const NO_LINK = "door";

/** The maker of a floor's own passes (routes/floorCalendar.ts mintPass). They
 *  belong to the floor, so they outlive a change of owner. */
export const floorMaker = (lobbyId: string) => `floor:${lobbyId}`;
export const isFloorPass = (inv: { createdBy: string }) => inv.createdBy.startsWith("floor:");

/** Made for one person: a floor's own pass, or one from before they were marked. */
const forOnePerson = (inv: { createdBy: string; note?: string | null; maxUses: number }) =>
  isFloorPass(inv) || (inv.maxUses === 10 && /^(booking|rsvp) \S/.test(String(inv.note || "")));

export type Visit = { visit: string; link: string };

export const newVisit = (link = NO_LINK): Visit => ({
  visit: randomBytes(6).toString("hex"),
  link,
});

export function visitByLink(inv: {
  id: string;
  token: string;
  createdBy: string;
  note?: string | null;
  maxUses: number;
}): Visit {
  if (!forOnePerson(inv)) return newVisit(inv.id);
  return {
    visit: createHash("sha256").update(`visit:${inv.token}`).digest("hex").slice(0, 12),
    link: inv.id,
  };
}

export const guestKeyFor = (v: Visit) =>
  `guest_${v.visit}_${v.link}_${randomBytes(6).toString("hex")}`;

/** The visit in a guest's usernameKey; null for a guest from before this. */
export function visitOf(usernameKey: string | null | undefined): Visit | null {
  const m = /^guest_([0-9a-f]{12})_([A-Za-z0-9-]{1,64})_[0-9a-f]{12}$/.exec(usernameKey || "");
  return m ? { visit: m[1], link: m[2] } : null;
}

/** The visit a guest who is already in is on. */
export async function visitOfGuest(userId: string): Promise<Visit | null> {
  const u = await prisma.user
    .findUnique({ where: { id: userId }, select: { usernameKey: true, isGuest: true } })
    .catch(() => null);
  return u?.isGuest ? visitOf(u.usernameKey) : null;
}

/** Put this visit's bans and running kicks on its newest account. `was` is the
 *  account they came with, when it's from before visits were kept. */
export async function carryBans(userId: string, v: Visit, was?: string): Promise<void> {
  const before = await prisma.user.findMany({
    where: { usernameKey: { startsWith: `guest_${v.visit}_` }, isGuest: true, id: { not: userId } },
    select: { id: true },
    take: 200,
  });
  const ids = [...before.map((x) => x.id), ...(was ? [was] : [])];
  if (!ids.length) return;
  const bans = await prisma.roomBan.findMany({
    where: { userId: { in: ids } },
    select: { roomId: true },
  });
  if (bans.length)
    await prisma.roomBan
      .createMany({
        data: [...new Set(bans.map((b) => b.roomId))].map((roomId) => ({ roomId, userId })),
        skipDuplicates: true,
      })
      .catch(swallow);
  // The rooms that are open now, whose bans and kicks are in memory.
  for (const room of rooms.values()) {
    if (ids.some((id) => room.banned?.has(id))) room.banned.add(userId);
    const until = Math.max(0, ...ids.map((id) => room.kickedUntil?.get(id) || 0));
    if (until > Date.now()) (room.kickedUntil ||= new Map()).set(userId, until);
  }
}

/** Did this guest come on a link for many that still lets people in? Whoever
 *  bans them is told: only deleting the link keeps it from being opened again. */
export async function cameOnOpenLink(userId: string): Promise<boolean> {
  const v = await visitOfGuest(userId);
  if (!v || v.link === NO_LINK) return false;
  const inv = await prisma.invite.findUnique({ where: { id: v.link } }).catch(() => null);
  if (!inv || forOnePerson(inv)) return false;
  if (inv.expiresAt && inv.expiresAt.getTime() < Date.now()) return false;
  return inv.maxUses <= 0 || inv.uses < inv.maxUses;
}
