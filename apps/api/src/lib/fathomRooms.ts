// A Fathom case pulled into a room on a Reply All floor (James 2026-12-04: "anyone
// with privileges (roles) high enough can pull cases in rooms to review with
// other team members or clients"). Two ways to show it:
//
//   team    Fathom's team view, minted per viewer under each viewer's own link.
//           Shown only while EVERY person in the room is linked to the case's
//           Fathom workspace; anyone else walking in pauses it for everyone,
//           and it comes back when they leave.
//   client  the case's client deck, as the client's own link shows it, minted
//           on the host's link for whoever is in the room (the client too).
//
// Held in memory: a restart closes every case (they're reopened in a click).
import { linkOf } from "./fathomLink";
import { broadcast, onPresenceChange, rooms } from "./roomState";

export type RoomCase = {
  caseId: string;
  client: string;
  audience: "team" | "client";
  hostId: string;
  hostName: string;
  tenantId: string;
  at: number;
  paused: boolean;
};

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

export function caseFrame(roomId: string, c: RoomCase | null) {
  return c
    ? {
        type: "fathom:case",
        roomId,
        open: true,
        caseId: c.caseId,
        client: c.client,
        audience: c.audience,
        by: c.hostName,
        paused: c.paused,
      }
    : { type: "fathom:case", roomId, open: false };
}

export function setRoomCase(roomId: string, c: RoomCase | null) {
  const room = rooms.get(roomId);
  if (c) {
    c.paused = c.audience === "team" && !teamAllowed(presentIds(room), c.tenantId);
    open.set(roomId, c);
  } else open.delete(roomId);
  if (room) broadcast(room, caseFrame(roomId, c));
}

// Someone came or went: a team view pauses or resumes; an empty room closes it.
onPresenceChange((room: any) => {
  const c = open.get(room.roomId);
  if (!c) return;
  const ids = presentIds(room);
  if (!ids.length) {
    open.delete(room.roomId);
    return;
  }
  if (c.audience !== "team") return;
  const paused = !teamAllowed(ids, c.tenantId);
  if (paused !== c.paused) {
    c.paused = paused;
    broadcast(room, caseFrame(room.roomId, c));
  }
});
