// A Fathom case pulled into a room on a Reply All floor (James 2026-12-04: "anyone
// with privileges (roles) high enough can pull cases in rooms to review with
// other team members or clients"). Two ways to show it:
//
//   team    Fathom's team view, minted per viewer under each viewer's own link.
//           Shown only while EVERY person in the room is linked to the case's
//           Fathom workspace; anyone else walking in pauses it for everyone,
//           and it comes back when they leave.
//   client  the case's client deck, as the client's own link shows it, minted
//           on the host's link for whoever is in the room when it's opened (the
//           client too). Someone who walks in after that waits for the host's
//           yes, one tap; anyone let in at a locked door has had it.
//
// Whoever isn't shown the case isn't told whose it is either.
// Held in memory: a restart closes every case (they're reopened in a click).
import { linkOf } from "./fathomLink";
import { onPresenceChange, rooms, send } from "./roomState";

export type RoomCase = {
  caseId: string;
  client: string;
  audience: "team" | "client";
  hostId: string;
  hostName: string;
  tenantId: string;
  at: number;
  paused: boolean;
  /** Client deck: who it has been shown to. */
  shown: Set<string>;
  /** Told "not now". Asked about again if they leave and come back. */
  notNow: Set<string>;
};
type NewCase = Omit<RoomCase, "shown" | "notNow">;

const open = new Map<string, RoomCase>();

export function roomCase(roomId: string): RoomCase | null {
  return open.get(roomId) || null;
}

/** The people in a room, not the house's own voices. */
export function presentIds(room: any): string[] {
  return [...(room?.users?.keys?.() || [])].filter((id: string) => id && id !== "operator");
}

/** Whether everyone here may see this case's team view. */
export function teamAllowed(ids: string[], tenantId: string, link = linkOf): boolean {
  return ids.length > 0 && ids.every((id) => link(id)?.tenantId === tenantId);
}

const onTeam = (c: RoomCase, id: string, link = linkOf) =>
  id === c.hostId || link(id)?.tenantId === c.tenantId;

/** Whether this person may see what's open here. */
export function maySee(c: RoomCase, id: string, locked: boolean, link = linkOf): boolean {
  return onTeam(c, id, link) || (c.audience === "client" && (locked || c.shown.has(id)));
}

/** Who walked in after the deck was opened and hasn't been answered yet. */
export function waitingOn(room: any, c: RoomCase, link = linkOf) {
  if (c.audience !== "client") return [];
  return presentIds(room)
    .filter((id) => !maySee(c, id, !!room.locked, link) && !c.notNow.has(id))
    .map((id) => ({ id, name: String(room.users.get(id)?.name || "Someone").slice(0, 60) }));
}

/** What's open, as this person is told it. */
export function caseFrame(roomId: string, c: RoomCase | null, viewerId: string, link = linkOf) {
  if (!c) return { type: "fathom:case", roomId, open: false };
  const room: any = rooms.get(roomId);
  const sees = maySee(c, viewerId, !!room?.locked, link);
  return {
    type: "fathom:case",
    roomId,
    open: true,
    caseId: sees ? c.caseId : "",
    client: sees ? c.client : "",
    audience: c.audience,
    by: c.hostName,
    paused: c.paused,
    wait: c.audience === "client" && !sees,
    asking: room && onTeam(c, viewerId, link) ? waitingOn(room, c, link) : [],
  };
}

function tell(room: any, c: RoomCase | null) {
  for (const s of room.sockets) send(s, caseFrame(room.roomId, c, s.user?.id || ""));
}

export function setRoomCase(roomId: string, fresh: NewCase | null) {
  const room = rooms.get(roomId);
  let c: RoomCase | null = null;
  if (fresh) {
    const ids = presentIds(room);
    c = { ...fresh, shown: new Set(ids), notNow: new Set() };
    c.paused = c.audience === "team" && !teamAllowed(ids, c.tenantId);
    open.set(roomId, c);
  } else open.delete(roomId);
  if (room) tell(room, c);
}

/** The case's team answers for someone who walked in. False when it isn't theirs to say. */
export function answerFor(roomId: string, byId: string, userId: string, yes: boolean): boolean {
  const c = open.get(roomId);
  const room: any = rooms.get(roomId);
  if (!c || !room || c.audience !== "client" || !onTeam(c, byId)) return false;
  if (yes) {
    c.shown.add(userId);
    c.notNow.delete(userId);
  } else c.notNow.add(userId);
  tell(room, c);
  return true;
}

// Someone came or went: a team view pauses or resumes, a client deck asks about
// whoever is new; an empty room closes it.
onPresenceChange((room: any) => {
  const c = open.get(room.roomId);
  if (!c) return;
  const ids = presentIds(room);
  if (!ids.length) {
    open.delete(room.roomId);
    return;
  }
  if (c.audience === "team") {
    const paused = !teamAllowed(ids, c.tenantId);
    if (paused === c.paused) return;
    c.paused = paused;
  } else {
    // Let in at a locked door, they keep it if the door is opened later.
    if (room.locked) for (const id of ids) c.shown.add(id);
    for (const id of c.notNow) if (!ids.includes(id)) c.notNow.delete(id);
  }
  tell(room, c);
});
