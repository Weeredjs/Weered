// Reply All floors' calendars (lib/floorCalendar.ts).
//
// Booking a time with a floor:
// - GET    /floors/:id/calendar               open times; the host also gets
//                                             the bookings, settings and feed
// - POST   /floors/:id/calendar/book          book one (anyone, when it's open)
// - POST   /floors/:id/calendar/settings      host: open, who, hours, zone
// - DELETE /floors/:id/calendar/booking/:bid  host: cancel (they're told)
// - POST   /floors/calendar/cancel            the visitor cancels, by their key
// - GET    /floors/calendar/feed/:token       the host's feed (Outlook, Google)
// A floor's events:
// - GET    /lobbies/:id/events/rsvps          counts, and which are mine
// - POST   /events/:id/rsvp                   I'm going (invite + reminders)
// - DELETE /events/:id/rsvp                   not going after all
// - POST   /events/rsvp/cancel                the same, by the mail's key
// - GET    /events/:id/ics                    add it to a calendar
// - POST   /lobbies/:id/events/:eventId/invite  host: invite the floor's members
//
// Mail goes from CALENDAR_MAIL_FROM (calendar@replyall.group once the domain
// is verified with the mail service), else Weered's own signed address, under
// the floor's name. Invites are PUBLISH: a calendar adds them as they are.
import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma";
import { sendMail } from "../lib/email";
import { swallow } from "../lib/logger";
import { refusedHere } from "../lib/lobbyBanGate";
import { isOfficeFloor } from "../lib/officeFloors";
import { floorMaker } from "../lib/guestVisit";
import { active, book, icsCalendar, icsEvent, openSlots, type Booking } from "../lib/officeBooking";
import {
  addRsvp,
  applyFloorSettings,
  asStore,
  capital,
  dayWord,
  dueReminders,
  feedFor,
  floorCal,
  newKey,
  readCal,
  readFeed,
  timeIn,
  whenIn,
  writeCal,
  zoneName,
  type FloorBooking,
  type FloorCal,
  type Rsvp,
  reminderLine,
} from "../lib/floorCalendar";

const ORIGIN = "https://replyall.group";
const UID_DOMAIN = "replyall.group";
const floorUrl = (id: string) => `${ORIGIN}/lobby/${encodeURIComponent(id)}`;
const bookUrl = (id: string) => `${floorUrl(id)}/book`;
const eventsUrl = (id: string) => `${floorUrl(id)}?view=events`;
const calFrom = () => process.env.CALENDAR_MAIL_FROM || undefined;
/** The way in for someone the mail is for: their own guest link when they have
 *  one (Reply All is accounts only), else the floor (members sign in). */
const comeIn = (id: string, pass?: string) =>
  pass ? `${ORIGIN}/invite/${encodeURIComponent(pass)}` : floorUrl(id);

/** A guest link to the floor for one booked person or one RSVP, good until an
 *  hour after it ends. The floor's own, whoever owns it by then
 *  (lib/guestVisit.ts). */
async function mintPass(f: { id: string; ownerId: string | null }, untilMs: number, note: string) {
  if (!f.ownerId) return undefined;
  try {
    const inv = await prisma.invite.create({
      data: {
        type: "GUEST",
        targetId: f.id,
        createdBy: floorMaker(f.id),
        note: note.slice(0, 200),
        maxUses: 10,
        expiresAt: new Date(untilMs + 3600_000),
      },
      select: { token: true },
    });
    return inv.token;
  } catch (e) {
    swallow(e);
    return undefined;
  }
}
const dropPass = (token?: string) =>
  token ? prisma.invite.deleteMany({ where: { token } }).catch(swallow) : Promise.resolve();
/** Bookings a floor takes from the public in a day, at most. */
const PUBLIC_PER_DAY = 25;
/** Members one "Invite the floor" reaches, at most. */
const MAX_INVITES = 500;

type Opts = { authFromHeader: (h?: string) => any };

const esc = (s: string) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!,
  );
const first = (name: string) => (name.trim().split(/\s+/)[0] || name).slice(0, 40);

// --- Mail ---------------------------------------------------------------------

/** Reply All's letter: the floor's name at the top, plain words, its link. */
function letter(floor: string, paras: string[], foot: string): string {
  return `<!DOCTYPE html><html><body style="margin:0;background:#eef2f7;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#13233a;padding:28px 14px">
<table role="presentation" width="100%" style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #d9e1ec;border-radius:10px;overflow:hidden">
<tr><td style="background:#0a1d35;padding:16px 24px;color:#fff;font-size:16px;font-weight:700">${esc(floor)}<span style="color:#EF9F27;font-weight:600;font-size:12px;letter-spacing:.12em;text-transform:uppercase;margin-left:10px">on Reply All</span></td></tr>
<tr><td style="padding:22px 24px 8px;font-size:15px;line-height:1.6">${paras.map((p) => `<p style="margin:0 0 14px">${p}</p>`).join("")}</td></tr>
<tr><td style="padding:12px 24px 18px;border-top:1px solid #e6ecf3;font-size:12.5px;line-height:1.5;color:#5b6b80">${foot}</td></tr>
</table></body></html>`;
}
const button = (href: string, label: string) =>
  `<a href="${esc(href)}" style="display:inline-block;background:#EF9F27;color:#14121F;text-decoration:none;font-weight:700;padding:10px 18px;border-radius:8px">${esc(label)}</a>`;

async function mail(m: {
  to: string;
  floor: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  ics?: string;
}) {
  await sendMail({
    to: m.to,
    subject: m.subject,
    html: m.html,
    text: m.text,
    fromName: `${m.floor} via Reply All`,
    fromAddress: calFrom(),
    ...(m.replyTo ? { replyTo: m.replyTo } : {}),
    ...(m.ics
      ? {
          attachments: [
            {
              filename: "invite.ics",
              content: m.ics,
              contentType: "text/calendar; charset=utf-8; method=PUBLISH",
            },
          ],
        }
      : {}),
  }).catch(swallow);
}

// --- The floor ------------------------------------------------------------------

type Floor = {
  id: string;
  name: string;
  ownerId: string | null;
  logoUrl?: string | null;
  accent?: string | null;
};

async function floorOf(id: string): Promise<Floor | null> {
  if (!isOfficeFloor(id)) return null;
  const l = await prisma.lobby.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      ownerId: true,
      deletedAt: true,
      logoUrl: true,
      accentColor: true,
    },
  });
  return l && !l.deletedAt
    ? {
        id: l.id,
        name: l.name || l.id,
        ownerId: l.ownerId,
        logoUrl: l.logoUrl,
        accent: l.accentColor,
      }
    : null;
}

/** Where the floor's copy of a booking goes: the address set, else the owner's. */
async function hostAddress(f: Floor, cal: FloorCal): Promise<string> {
  if (cal.hostEmail) return cal.hostEmail;
  if (!f.ownerId) return "";
  const u = await prisma.user.findUnique({ where: { id: f.ownerId }, select: { email: true } });
  return u?.email || "";
}

// --- Bookings: the words ----------------------------------------------------------

const bookingEvent = (f: Floor, cal: FloorCal, b: FloorBooking, forHost: boolean) =>
  icsEvent(b, {
    summary: forHost ? `${b.name}, booked on ${f.name}` : `${cal.hostName}, ${f.name}`,
    description: forHost
      ? `${b.name} <${b.email}>${b.note ? `\n\n${b.note}` : ""}\n\nThe floor: ${floorUrl(f.id)}`
      : `When it's time, come to ${f.name} on Reply All: ${comeIn(f.id, b.pass)}\n\nNeed a different time? Reply to the email.`,
    location: forHost ? floorUrl(f.id) : comeIn(f.id, b.pass),
    uidDomain: UID_DOMAIN,
  });

async function mailBooked(f: Floor, cal: FloorCal, b: FloorBooking) {
  const tz = cal.settings.tz;
  const when = whenIn(b.start, tz);
  const host = await hostAddress(f, cal);
  const cancel = `${bookUrl(f.id)}?cancel=${b.key}`;
  await mail({
    to: b.email,
    floor: f.name,
    replyTo: host || undefined,
    subject: `Booked: ${when}`,
    html: letter(
      f.name,
      [
        `Hi ${esc(first(b.name))},`,
        `You're booked with <b>${esc(cal.hostName)}</b> on <b>${esc(when)}</b>.`,
        `When it's time, come to the floor. No app to install.`,
        button(comeIn(f.id, b.pass), `Go to ${f.name}`),
        `The invite is attached for your calendar. We'll remind you before it starts.`,
      ],
      `Need a different time? Reply to this email. Can't make it? <a href="${esc(cancel)}" style="color:#5b6b80">Cancel the booking</a>.`,
    ),
    text: `Hi ${first(b.name)},\n\nYou're booked with ${cal.hostName} on ${when}.\n\nWhen it's time, come to the floor: ${comeIn(f.id, b.pass)}\n\nThe invite is attached for your calendar. We'll remind you before it starts.\n\nNeed a different time? Reply to this email. Can't make it? Cancel here: ${cancel}`,
    ics: icsCalendar([bookingEvent(f, cal, b, false)], f.name, "PUBLISH"),
  });
  if (host)
    await mail({
      to: host,
      floor: f.name,
      replyTo: b.email,
      subject: `Booked: ${b.name}, ${when}`,
      html: letter(
        f.name,
        [
          `<b>${esc(b.name)}</b> (${esc(b.email)}) booked <b>${esc(when)}</b>.`,
          ...(b.note ? [`“${esc(b.note)}”`] : []),
          `It's on your floor's calendar. Reply to write to them.`,
          button(bookUrl(f.id), "Open the calendar"),
        ],
        `Sent by Reply All for ${esc(f.name)}.`,
      ),
      text: `${b.name} (${b.email}) booked ${when}.${b.note ? `\n\n"${b.note}"` : ""}\n\nIt's on your floor's calendar: ${bookUrl(f.id)}\nReply to write to them.`,
      ics: icsCalendar([bookingEvent(f, cal, b, true)], f.name, "PUBLISH"),
    });
}

async function mailCancelled(f: Floor, cal: FloorCal, b: FloorBooking, by: "host" | "visitor") {
  const when = whenIn(b.start, cal.settings.tz);
  const host = await hostAddress(f, cal);
  if (by === "host")
    await mail({
      to: b.email,
      floor: f.name,
      replyTo: host || undefined,
      subject: `Cancelled: ${when}`,
      html: letter(
        f.name,
        [
          `Hi ${esc(first(b.name))},`,
          `${esc(cal.hostName)} had to cancel your time on <b>${esc(when)}</b>. Sorry for the shuffle.`,
          `Pick a new time, or reply to this email.`,
          button(bookUrl(f.id), "Pick a new time"),
          `Please delete the old invite from your calendar.`,
        ],
        `Sent by Reply All for ${esc(f.name)}.`,
      ),
      text: `Hi ${first(b.name)},\n\n${cal.hostName} had to cancel your time on ${when}. Sorry for the shuffle.\n\nPick a new time: ${bookUrl(f.id)}\nor reply to this email.\n\nPlease delete the old invite from your calendar.`,
    });
  else if (host)
    await mail({
      to: host,
      floor: f.name,
      replyTo: b.email,
      subject: `Cancelled: ${b.name}, ${when}`,
      html: letter(
        f.name,
        [
          `<b>${esc(b.name)}</b> cancelled their time on <b>${esc(when)}</b>. The slot is open again.`,
        ],
        `Sent by Reply All for ${esc(f.name)}.`,
      ),
      text: `${b.name} cancelled their time on ${when}. The slot is open again.`,
    });
}

async function mailBookingReminder(
  f: Floor,
  cal: FloorCal,
  b: FloorBooking,
  kind: "day" | "soon",
  to: "visitor" | "host",
) {
  const tz = cal.settings.tz;
  const host = await hostAddress(f, cal);
  if (to === "host") {
    if (!host) return;
    await mail({
      to: host,
      floor: f.name,
      replyTo: b.email,
      subject: `In 15 minutes: ${b.name}`,
      html: letter(
        f.name,
        [
          `<b>${esc(b.name)}</b> is booked at <b>${esc(timeIn(b.start, tz))}</b>.`,
          button(floorUrl(f.id), "Go to the floor"),
        ],
        `Sent by Reply All for ${esc(f.name)}.`,
      ),
      text: `${b.name} is booked at ${timeIn(b.start, tz)}.\n\nThe floor: ${floorUrl(f.id)}`,
    });
    return;
  }
  const soon = kind === "soon";
  const subject = soon
    ? `Starting in 15 minutes: ${cal.hostName}`
    : `${capital(dayWord(b.start, tz))} at ${timeIn(b.start, tz)}: ${cal.hostName}`;
  const bold = (s: string) => `<b>${esc(s)}</b>`;
  const [day, at] = [dayWord(b.start, tz), timeIn(b.start, tz)];
  await mail({
    to: b.email,
    floor: f.name,
    replyTo: host || undefined,
    subject,
    html: letter(
      f.name,
      [
        `Hi ${esc(first(b.name))},`,
        reminderLine(soon, bold(cal.hostName), bold(at), day),
        button(comeIn(f.id, b.pass), `Go to ${f.name}`),
      ],
      `Can't make it? Reply to this email, or <a href="${esc(`${bookUrl(f.id)}?cancel=${b.key}`)}" style="color:#5b6b80">cancel the booking</a>.`,
    ),
    text: `Hi ${first(b.name)},\n\n${reminderLine(soon, cal.hostName, at, day)}\n\nThe floor: ${comeIn(f.id, b.pass)}\n\nCan't make it? Reply to this email.`,
  });
}

// --- Events: the words -------------------------------------------------------------

type Ev = {
  id: string;
  title: string;
  description: string;
  startsAt: Date;
  endsAt: Date | null;
  createdAt: Date;
  lobbyId: string | null;
};

const evEnd = (e: Ev) => e.endsAt || new Date(e.startsAt.getTime() + 60 * 60_000);

function eventIcs(e: Ev, floorName: string): string[] {
  const asBooking: Booking = {
    id: e.id,
    start: e.startsAt.toISOString(),
    end: evEnd(e).toISOString(),
    name: "",
    email: "",
    by: "host",
    createdAt: e.createdAt.toISOString(),
  };
  const link = e.lobbyId ? floorUrl(e.lobbyId) : ORIGIN;
  return icsEvent(asBooking, {
    summary: `${e.title} · ${floorName}`,
    description: `${e.description ? `${e.description}\n\n` : ""}On ${floorName}: ${link}`,
    location: link,
    uidDomain: `events.${UID_DOMAIN}`,
  });
}

async function mailRsvp(f: Floor, e: Ev, r: Rsvp, tz?: string) {
  const when = whenIn(e.startsAt.toISOString(), tz);
  await mail({
    to: r.email,
    floor: f.name,
    subject: `You're going: ${e.title}`,
    html: letter(
      f.name,
      [
        `Hi ${esc(first(r.name))},`,
        `You're on the list for <b>${esc(e.title)}</b>, ${esc(when)}.`,
        ...(e.description ? [esc(e.description)] : []),
        `The invite is attached for your calendar. We'll remind you the day before and as it starts.`,
        button(comeIn(f.id, r.pass), `Go to ${f.name}`),
      ],
      `Can't make it? <a href="${esc(`${eventsUrl(f.id)}&unrsvp=${r.key}`)}" style="color:#5b6b80">Take me off the list</a>.`,
    ),
    text: `Hi ${first(r.name)},\n\nYou're on the list for ${e.title}, ${when}.\n\nThe invite is attached for your calendar. We'll remind you the day before and as it starts.\n\nThe floor: ${comeIn(f.id, r.pass)}\n\nCan't make it? ${eventsUrl(f.id)}&unrsvp=${r.key}`,
    ics: icsCalendar([eventIcs(e, f.name)], f.name, "PUBLISH"),
  });
}

async function mailEventReminder(f: Floor, e: Ev, r: Rsvp, kind: "day" | "soon", tz?: string) {
  const at = timeIn(e.startsAt.toISOString(), tz);
  const soon = kind === "soon";
  const day = dayWord(e.startsAt.toISOString(), tz);
  await mail({
    to: r.email,
    floor: f.name,
    subject: soon ? `Starting at ${at}: ${e.title}` : `${capital(day)} at ${at}: ${e.title}`,
    html: letter(
      f.name,
      [
        `Hi ${esc(first(r.name))},`,
        soon
          ? `<b>${esc(e.title)}</b> starts at <b>${esc(at)}</b>. Come up to the floor.`
          : `A reminder: <b>${esc(e.title)}</b> is ${day} at <b>${esc(at)}</b>.`,
        button(comeIn(f.id, r.pass), `Go to ${f.name}`),
      ],
      `Can't make it? <a href="${esc(`${eventsUrl(f.id)}&unrsvp=${r.key}`)}" style="color:#5b6b80">Take me off the list</a>.`,
    ),
    text: `Hi ${first(r.name)},\n\n${e.title} ${soon ? "starts" : `is ${day}`} at ${at}.\n\nThe floor: ${comeIn(f.id, r.pass)}`,
  });
}

/** The floor moved an event, or called it off: whoever said they'd come hears
 *  it, and their guest link follows the new time. Nobody was told, and the link
 *  died an hour after the old one (hardening 2026-12-22). */
export async function eventChanged(
  before: Ev & { status: string },
  after: (Ev & { status: string }) | null,
): Promise<void> {
  if (before.status !== "PUBLISHED" || !before.lobbyId) return;
  const f = await floorOf(before.lobbyId);
  if (!f) return;
  const c = readCal();
  const list = c.rsvps[before.id] || [];
  const tz = c.floors[f.id]?.settings?.tz;
  const on = after?.status === "PUBLISHED";
  const done = after?.status === "COMPLETED";
  const moved = !!after && after.startsAt.getTime() !== before.startsAt.getTime();
  const longer = !!after && evEnd(after).getTime() !== evEnd(before).getTime();
  if (on && !moved && !longer) return;
  const passes = list.map((r) => r.pass).filter((p): p is string => !!p);
  if (on) {
    if (moved) for (const r of list) r.reminded1dAt = r.reminded15At = undefined;
    if (moved && list.length) writeCal(c);
    if (passes.length)
      await prisma.invite.updateMany({
        where: { token: { in: passes } },
        data: { expiresAt: new Date(evEnd(after!).getTime() + 3600_000) },
      });
    if (!moved || after!.startsAt.getTime() < Date.now()) return;
  } else {
    if (list.length || c.invited[before.id]) {
      delete c.rsvps[before.id];
      delete c.invited[before.id];
      writeCal(c);
    }
    // It was held: pressing Complete told everyone who came that it was
    // cancelled, and shut their links with people still in the room.
    if (done) return;
    if (passes.length) await prisma.invite.deleteMany({ where: { token: { in: passes } } });
    if (evEnd(before).getTime() < Date.now()) return;
  }
  const was = whenIn(before.startsAt.toISOString(), tz);
  const now = on ? whenIn(after!.startsAt.toISOString(), tz) : "";
  const title = on ? after!.title : before.title;
  for (const r of list) {
    const off = `${eventsUrl(f.id)}&unrsvp=${r.key}`;
    await mail({
      to: r.email,
      floor: f.name,
      subject: on ? `New time: ${title}` : `Cancelled: ${title}`,
      html: letter(
        f.name,
        on
          ? [
              `Hi ${esc(first(r.name))},`,
              `<b>${esc(title)}</b> has moved. It was ${esc(was)}; it's now <b>${esc(now)}</b>.`,
              `The new invite is attached for your calendar. Your link still works.`,
              button(comeIn(f.id, r.pass), `Go to ${f.name}`),
            ]
          : [
              `Hi ${esc(first(r.name))},`,
              `<b>${esc(title)}</b>, ${esc(was)}, has been cancelled.`,
              `Please delete the old invite from your calendar.`,
            ],
        on
          ? `Can't make it now? <a href="${esc(off)}" style="color:#5b6b80">Take me off the list</a>.`
          : `Sent by Reply All for ${esc(f.name)}.`,
      ),
      text: on
        ? `Hi ${first(r.name)},\n\n${title} has moved. It was ${was}; it's now ${now}.\n\nThe new invite is attached for your calendar. Your link still works: ${comeIn(f.id, r.pass)}\n\nCan't make it now? ${off}`
        : `Hi ${first(r.name)},\n\n${title}, ${was}, has been cancelled.\n\nPlease delete the old invite from your calendar.`,
      ...(on ? { ics: icsCalendar([eventIcs(after!, f.name)], f.name, "PUBLISH") } : {}),
    });
    await new Promise((go) => setTimeout(go, 250)); // gentle on the mail service
  }
}

async function mailInvite(f: Floor, e: Ev, to: { name: string; email: string }, tz?: string) {
  const when = whenIn(e.startsAt.toISOString(), tz);
  await mail({
    to: to.email,
    floor: f.name,
    subject: `You're invited: ${e.title}`,
    html: letter(
      f.name,
      [
        `Hi ${esc(first(to.name || "there"))},`,
        `${esc(f.name)} invites you to <b>${esc(e.title)}</b>, ${esc(when)}.`,
        ...(e.description ? [esc(e.description)] : []),
        button(eventsUrl(f.id), "I'm going"),
        `The invite is attached for your calendar.`,
      ],
      `You're getting this because you're a member of ${esc(f.name)} on Reply All.`,
    ),
    text: `Hi ${first(to.name || "there")},\n\n${f.name} invites you to ${e.title}, ${when}.\n\nSay you're going: ${eventsUrl(f.id)}\n\nYou're getting this because you're a member of ${f.name} on Reply All.`,
    ics: icsCalendar([eventIcs(e, f.name)], f.name, "PUBLISH"),
  });
}

// --- Routes ------------------------------------------------------------------------

export default async function floorCalendarRoutes(app: FastifyInstance, opts: Opts) {
  const { authFromHeader } = opts;
  const userOf = (req: any) => {
    const u = authFromHeader((req.headers as any)?.authorization);
    return u && !u.guest ? u : null;
  };

  /** The signed-in person runs this floor: its owner or an admin. */
  async function isHost(req: any, f: Floor): Promise<boolean> {
    const u = userOf(req);
    return !!u && runsFloor(f, u.id);
  }
  async function runsFloor(f: Floor, userId: string): Promise<boolean> {
    if (f.ownerId === userId) return true;
    const m = await prisma.lobbyMember.findUnique({
      where: { lobbyId_userId: { lobbyId: f.id, userId } },
      select: { roleLevel: true },
    });
    return (m?.roleLevel ?? 0) >= 4;
  }

  const hostView = (req: any, f: Floor, cal: FloorCal) => {
    const now = Date.now();
    return {
      bookings: cal.bookings
        .filter((b) => active(b) && Date.parse(b.end) > now - 3600_000)
        .sort((a, b) => a.start.localeCompare(b.start))
        .map(({ key: _k, ...b }) => b),
      settings: { ...cal.settings, feedKey: undefined },
      hostEmail: cal.hostEmail,
      feed: `${ORIGIN}/api/floors/calendar/feed/${feedFor(cal.settings.feedKey, userOf(req)!.id)}.ics`,
    };
  };

  app.get("/floors/:id/calendar", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const f = await floorOf(String((req.params as any).id || ""));
    if (!f) return reply.code(404).send({ ok: false, error: "not_found" });
    const host = await isHost(req, f);
    const c = readCal();
    const known = !!c.floors[f.id];
    const cal = floorCal(c, f.id, f.name);
    if (host && !known) writeCal(c); // keep the feed's key from the first look
    return reply.send({
      ok: true,
      floor: { id: f.id, name: f.name, logoUrl: f.logoUrl || null, accent: f.accent || null },
      open: cal.open,
      hostName: cal.hostName,
      slotMin: cal.settings.slotMin,
      tz: cal.settings.tz || "America/Halifax",
      zone: zoneName(cal.settings.tz),
      slots: cal.open || host ? openSlots(asStore(cal)) : [],
      host,
      // The owner makes the floor's guest links (routes/invites.ts GUEST).
      owner: !!f.ownerId && userOf(req)?.id === f.ownerId,
      ...(host ? hostView(req, f, cal) : {}),
    });
  });

  app.post(
    "/floors/:id/calendar/book",
    { config: { rateLimit: { max: 6, timeWindow: "1 hour" } } },
    async (req, reply) => {
      const f = await floorOf(String((req.params as any).id || ""));
      if (!f) return reply.code(404).send({ ok: false, error: "not_found" });
      const body: any = req.body || {};
      const host = await isHost(req, f);
      const c = readCal();
      const cal = floorCal(c, f.id, f.name);
      if (!host) {
        if (!cal.open) return reply.code(403).send({ ok: false, error: "closed" });
        if (typeof body.website === "string" && body.website.trim())
          return reply.code(400).send({ ok: false, error: "rejected" });
        const day = Date.now() - 86400_000;
        const today = cal.bookings.filter(
          (b) => b.by === "visitor" && Date.parse(b.createdAt) > day,
        ).length;
        if (today >= PUBLIC_PER_DAY)
          return reply.code(429).send({ ok: false, error: "calendar_full" });
      }
      const store = asStore(cal);
      const r = book(store, {
        start: body.start,
        name: body.name,
        email: body.email,
        note: body.note,
        by: host ? "host" : "visitor",
      });
      if (!r.ok) return reply.code(409).send(r);
      cal.bookings = store.bookings;
      const b = r.booking as FloorBooking;
      b.key = newKey();
      // Held at once (no await between the clash check and the write, so two
      // visitors can't both take one slot); the door pass is attached after,
      // to a fresh read, and dropped if the booking went in the meantime.
      writeCal(c);
      const pass = await mintPass(f, Date.parse(b.end), `booking ${b.id}`);
      const c2 = readCal();
      const held = c2.floors[f.id]?.bookings.find((x) => x.id === b.id && active(x));
      if (held) {
        held.pass = pass;
        b.pass = pass;
        writeCal(c2);
      } else void dropPass(pass);
      void mailBooked(f, cal, b);
      return reply.send({ ok: true, booking: { start: b.start, end: b.end } });
    },
  );

  app.post("/floors/:id/calendar/settings", async (req, reply) => {
    const f = await floorOf(String((req.params as any).id || ""));
    if (!f) return reply.code(404).send({ ok: false, error: "not_found" });
    if (!(await isHost(req, f))) return reply.code(403).send({ ok: false, error: "host_only" });
    const c = readCal();
    const cal = applyFloorSettings(floorCal(c, f.id, f.name), req.body);
    writeCal(c);
    return reply.send({
      ok: true,
      open: cal.open,
      hostName: cal.hostName,
      ...hostView(req, f, cal),
    });
  });

  app.delete("/floors/:id/calendar/booking/:bid", async (req, reply) => {
    const f = await floorOf(String((req.params as any).id || ""));
    if (!f) return reply.code(404).send({ ok: false, error: "not_found" });
    if (!(await isHost(req, f))) return reply.code(403).send({ ok: false, error: "host_only" });
    const c = readCal();
    const cal = floorCal(c, f.id, f.name);
    const b = cal.bookings.find((x) => x.id === String((req.params as any).bid) && active(x));
    if (!b) return reply.code(404).send({ ok: false, error: "not_found" });
    b.cancelledAt = new Date().toISOString();
    writeCal(c);
    void dropPass(b.pass);
    if (Date.parse(b.start) > Date.now()) void mailCancelled(f, cal, b, "host");
    return reply.send({ ok: true });
  });

  app.post(
    "/floors/calendar/cancel",
    { config: { rateLimit: { max: 20, timeWindow: "1 hour" } } },
    async (req, reply) => {
      const key = String((req.body as any)?.key || "");
      if (key.length < 20) return reply.code(404).send({ ok: false, error: "not_found" });
      const c = readCal();
      for (const [id, cal] of Object.entries(c.floors)) {
        const b = cal.bookings.find((x) => x.key === key);
        if (!b) continue;
        if (!active(b)) return reply.send({ ok: true, already: true });
        if (Date.parse(b.start) <= Date.now())
          return reply.code(409).send({ ok: false, error: "past" });
        b.cancelledAt = new Date().toISOString();
        writeCal(c);
        void dropPass(b.pass);
        const f = await floorOf(id);
        if (f) void mailCancelled(f, cal, b, "visitor");
        return reply.send({ ok: true, when: b.start });
      }
      return reply.code(404).send({ ok: false, error: "not_found" });
    },
  );

  // The host's feed: Outlook (Add calendar → From internet) or Google (Other
  // calendars → From URL). The address is one person's, and works while they
  // run the floor.
  app.get("/floors/calendar/feed/:token", async (req, reply) => {
    const key = String((req.params as any).token || "").replace(/\.ics$/, "");
    if (key.length < 20) return reply.code(404).send("Not found");
    const c = readCal();
    const hit = readFeed(c, key);
    const f = hit && (await floorOf(hit.floorId));
    if (!f || !(await runsFloor(f, hit.userId))) return reply.code(404).send("Not found");
    const cal = floorCal(c, f.id, f.name);
    const since = Date.now() - 60 * 86400_000;
    const bookings = cal.bookings
      .filter((b) => Date.parse(b.end) > since)
      .map((b) => bookingEvent(f, cal, b, true));
    const events = await prisma.event.findMany({
      where: { lobbyId: f.id, status: "PUBLISHED", startsAt: { gte: new Date(since) } },
      orderBy: { startsAt: "asc" },
      take: 200,
    });
    reply.header("Content-Type", "text/calendar; charset=utf-8");
    reply.header("Cache-Control", "no-store");
    return reply.send(
      icsCalendar([...bookings, ...events.map((e) => eventIcs(e as Ev, f.name))], f.name),
    );
  });

  // --- Events ---

  app.get("/lobbies/:id/events/rsvps", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const id = String((req.params as any).id || "");
    const events = await prisma.event.findMany({
      where: {
        lobbyId: id,
        status: "PUBLISHED",
        startsAt: { gte: new Date(Date.now() - 86400_000) },
      },
      select: { id: true },
      take: 100,
    });
    const c = readCal();
    const u = userOf(req);
    const counts: Record<string, number> = {};
    const mine: string[] = [];
    for (const e of events) {
      const list = c.rsvps[e.id] || [];
      counts[e.id] = list.length;
      if (u && list.some((r) => r.userId === u.id)) mine.push(e.id);
    }
    return reply.send({
      ok: true,
      counts,
      mine,
      invited: Object.fromEntries(
        events.filter((e) => c.invited[e.id]).map((e) => [e.id, c.invited[e.id]]),
      ),
      mail: isOfficeFloor(id),
    });
  });

  const eventOf = async (id: string) => {
    const e = await prisma.event.findUnique({ where: { id } });
    return e && e.status === "PUBLISHED" && e.lobbyId ? (e as Ev & { status: string }) : null;
  };

  app.post(
    "/events/:id/rsvp",
    { config: { rateLimit: { max: 12, timeWindow: "1 hour" } } },
    async (req, reply) => {
      const e = await eventOf(String((req.params as any).id || ""));
      if (!e) return reply.code(404).send({ ok: false, error: "not_found" });
      if (e.startsAt.getTime() < Date.now() - 3600_000)
        return reply.code(409).send({ ok: false, error: "past" });
      const f = await floorOf(e.lobbyId!);
      if (!f) return reply.code(404).send({ ok: false, error: "not_found" });
      const body: any = req.body || {};
      const u = userOf(req);
      let who: { userId?: string; name: unknown; email: unknown };
      if (u) {
        if (await refusedHere(reply, e.lobbyId, u.id)) return reply;
        const acct = await prisma.user.findUnique({
          where: { id: u.id },
          select: { email: true, name: true },
        });
        who = { userId: u.id, name: acct?.name || u.name, email: acct?.email || body.email };
      } else {
        if (typeof body.website === "string" && body.website.trim())
          return reply.code(400).send({ ok: false, error: "rejected" });
        who = { name: body.name, email: body.email };
      }
      const c = readCal();
      const r = addRsvp(c, e.id, who);
      if (!r.ok) return reply.code(400).send(r);
      writeCal(c);
      // The guest's door pass goes on after, to a fresh read (as bookings).
      if (r.fresh && !r.rsvp.userId) {
        const pass = await mintPass(f, evEnd(e).getTime(), `rsvp ${e.id}`);
        const c2 = readCal();
        const mine = (c2.rsvps[e.id] || []).find((x) => x.key === r.rsvp.key);
        if (mine) {
          mine.pass = pass;
          r.rsvp.pass = pass;
          writeCal(c2);
        } else void dropPass(pass);
      }
      const cal = c.floors[f.id];
      if (r.fresh) void mailRsvp(f, e, r.rsvp, cal?.settings?.tz);
      return reply.send({ ok: true, count: (c.rsvps[e.id] || []).length });
    },
  );

  app.delete(
    "/events/:id/rsvp",
    { config: { rateLimit: { max: 30, timeWindow: "1 hour" } } },
    async (req, reply) => {
      const u = userOf(req);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const id = String((req.params as any).id || "");
      const c = readCal();
      const list = Object.hasOwn(c.rsvps, id) ? c.rsvps[id] : [];
      const others = list.filter((r) => r.userId !== u.id);
      // Not on it: nothing changes, and nothing is written.
      if (others.length < list.length) {
        c.rsvps[id] = others;
        writeCal(c);
      }
      return reply.send({ ok: true, count: others.length });
    },
  );

  app.post(
    "/events/rsvp/cancel",
    { config: { rateLimit: { max: 20, timeWindow: "1 hour" } } },
    async (req, reply) => {
      const key = String((req.body as any)?.key || "");
      if (key.length < 20) return reply.code(404).send({ ok: false, error: "not_found" });
      const c = readCal();
      for (const [id, list] of Object.entries(c.rsvps)) {
        const i = list.findIndex((r) => r.key === key);
        if (i < 0) continue;
        const [gone] = list.splice(i, 1);
        writeCal(c);
        void dropPass(gone?.pass);
        return reply.send({ ok: true, eventId: id });
      }
      return reply.send({ ok: true, already: true });
    },
  );

  app.get("/events/:id/ics", async (req, reply) => {
    const id = String((req.params as any).id || "").replace(/\.ics$/, "");
    const e = await eventOf(id);
    if (!e) return reply.code(404).send("Not found");
    const l = await prisma.lobby.findUnique({ where: { id: e.lobbyId! }, select: { name: true } });
    const name = l?.name || e.lobbyId!;
    reply.header("Content-Type", "text/calendar; charset=utf-8");
    reply.header(
      "Content-Disposition",
      `attachment; filename="${e.title.replace(/[^\w .-]+/g, "").slice(0, 60) || "event"}.ics"`,
    );
    return reply.send(icsCalendar([eventIcs(e, name)], name, "PUBLISH"));
  });

  app.post(
    "/lobbies/:id/events/:eventId/invite",
    { config: { rateLimit: { max: 10, timeWindow: "1 hour" } } },
    async (req, reply) => {
      const f = await floorOf(String((req.params as any).id || ""));
      if (!f) return reply.code(404).send({ ok: false, error: "not_found" });
      if (!(await isHost(req, f))) return reply.code(403).send({ ok: false, error: "host_only" });
      const e = await eventOf(String((req.params as any).eventId || ""));
      if (!e || e.lobbyId !== f.id) return reply.code(404).send({ ok: false, error: "not_found" });
      if (e.startsAt.getTime() < Date.now())
        return reply.code(409).send({ ok: false, error: "past" });
      if (readCal().invited[e.id])
        return reply
          .code(409)
          .send({ ok: false, error: "already_invited", at: readCal().invited[e.id] });
      const me = userOf(req);
      const members = await prisma.lobbyMember.findMany({
        where: { lobbyId: f.id, NOT: { userId: me?.id || "" } },
        select: { userId: true, name: true },
        take: MAX_INVITES,
      });
      const users = await prisma.user.findMany({
        where: { id: { in: members.map((m) => m.userId) }, banned: false, email: { not: null } },
        select: { id: true, email: true },
      });
      // Check and mark on one fresh read, no await between: two clicks of
      // "Invite" send one round of mail.
      const c = readCal();
      if (c.invited[e.id])
        return reply.code(409).send({ ok: false, error: "already_invited", at: c.invited[e.id] });
      const going = new Set((c.rsvps[e.id] || []).map((r) => r.userId).filter(Boolean));
      const byId = new Map(members.map((m) => [m.userId, m.name]));
      const to = users.filter((u) => u.email && !going.has(u.id));
      c.invited[e.id] = new Date().toISOString();
      writeCal(c);
      const tz = c.floors[f.id]?.settings?.tz;
      void (async () => {
        for (const u of to) {
          await mailInvite(f, e, { name: byId.get(u.id) || "", email: u.email! }, tz);
          await new Promise((r) => setTimeout(r, 250)); // gentle on the mail service
        }
      })().catch(swallow);
      return reply.send({ ok: true, invited: to.length });
    },
  );

  // --- Reminders: every five minutes, each one once ---

  // Two steps (2026-12-08 hardening): look up the floors and events first,
  // then mark and write on ONE fresh read with no await between. Holding a copy
  // across the lookups erased any booking, cancel or RSVP made meanwhile.
  const remind = async () => {
    const now = Date.now();
    const peek = readCal();
    const floors = new Map<string, Floor | null>();
    for (const [id, cal] of Object.entries(peek.floors))
      if (cal.bookings.some((b) => active(b) && Date.parse(b.start) > now))
        floors.set(id, (await floorOf(id)) ?? null);
    const rsvpIds = Object.keys(peek.rsvps).filter((k) => peek.rsvps[k]?.length);
    const events = rsvpIds.length
      ? ((await prisma.event.findMany({
          where: {
            id: { in: rsvpIds },
            status: "PUBLISHED",
            startsAt: { gt: new Date(now), lte: new Date(now + 25 * 3600_000) },
          },
        })) as Ev[])
      : [];
    for (const e of events)
      if (e.lobbyId && !floors.has(e.lobbyId))
        floors.set(e.lobbyId, (await floorOf(e.lobbyId)) ?? null);

    const c = readCal();
    let changed = false;
    for (const [id, cal] of Object.entries(c.floors)) {
      const due = cal.bookings.filter((b) => active(b) && Date.parse(b.start) > now);
      if (!due.length) continue;
      const f = floors.get(id);
      if (!f) continue;
      for (const b of due) {
        const start = Date.parse(b.start);
        const made = Date.parse(b.createdAt);
        const kinds = dueReminders(start, made, { day: b.remindedAt, soon: b.reminded15At }, now);
        const hostSoon =
          !b.hostRemindedAt && start - now <= 15 * 60_000 && start - made >= 30 * 60_000;
        if (!kinds.length && !hostSoon) continue;
        for (const k of kinds) {
          if (k === "day") b.remindedAt = new Date(now).toISOString();
          else b.reminded15At = new Date(now).toISOString();
          void mailBookingReminder(f, cal, b, k, "visitor");
        }
        if (hostSoon) {
          b.hostRemindedAt = new Date(now).toISOString();
          void mailBookingReminder(f, cal, b, "soon", "host");
        }
        changed = true;
      }
    }
    {
      for (const e of events) {
        const f = floors.get(e.lobbyId || "");
        if (!f) continue;
        const tz = c.floors[f.id]?.settings?.tz;
        for (const r of c.rsvps[e.id] || []) {
          const kinds = dueReminders(
            e.startsAt.getTime(),
            Date.parse(r.at),
            { day: r.reminded1dAt, soon: r.reminded15At },
            now,
          );
          for (const k of kinds) {
            if (k === "day") r.reminded1dAt = new Date(now).toISOString();
            else r.reminded15At = new Date(now).toISOString();
            changed = true;
            void mailEventReminder(f, e, r, k, tz);
          }
        }
      }
    }
    // Keep the file small: lists for events long gone go.
    for (const k of Object.keys(c.rsvps)) if (!c.rsvps[k]?.length) delete c.rsvps[k];
    if (changed) writeCal(c);
  };
  const timer = setInterval(() => void remind().catch(swallow), 5 * 60_000);
  timer.unref?.();
  app.addHook("onClose", async () => clearInterval(timer));
}
