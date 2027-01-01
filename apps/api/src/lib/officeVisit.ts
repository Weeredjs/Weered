// A visitor sits down in an office: a member's own, or a consult room.
//
// lib/officeSeats.ts says whose meeting it is. This clears up after the last
// one before the next client sees any of it: the questions, the hands up and
// the stage, and whatever was put up while that meeting ran (a file on the
// screen, a client's deck, a video or a page). What the office's owner puts up
// between two meetings stays, for the client it was put up for.
import { screenOf, setScreen } from "./arsenal";
import { roomCase, setRoomCase } from "./fathomRooms";
import { peopleInCall, removeFromVoice } from "./livekitAdmin";
import { swallow } from "./logger";
import {
  givenUpSeats,
  hasSeat,
  isPrivateOffice,
  isVisitor,
  lastMeetingEnded,
  visitorArrives,
} from "./officeSeats";
import { prisma } from "./prisma";
import { broadcast, isModOrOwner, rooms } from "./roomState";

type Visitor = { id: string; isGuest?: boolean };

/** Call it before they're added to the room. Does nothing for anyone but an office's visitor. */
export function visitorSitsDown(
  roomId: string,
  room: any,
  person: Visitor,
  now = Date.now(),
): void {
  if (!isPrivateOffice(roomId) || !isVisitor(roomId, person)) return;
  for (const id of givenUpSeats(roomId, room, person.id, now))
    void removeFromVoice(roomId, id).catch(swallow);
  if (!visitorArrives(roomId, room, person.id, now)) return;

  room.qa = undefined;
  room.voiceQueue?.clear();
  room.voiceSpeakers?.clear();
  const ended = lastMeetingEnded(roomId);
  const file = screenOf(roomId);
  if (file && file.at <= ended) setScreen(roomId, null);
  const deck = roomCase(roomId);
  if (deck && deck.at <= ended) setRoomCase(roomId, null);
  // With nobody in to see it, the stage is cleared whoever set it.
  const stage = room.activeModule;
  if (stage && (!room.users.size || (stage.setAt ?? 0) <= ended)) {
    room.activeModule = null;
    room.ytState = null;
    broadcast(room, { type: "module:state", roomId, activeModule: null } as any);
  } else if (!stage) room.ytState = null;

  void clearCall(roomId).catch(swallow);
}

/**
 * Visitors in this office's call with no place in its room. They left, or their
 * page did, and the call was joined again on a pass that still worked. Whoever
 * helps run the room is left alone: their call may start before their page has.
 */
export async function strayVisitors(roomId: string, userIds: string[]): Promise<string[]> {
  const room = rooms.get(roomId);
  if (!room || !isPrivateOffice(roomId)) return [];
  const away = userIds.filter(
    (id) => !room.users.has(id) && !hasSeat(roomId, id) && !isModOrOwner(room, id),
  );
  if (!away.length) return [];
  const people = await prisma.user.findMany({
    where: { id: { in: away } },
    select: { id: true, isGuest: true },
  });
  return people.filter((u) => isVisitor(roomId, u)).map((u) => u.id);
}

/** A new meeting: nobody from the last one is still in its call. */
async function clearCall(roomId: string): Promise<void> {
  for (const id of await strayVisitors(roomId, await peopleInCall(roomId)))
    await removeFromVoice(roomId, id);
}
