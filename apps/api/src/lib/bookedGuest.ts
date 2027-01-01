// A client who booked a time on a firm's floor, coming in on the link in their
// e-mail (routes/floorCalendar.ts mintPass). Their page is told who they're
// meeting and when with the way in, and the floor's owner hears they've come.
// It used to open on the floor's list of rooms with nothing said to either.
import { BoundedMap } from "./boundedMap";
import { readCal, timeIn, whenIn } from "./floorCalendar";
import { isFloorPass } from "./guestVisit";
import { swallow } from "./logger";
import { officeOfUser } from "./myOffice";
import { createNotification } from "./notifications";
import { active } from "./officeBooking";

type Pass = { createdBy: string; targetId?: string | null; note?: string | null };
export type Booked = {
  with: string;
  /** In words, in the floor's own zone, as the e-mail says it: the whole day, and the time alone. */
  when: string;
  at: string;
  start: string;
  end: string;
  /** The owner's own office, when it's on this floor and its door takes callers:
   *  the client waits there, and it sees one client after another. */
  room: string | null;
};

function bookingOf(pass: Pass) {
  const id = isFloorPass(pass) ? /^booking (\S+)$/.exec(String(pass.note || ""))?.[1] : "";
  const cal = id && pass.targetId ? readCal().floors[pass.targetId] : undefined;
  const b = cal?.bookings?.find((x) => x.id === id && active(x));
  return cal && b ? { cal, b } : null;
}

/** What this pass was booked for; null when it isn't a booking's. */
export function bookedOn(pass: Pass, ownerId?: string | null): Booked | null {
  const x = bookingOf(pass);
  if (!x) return null;
  const office = ownerId ? officeOfUser(ownerId) : null;
  const room =
    office && office.lobbyId === pass.targetId && office.pinned && office.door !== "dnd"
      ? office.roomId
      : null;
  const tz = x.cal.settings?.tz;
  return {
    with: x.cal.hostName,
    when: whenIn(x.b.start, tz),
    at: timeIn(x.b.start, tz),
    start: x.b.start,
    end: x.b.end,
    room,
  };
}

/** How early someone may come and still be told of. */
const EARLY_MS = 60 * 60_000;
const AGAIN_MS = 20 * 60_000;
const told = new BoundedMap<string, number>(5_000);

/** They're in, around the time they booked: the floor's owner is told, once in a
 *  while however often they open the link. True when the owner knows. */
export async function tellOwnerTheyCame(
  pass: Pass,
  ownerId: string | null | undefined,
  name: string,
  now = Date.now(),
): Promise<boolean> {
  const x = bookingOf(pass);
  const b = bookedOn(pass, ownerId);
  if (!x || !b || !ownerId) return false;
  if (now < Date.parse(b.start) - EARLY_MS || now > Date.parse(b.end)) return false;
  if (now - (told.get(x.b.id) ?? 0) < AGAIN_MS) return true;
  told.set(x.b.id, now);
  await createNotification({
    userId: ownerId,
    type: "SYSTEM",
    title: `${name} is here for ${b.at}`,
    body: "They came in on their booking and are waiting on your floor.",
    actionUrl: b.room
      ? `/room/${encodeURIComponent(b.room)}`
      : `/lobby/${encodeURIComponent(String(pass.targetId))}`,
    site: "ra",
  }).catch(swallow);
  return true;
}
