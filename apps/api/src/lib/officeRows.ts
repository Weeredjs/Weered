// The Room behind a member's own office (lib/myOffice.ts).
//
// The office's settings live in a file and its room is a row, and the hourly
// clean-up of empty rooms deleted the row: two of three offices had lost
// theirs when this was found (hardening 2026-12-22), and the next person to
// arrive was made the owner of a blank, unlocked room. The clean-up now leaves
// offices alone, and an office whose row is missing gets it back here: at
// start-up, and whenever its room is loaded.
import { prisma } from "./prisma";
import { log, swallow } from "./logger";
import {
  allOffices,
  isMyOfficeRoom,
  officeOfUser,
  ownerOfOffice,
  saveOffice,
  type MyOffice,
} from "./myOffice";
import { rooms } from "./roomState";

/** Names to try, best first: a floor can't hold two rooms of one name, and the
 *  second Sarah couldn't open an office at all. */
export function officeNames(fullName: string, roomId: string): string[] {
  const parts = String(fullName || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const first = (parts[0] || "My").slice(0, 30);
  const initial = parts.length > 1 ? parts[parts.length - 1].slice(0, 1).toUpperCase() : "";
  return [
    `${first}'s office`,
    ...(initial ? [`${first} ${initial}.'s office`] : []),
    ...[2, 3, 4, 5].map((n) => `${first}'s office ${n}`),
    `${first}'s office ${roomId.slice(-4)}`,
  ];
}

/** Make the office's row: its owner's, on its floor, door shut. False if one is there. */
export async function createOfficeRow(
  userId: string,
  o: MyOffice,
  fullName: string,
): Promise<boolean> {
  for (const name of officeNames(fullName, o.roomId)) {
    try {
      await prisma.room.create({
        data: {
          id: o.roomId,
          name,
          ownerId: userId,
          lobbyId: o.lobbyId,
          locked: true,
          accentColor: o.look?.tint || null,
        },
      });
      return true;
    } catch (e: any) {
      if (e?.code !== "P2002") throw e;
      const there = await prisma.room.findUnique({
        where: { id: o.roomId },
        select: { id: true },
      });
      if (there) return false;
    }
  }
  throw new Error("office_name");
}

/** Move an office's room to the floor in its file, under another name if that
 *  floor has one of this name. */
export async function moveOfficeRow(o: MyOffice, fullName: string): Promise<boolean> {
  for (const name of [undefined, ...officeNames(fullName, o.roomId)]) {
    try {
      await prisma.room.update({
        where: { id: o.roomId },
        data: { lobbyId: o.lobbyId, ...(name ? { name } : {}) },
      });
      const live: any = rooms.get(o.roomId);
      if (live) {
        live.lobbyId = o.lobbyId;
        if (name) live.name = name;
      }
      return true;
    } catch (e: any) {
      if (e?.code !== "P2002") {
        swallow(e);
        return false;
      }
    }
  }
  return false;
}

/** A floor is being deleted: the members' offices pinned to it go back to the
 *  Commons, floating. They're the members', not the floor's. */
export async function moveOfficesOff(floorId: string, to: string): Promise<number> {
  let n = 0;
  if (!to || to === floorId) return 0;
  for (const o of allOffices().filter((x) => x.lobbyId === floorId)) {
    const owner = ownerOfOffice(o.roomId);
    if (!owner) continue;
    const next = { ...o, lobbyId: to, pinned: false };
    const u = await prisma.user
      .findUnique({ where: { id: owner }, select: { name: true } })
      .catch(() => null);
    if (await moveOfficeRow(next, u?.name || "")) {
      const now = officeOfUser(owner);
      if (now) saveOffice(owner, { ...now, lobbyId: to, pinned: false });
      n++;
    }
  }
  return n;
}

/** An office with no row gets it back. True if it did. */
export async function restoreOfficeRow(roomId: string): Promise<boolean> {
  if (!isMyOfficeRoom(roomId)) return false;
  const owner = ownerOfOffice(roomId);
  const o = owner ? officeOfUser(owner) : null;
  if (!owner || !o) return false;
  const [row, user, floor] = await Promise.all([
    prisma.room.findUnique({ where: { id: roomId }, select: { id: true } }),
    prisma.user.findUnique({ where: { id: owner }, select: { name: true, deletedAt: true } }),
    prisma.lobby.findUnique({ where: { id: o.lobbyId }, select: { deletedAt: true } }),
  ]);
  // Not on a floor that's gone: that floor's rooms are deleted for good.
  if (row || !user || user.deletedAt || !floor || floor.deletedAt) return false;
  const made = await createOfficeRow(owner, o, user.name);
  if (made) log.warn("[my-office] its room was missing; made it again", { roomId });
  return made;
}

export async function restoreOffices(): Promise<number> {
  let n = 0;
  for (const o of allOffices()) if (await restoreOfficeRow(o.roomId).catch(swallow)) n++;
  return n;
}
