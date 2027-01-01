// A client who booked a time on a firm's floor, coming in on the link in their
// e-mail (routes/floorCalendar.ts mintPass). Their page is told who they're
// meeting and when with the way in, and whoever they're meeting hears they've
// come. It used to open on the floor's list of rooms with nothing said to either.
import { BoundedMap } from "./boundedMap";
import { sendMail } from "./email";
import { affiliationOf, readAff } from "./floorAffiliation";
import { readCal, timeIn, whenIn } from "./floorCalendar";
import { isFloorPass } from "./guestVisit";
import { officeOfUser } from "./myOffice";
import { createNotification } from "./notifications";
import { active } from "./officeBooking";
import { prisma } from "./prisma";
import { whoHasEmail } from "./verifiedEmail";

type Pass = { createdBy: string; targetId?: string | null; note?: string | null };
export type Booked = {
  with: string;
  /** In words, in the floor's own zone, as the e-mail says it: the whole day, and the time alone. */
  when: string;
  at: string;
  start: string;
  end: string;
  /** The host's own office, when it's on this floor and its door takes callers:
   *  the client waits there, and it sees one client after another. */
  room: string | null;
};
/** Who a booking is with: one of the firm's people, or only the address its
 *  calendar writes to. */
export type Host = { userId: string | null; email: string };

function bookingOf(pass: Pass) {
  const id = isFloorPass(pass) ? /^booking (\S+)$/.exec(String(pass.note || ""))?.[1] : "";
  const cal = id && pass.targetId ? readCal().floors[pass.targetId] : undefined;
  const b = cal?.bookings?.find((x) => x.id === id && active(x));
  return cal && b ? { cal, b } : null;
}

/** Whoever the calendar says it is for. Its address may be a colleague's: the
 *  owner was rung for a client who'd come to see someone else, and the client
 *  was sent to the owner's door (2027-01-01). */
export async function hostOfBooking(
  pass: Pass,
  ownerId: string | null | undefined,
): Promise<Host | null> {
  const x = bookingOf(pass);
  const floor = String(pass.targetId || "");
  if (!x) return null;
  const email = String(x.cal.hostEmail || "").trim();
  if (!email) return { userId: ownerId || null, email: "" };
  const same = (e?: string | null) => String(e || "").toLowerCase() === email.toLowerCase();
  const owner = ownerId
    ? await prisma.user.findUnique({ where: { id: ownerId }, select: { email: true } })
    : null;
  if (ownerId && same(owner?.email)) return { userId: ownerId, email };
  const firm = readAff();
  for (const id of await whoHasEmail(email)) {
    const on = affiliationOf(firm, id);
    if (id === ownerId || (on?.floor === floor && on.who.status === "approved"))
      return { userId: id, email };
  }
  return { userId: null, email };
}

/** What this pass was booked for; null when it isn't a booking's. */
export function bookedOn(pass: Pass, host?: Host | null): Booked | null {
  const x = bookingOf(pass);
  if (!x) return null;
  const office = host?.userId ? officeOfUser(host.userId) : null;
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

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** They're in, around the time they booked: whoever they're meeting is told,
 *  once in a while however often they open the link. By an alert when that's one
 *  of the firm's people here, else by e-mail. "" when nobody was. */
export async function tellHostTheyCame(
  pass: Pass,
  host: Host | null,
  name: string,
  now = Date.now(),
): Promise<"" | "alert" | "mail"> {
  const x = bookingOf(pass);
  const b = bookedOn(pass, host);
  if (!x || !b || !host) return "";
  if (now < Date.parse(b.start) - EARLY_MS || now > Date.parse(b.end)) return "";
  const how = host.userId ? "alert" : host.email ? "mail" : "";
  if (!how || now - (told.get(x.b.id) ?? 0) < AGAIN_MS) return how;
  told.set(x.b.id, now);
  const title = `${name} is here for ${b.at}`;
  const body = "They came in on their booking and are waiting on your floor.";
  const path = b.room
    ? `/room/${encodeURIComponent(b.room)}`
    : `/lobby/${encodeURIComponent(String(pass.targetId))}`;
  const sent = host.userId
    ? await createNotification({
        userId: host.userId,
        type: "SYSTEM",
        title,
        body,
        actionUrl: path,
        site: "ra",
      })
    : (
        await sendMail({
          to: host.email,
          subject: title,
          fromName: "Reply All",
          fromAddress: process.env.CALENDAR_MAIL_FROM || undefined,
          html: `<p>${esc(title)}.</p><p>${body}</p><p><a href="https://replyall.group${path}">Go to the floor</a></p>`,
          text: `${title}.\n\n${body}\n\nGo to the floor: https://replyall.group${path}`,
        })
      ).ok;
  if (sent) return how;
  told.delete(x.b.id); // nobody heard: the next time they open it, try again
  return "";
}
