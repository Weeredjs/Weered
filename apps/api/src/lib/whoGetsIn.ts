import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { swallow } from "./logger";
import { canAccessStaff, getGlobalRole } from "./lobbyAuth";
import { roleHere } from "./floorStaff";
import { lobbyLevelOf } from "./lobbyAccess";
import { isInvited } from "./officeRoomAccess";
import { isMyOfficeRoom } from "./myOffice";
import { isOfficeRoom } from "./officeRooms";
import { canEnterPlace, isPlaceId } from "../routes/places";

/**
 * Who gets into a community. Its owner picks the way in (open to anyone, by
 * approval, with a password, or paid), and that holds for all of it: the chat,
 * the rooms and their calls, the board, the group finder and who is online.
 * Anything that shows or changes what is inside asks here.
 */

/** Someone signed in, a guest on a pass, or nobody. */
type Person = { id?: string; guest?: boolean; host?: boolean; scope?: any } | null | undefined;

/** Why not. A member's place has a gate of its own (routes/places.ts). */
export type KeptOut = "join_first" | "place_gated";

const WHY: Record<KeptOut, string> = {
  join_first: "That's for members. The community's page says how to join.",
  place_gated: "Whoever lives here decides who comes in.",
};

/** What keeps this person out of a community, or null when they may be in it:
 *  it's open, they came in the way its owner asks, they're its guest for the
 *  visit, or they're staff. A lookup that fails is a no. */
export async function keptOut(
  person: Person,
  lobby: string | { id: string; joinMode: string } | null | undefined,
): Promise<KeptOut | null> {
  const lobbyId = typeof lobby === "string" ? lobby : lobby?.id;
  if (!lobbyId) return null;
  const id = person?.guest || person?.host ? undefined : person?.id;
  const no: KeptOut = isPlaceId(lobbyId) ? "place_gated" : "join_first";
  try {
    if (no === "place_gated") {
      const globalRole = id ? String(await getGlobalRole(id)) : undefined;
      return (await canEnterPlace(id ? { id, globalRole } : null, lobbyId)) ? null : no;
    }
    const mode =
      typeof lobby === "object" && lobby
        ? lobby.joinMode
        : (await prisma.lobby.findUnique({ where: { id: lobbyId }, select: { joinMode: true } }))
            ?.joinMode;
    if (!mode || mode === "OPEN") return null;
    if (!id) return person?.scope?.lobby === lobbyId ? null : no;
    if (canAccessStaff(roleHere(await getGlobalRole(id), id, lobbyId) as any)) return null;
    return (await lobbyLevelOf(id, lobbyId)) > 0 ? null : no;
  } catch (e) {
    swallow(e);
    return no;
  }
}

/** The same at one room's door. A member's own office and the office's meeting
 *  rooms have doors of their own, and someone on a room's own list was let into
 *  it by name. A community's chat is the room with its id. */
export async function keptOutOfRoom(
  person: Person,
  roomId: string,
  lobbyId?: string | null,
): Promise<KeptOut | null> {
  if (isMyOfficeRoom(roomId) || isOfficeRoom(roomId)) return null;
  if (person?.id && isInvited(roomId, person.id)) return null;
  return keptOut(person, lobbyId || roomId);
}

/** For a route: answers the request when they're kept out, and says so. */
export async function membersOnly(
  reply: any,
  lobby: Parameters<typeof keptOut>[1],
  person: Person,
): Promise<boolean> {
  const no = await keptOut(person, lobby);
  if (no) reply.code(403).send({ ok: false, error: no, message: WHY[no] });
  return !!no;
}

/** Of these people, those who may see what is inside. */
export async function thoseInside(
  lobbyId: string | null | undefined,
  ids: string[],
): Promise<Set<string>> {
  const lobby =
    lobbyId && ids.length
      ? await prisma.lobby
          .findUnique({ where: { id: lobbyId }, select: { id: true, joinMode: true } })
          .catch(() => null)
      : null;
  const may = await Promise.all(ids.map(async (id) => !(await keptOut({ id }, lobby || lobbyId))));
  return new Set(ids.filter((_, i) => may[i]));
}

// The lists that run across communities leave out what is inside one this
// person isn't in.

/** The communities whose rooms and threads a list may show them. */
export const openTo = (userId?: string | null): Prisma.LobbyWhereInput => ({
  OR: [
    { joinMode: "OPEN" },
    ...(userId ? [{ ownerId: userId }, { members: { some: { userId } } }] : []),
  ],
});

/** Threads on a board they may read, the site's own among them. */
export const readableBy = (userId?: string | null): Prisma.ForumPostWhereInput => ({
  OR: [{ lobbyId: null }, { lobby: openTo(userId) }],
});

/** openTo, for a query by hand that calls the community `l`. */
export const openToSql = (userId?: string | null) => Prisma.sql`(
  l."joinMode" = 'OPEN' OR l."ownerId" = ${userId || ""} OR EXISTS (
    SELECT 1 FROM "LobbyMember" lm WHERE lm."lobbyId" = l.id AND lm."userId" = ${userId || ""}
  ))`;
