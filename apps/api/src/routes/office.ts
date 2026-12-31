// The ECEB office (moved out of routes/auth.ts 2026-11-11, which had grown past
// the 1,500-line limit): office hours and the door, walk-ins, the reception
// desk. Registered by authRoutes, so every path is unchanged. The panel that
// read and changed a client's plan from here went on 2026-12-28; a case opens
// in a room through routes/fathomLink.ts.
import type { FastifyInstance } from "fastify";
import jwt from "jsonwebtoken";
import { randomBytes } from "crypto";
import { readFileSync } from "fs";
import { writeJsonFile } from "../lib/jsonStore";
import { alertOffice } from "../lib/officeAlert";
import { prisma } from "../lib/prisma";
import { carryBans, guestKeyFor, newVisit, visitOfGuest } from "../lib/guestVisit";
import { sendMail } from "../lib/email";
import {
  addNote,
  readBoard,
  removeNote,
  visibleTo,
  writeBoard,
  type Viewer,
} from "../lib/officeBoard";
import {
  doorRoom,
  doorShouldBeLocked,
  myOfficeShouldBeLocked,
  officeStateFile,
  walkInsOn,
} from "../lib/officeDoor";
import { officeOfUser, ownerOfOffice } from "../lib/myOffice";
import { privacyOf } from "../lib/officeRoomAccess";
import { setAuthCookie } from "../lib/authCookie";
import { cleanDisplayName } from "../lib/displayName";
import { settleOfficeDoor } from "../lib/roomState";
import { officeFloors } from "../lib/officeFloors";
import { bookedAbout, readStore } from "../lib/officeBooking";
import officeBookingRoutes from "./officeBooking";
import { isOwnersName, officeFirm, ownerEmail, ownerFirst, ownerName } from "../lib/owner";

type Opts = {
  authFromHeader: (h?: string) => { id: string; name: string } | null;
  // live room presence (roomId -> { users: Map<userId, ...> }).
  rooms: any;
  // GOD-or-allowlist check: lets a normal Weered session act as office host.
  isOfficeStaff: (userId?: string) => Promise<boolean>;
  JWT_SECRET: string;
};

/** The office's address: the one link a client gets. */
export const OFFICE_ORIGIN = "https://office.eastcoastemployeebenefits.com";
/** The host's office on Reply All, when it's the door (lib/officeDoor.ts
 *  doorRoom). */
export const doorRoomUrl = (roomId: string) =>
  `https://replyall.group/room/${encodeURIComponent(roomId)}`;

export default async function officeRoutes(app: FastifyInstance, opts: Opts) {
  const { authFromHeader, rooms, isOfficeStaff, JWT_SECRET } = opts;

  // Resolve the acting office host: a magic-link token carrying the host claim,
  // OR a logged-in office-staff account (GOD / env allowlist) on a normal Weered
  // session — the same identity that walks into mtg-* rooms without a link.
  const officeHostFromReq = async (
    req: any,
  ): Promise<{ id: string; name: string; office: string } | null> => {
    const u: any = authFromHeader((req.headers as any).authorization);
    if (!u) return null;
    if (u.host)
      return {
        id: String(u.id),
        name: String(u.name || ""),
        office: String(u.scope?.office || ""),
      };
    if (await isOfficeStaff(u.id))
      return { id: String(u.id), name: String(u.name || ""), office: "mtg-eceb" };
    return null;
  };

  // Your way into the office, which clients and its host share: an office
  // host's own session trades for a host pass and lands in the Review Room, the
  // same room the client sits in, as its host. The claims scripts/host-link.sh
  // mints. The pass rides the URL's fragment, which no server and no referrer
  // ever sees; the page moves it to sessionStorage and cleans the address bar.
  app.get("/office/host-pass", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    // A real office-staff sign-in only. A host pass used to be able to trade
    // itself for a fresh one, so one that leaked worked forever (fan-out
    // audit, 2026-11-13). The pass itself still lasts 12 hours.
    const me: any = authFromHeader((req.headers as any).authorization);
    const u = me && !me.host && !me.guest && (await isOfficeStaff(me.id)) ? me : null;
    if (!u) return reply.redirect(`${OFFICE_ORIGIN}/foyer`);
    // One office: the founder's own on Reply All, entered under your own name.
    const door = doorRoom();
    if (door) return reply.redirect(doorRoomUrl(door));
    const pass = jwt.sign(
      {
        sub: "eceb-host",
        name: ownerName(),
        host: true,
        by: u.id, // lib/hostPass.ts: the pass stands while this account does
        scope: { office: "mtg-eceb", foyer: "mtg-eceb-foyer" },
      },
      JWT_SECRET,
      { algorithm: "HS256", expiresIn: "12h" },
    );
    return reply.redirect(`${OFFICE_ORIGIN}/foyer#host=${pass}`);
  });

  // --- OFFICE HOURS (ECEB walk-in office) ---
  // Persistent open/closed flag: the ECEB site shows a live status, and walk-in
  // foyer invites are only mintable while the advisor is holding hours.
  // The file's path is lib/officeDoor.ts's (OFFICE_STATE_FILE overrides it in tests).
  const readOfficeState = () => {
    try {
      const st = JSON.parse(readFileSync(officeStateFile(), "utf8"));
      return {
        open: !!st.open,
        schedule: (st.schedule ?? null) as string | null,
        note: (st.note ?? null) as string | null,
        auto: !!st.auto,
        // Walk-ins (lib/officeDoor.ts): off unless the host turned them on.
        walkIn: st.walkIn === true,
      };
    } catch {
      return {
        open: false,
        schedule: null as string | null,
        note: null as string | null,
        auto: false,
        walkIn: false,
      };
    }
  };
  const writeOfficeState = (st: {
    open: boolean;
    schedule: string | null;
    note: string | null;
    auto: boolean;
    walkIn: boolean;
  }) => {
    writeJsonFile(officeStateFile(), st);
  };

  // Auto schedule: edge-triggered Mon-Fri 9-17 America/Halifax. Fires only when a
  // boundary is CROSSED, so manual flips between boundaries stick (close early and
  // it stays closed; next morning it opens itself). Opt-in via state.auto.
  const atlNow = (d: Date) => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Halifax",
      weekday: "short",
      hour: "numeric",
      minute: "numeric",
      hour12: false,
    }).formatToParts(d);
    const get = (t: string) => parts.find((x) => x.type === t)?.value || "";
    const dayMap: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
    return { day: dayMap[get("weekday").replace(".", "")] ?? 0, hour: Number(get("hour")) % 24 };
  };
  const inOfficeWindow = (d: Date) => {
    const t = atlNow(d);
    return t.day >= 1 && t.day <= 5 && t.hour >= 9 && t.hour < 17;
  };
  let officeAutoLastAt = Date.now();
  setInterval(() => {
    try {
      const st = readOfficeState();
      const prev = inOfficeWindow(new Date(officeAutoLastAt));
      const now = inOfficeWindow(new Date());
      officeAutoLastAt = Date.now();
      if (!st.auto) return;
      if (prev !== now && st.open !== now) writeOfficeState({ ...st, open: now });
    } catch {
      /* best effort */
    }
  }, 60_000);

  // Recent walk-in arrivals (host reception desk). Capped + time-pruned.
  const OFFICE_WAITING_FILE = "/opt/weered/office-waiting.json";
  type Arrival = { name: string; at: number };
  const readWaiting = (): Arrival[] => {
    try {
      const arr = JSON.parse(readFileSync(OFFICE_WAITING_FILE, "utf8"));
      const cutoff = Date.now() - 30 * 60 * 1000;
      return Array.isArray(arr)
        ? arr.filter((a: any) => a && typeof a.at === "number" && a.at > cutoff).slice(-20)
        : [];
    } catch {
      return [];
    }
  };
  const pushWaiting = (name: string) => {
    try {
      const arr = readWaiting();
      arr.push({ name: (name || "Visitor").slice(0, 40), at: Date.now() });
      writeJsonFile(OFFICE_WAITING_FILE, arr.slice(-20));
    } catch {
      /* best effort */
    }
  };

  // The advisor is in the office: an office host (a host link, or office staff
  // on their own session) is in its room right now. The door opens itself while
  // they are, so there's no sign to remember to flip.
  const OFFICE_ROOM = "mtg-eceb-office";
  const hostInOffice = async (): Promise<boolean> => {
    // One office: the host in their own office on Reply All, the door's room.
    const door = doorRoom();
    if (door) {
      const owner = ownerOfOffice(door);
      if (owner && rooms?.get?.(door)?.users?.has?.(owner)) return true;
    }
    const room = rooms?.get?.(OFFICE_ROOM);
    if (!room?.users?.size) return false;
    for (const [key, u] of room.users as Map<string, any>) {
      const id = String(u?.id || key);
      if (id.startsWith("guest_")) continue;
      if (await isOfficeStaff(id)) return true;
    }
    return false;
  };

  // Public: current office status (drives the ECEB-site fixture + the foyer door).
  // The door (the host's Door open / Door closed): open, a visitor walks
  // straight in; closed, they knock. Live when the room is loaded, saved otherwise.
  const doorOpen = async (): Promise<boolean> => {
    const door = doorRoom();
    if (door) {
      const live = rooms?.get?.(door);
      if (live && typeof live.locked === "boolean") return !live.locked;
      const owner = ownerOfOffice(door);
      return !myOfficeShouldBeLocked(
        owner ? officeOfUser(owner)?.door : null,
        null,
        privacyOf(door),
      );
    }
    const room = rooms?.get?.(OFFICE_ROOM);
    if (room && typeof room.locked === "boolean") return !room.locked;
    // Not loaded: nobody's in it, so it opens exactly as the rule says it
    // will on load (lib/officeDoor.ts).
    return !doorShouldBeLocked(OFFICE_ROOM, null, walkInsOn());
  };

  app.get("/office/status", async (_req, reply) => {
    const st = readOfficeState();
    const hostIn = await hostInOffice();
    return reply.send({
      ok: true,
      // The sign (open) is the advisor's hours; receiving is whether the door
      // lets a walk-in knock right now: hours, or the advisor is in.
      receiving: st.open || hostIn || bookedAbout(readStore()),
      hostIn,
      doorOpen: await doorOpen(),
      walkIn: st.walkIn,
      // "open" is what the ECEB site's badge reads (its WordPress proxy passes
      // only open + schedule), so it means receiving: with only the sign's
      // word, the badge said "Office closed" with the host in. The bare sign
      // stays readable as `sign`.
      open: st.open || hostIn,
      sign: st.open,
      // One office: the room the door leads to (app/foyer goes there), or null
      // for the Review Room.
      doorRoom: doorRoom() || null,
      schedule: st.schedule,
      note: st.note,
      auto: st.auto,
    });
  });

  // Host-only: flip the office open/closed (or set the schedule/note).
  // GET /office/floors/all: every floor of the building, previews included,
  // for the host's "Take everyone to a floor" (sockets/roomMod.ts room:lead).
  // Host only: a preview floor is on no public list.
  app.get("/office/floors/all", async (req, reply) => {
    const u = await officeHostFromReq(req);
    if (!u) return reply.code(403).send({ ok: false, error: "host_only" });
    const ids = officeFloors().map((f) => f.id);
    const rows = await prisma.lobby
      .findMany({ where: { id: { in: ids }, deletedAt: null }, select: { id: true, name: true } })
      .catch(() => [] as { id: string; name: string }[]);
    const name = new Map(rows.map((r) => [r.id, r.name]));
    return reply.send({
      ok: true,
      floors: officeFloors()
        .filter((f) => name.has(f.id))
        .map((f) => ({
          id: f.id,
          name: name.get(f.id),
          kind: f.kind,
          demo: f.demo,
          preview: f.preview,
        })),
    });
  });

  app.post("/office/set", async (req, reply) => {
    const u = await officeHostFromReq(req);
    if (!u) return reply.code(403).send({ ok: false, error: "host_only" });
    const body: any = (req as any).body || {};
    const cur = readOfficeState();
    const next = {
      open: typeof body.open === "boolean" ? body.open : cur.open,
      schedule: typeof body.schedule === "string" ? body.schedule.slice(0, 200) : cur.schedule,
      note: typeof body.note === "string" ? body.note.slice(0, 200) : cur.note,
      auto: typeof body.auto === "boolean" ? body.auto : cur.auto,
      walkIn: typeof body.walkIn === "boolean" ? body.walkIn : cur.walkIn,
    };
    writeOfficeState(next);
    // Walk-ins flipped: the live door follows now, not at the next arrival.
    const live = rooms?.get?.(OFFICE_ROOM);
    if (live) await settleOfficeDoor(live).catch(() => {});
    return reply.send({ ok: true, ...next, doorOpen: await doorOpen() });
  });

  // Public walk-in: while open, mint a single-use foyer invite so a visitor can
  // enter with just a name. They still knock; the host still admits.
  app.post(
    "/office/walkin",
    { config: { rateLimit: { max: 20, timeWindow: "10 minutes" } } },
    async (req, reply) => {
      const st = readOfficeState();
      if (!st.open && !(await hostInOffice()) && !bookedAbout(readStore()))
        return reply.code(403).send({ ok: false, error: "closed", schedule: st.schedule });
      const host = await prisma.user
        .findUnique({ where: { usernameKey: "eceb-host" }, select: { id: true } })
        .catch(() => null);
      const token = `m_${randomBytes(12).toString("hex")}`;
      await prisma.invite.create({
        data: {
          token,
          type: "GUEST",
          targetId: "mtg-eceb",
          createdBy: host?.id ?? "cmmgisqb70000zzfhh3k9e069",
          maxUses: 1,
          uses: 0,
          // Long enough for a whole review (the guest's session follows it).
          expiresAt: new Date(Date.now() + 3 * 60 * 60 * 1000),
        },
      });
      // A name, not a page: this goes to the host's phone as a notification.
      const visitorName =
        (typeof (req as any).body?.name === "string" ? (req as any).body.name : "")
          .trim()
          .slice(0, 40) || "Visitor";
      pushWaiting(visitorName);
      // No push here: this only hands them a pass. Their knock or walk-in
      // rings the host's phone (sockets/presence.ts, lib/officeAlert.ts).
      return reply.send({ ok: true, url: `/foyer?invite=${token}&title=Office%20Hours` });
    },
  );

  // One office (2026-12-19): a client at the ECEB address gives a name and goes
  // to the host's own office on Reply All, as a guest of that one room
  // (lib/guestScope.ts), for 3 hours as in the Review Room. They knock, or walk
  // in while the door's open and no other visitor is in, and it shuts behind
  // them (lib/officeDoor.ts). Open only while the office is receiving.
  app.post(
    "/office/door",
    { config: { rateLimit: { max: 20, timeWindow: "10 minutes" } } },
    async (req, reply) => {
      const roomId = doorRoom();
      if (!roomId) return reply.code(404).send({ ok: false, error: "no_door" });
      const body: any = (req as any).body || {};
      const row = await prisma.room
        .findUnique({ where: { id: roomId }, select: { lobbyId: true } })
        .catch(() => null);
      if (!row?.lobbyId) return reply.code(503).send({ ok: false, error: "door_unavailable" });
      const name = await cleanDisplayName(body.name);
      // Never the advisor's own name, as at the Review Room's door (routes/auth.ts).
      if (name === null || (name && isOwnersName(name)))
        return reply.code(400).send({
          ok: false,
          error: "name_reserved",
          message: "That name is kept. Type your own.",
        });
      if (name.length < 2)
        return reply
          .code(400)
          .send({ ok: false, error: "name_required", message: "Type your name." });
      // A link the office handed out (the website's badge, a link the host
      // sent) still opens the door when it's outside the hours, as it did at
      // the Review Room: one use, until it runs out (routes/auth.ts
      // /auth/guest).
      const code = typeof body.invite === "string" ? body.invite.trim().slice(0, 80) : "";
      let pass = false;
      if (code) {
        const inv = await prisma.invite.findUnique({ where: { token: code } }).catch(() => null);
        if (
          inv &&
          inv.type === "GUEST" &&
          inv.targetId === "mtg-eceb" &&
          (await isOfficeStaff(inv.createdBy)) &&
          !(inv.expiresAt && inv.expiresAt.getTime() < Date.now())
        ) {
          const spent = await prisma.invite
            .updateMany({
              where: inv.maxUses > 0 ? { token: code, uses: { lt: inv.maxUses } } : { token: code },
              data: { uses: { increment: 1 } },
            })
            .catch(() => ({ count: 0 }));
          pass = spent.count === 1;
        }
      }
      const st = readOfficeState();
      if (!pass && !st.open && !(await hostInOffice()) && !bookedAbout(readStore()))
        return reply.code(403).send({
          ok: false,
          error: "closed",
          schedule: st.schedule,
          message: st.schedule
            ? `The office is receiving by appointment. Walk-in hours: ${st.schedule}.`
            : "The office is receiving by appointment just now.",
        });
      const ttlSec = 3 * 3600;
      // Back at the door under another name, they are still the same visitor
      // (lib/guestVisit.ts).
      const seen: any = authFromHeader((req.headers as any).authorization);
      const was = seen?.guest ? String(seen.id) : undefined;
      const visit = (was && (await visitOfGuest(was))) || newVisit();
      const user = await prisma.user.create({
        data: {
          usernameKey: guestKeyFor(visit),
          name,
          isGuest: true,
          guestExpiresAt: new Date(Date.now() + ttlSec * 1000),
        },
        select: { id: true, name: true },
      });
      await carryBans(user.id, visit, was);
      const token = jwt.sign(
        { sub: user.id, name: user.name, guest: true, scope: { lobby: row.lobbyId, room: roomId } },
        JWT_SECRET,
        { expiresIn: ttlSec },
      );
      setAuthCookie(reply, token);
      pushWaiting(name);
      return reply.send({
        ok: true,
        roomId,
        lobbyId: row.lobbyId,
        expiresIn: ttlSec,
        user: { id: user.id, name: user.name, isGuest: true },
      });
    },
  );

  // Host-only: recent walk-in arrivals, for the reception-desk view on the control page.
  app.get("/office/waiting", async (req, reply) => {
    const u = await officeHostFromReq(req);
    if (!u) return reply.code(403).send({ ok: false, error: "host_only" });
    return reply.send({ ok: true, waiting: readWaiting() });
  });

  // --- THE NOTE BOARD (lib/officeBoard.ts) ---
  // The host pins notes on the wall for every visitor; a visitor's note is for
  // the host alone, who hears about it by push and email.
  const boardViewer = async (req: any): Promise<Viewer | null> => {
    const host = await officeHostFromReq(req);
    if (host) return { host: true, id: host.id, name: host.name || ownerFirst() };
    const u: any = authFromHeader((req.headers as any).authorization);
    if (u?.guest && u.scope?.office === "mtg-eceb")
      return { host: false, id: String(u.id), name: String(u.name || "Visitor") };
    return null;
  };
  const officeNotifyTo = () =>
    process.env.OFFICE_NOTIFY_TO || process.env.CONTACT_NOTIFY_TO || ownerEmail();

  app.get("/office/board", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const v = await boardViewer(req);
    if (!v) return reply.code(401).send({ ok: false, error: "office_only" });
    return reply.send({ ok: true, host: v.host, notes: visibleTo(readBoard(), v) });
  });

  app.post(
    "/office/board",
    { config: { rateLimit: { max: 12, timeWindow: "10 minutes" } } },
    async (req, reply) => {
      const v = await boardViewer(req);
      if (!v) return reply.code(401).send({ ok: false, error: "office_only" });
      const r = addNote(
        readBoard(),
        v,
        (req as any).body?.body,
        Date.now(),
        `n_${randomBytes(6).toString("hex")}`,
      );
      if ("error" in r) return reply.code(400).send({ ok: false, error: r.error });
      writeBoard(r.notes);
      if (r.note.private) {
        // To the host's own accounts: eceb-host has no phone
        // (lib/officeAlert.ts).
        void alertOffice("note", r.note.id, {
          title: `${r.note.by} left you a note`,
          body: r.note.body.slice(0, 120),
        });
        const esc = (s: string) =>
          s.replace(
            /[&<>"]/g,
            (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!,
          );
        sendMail({
          to: officeNotifyTo(),
          subject: `[office] ${r.note.by} left you a note`,
          html: `<p>${esc(r.note.by)} left a note on the office board:</p><blockquote>${esc(r.note.body).replace(/\n/g, "<br>")}</blockquote><p>${OFFICE_ORIGIN}</p>`,
          text: `${r.note.by} left a note on the office board:\n\n${r.note.body}\n\n${OFFICE_ORIGIN}`,
        }).catch(() => {});
      }
      return reply.send({ ok: true, note: r.note });
    },
  );

  app.delete("/office/board/:id", async (req, reply) => {
    const v = await boardViewer(req);
    if (!v) return reply.code(401).send({ ok: false, error: "office_only" });
    const r = removeNote(readBoard(), String((req.params as any).id || ""), v);
    if (!r.removed) return reply.code(404).send({ ok: false, error: "not_found" });
    writeBoard(r.notes);
    return reply.send({ ok: true });
  });

  // Bookmarkable host control page, served same-origin so the toggle needs no CORS.
  app.get("/office/control", async (_req, reply) => {
    reply.header("Content-Type", "text/html; charset=utf-8");
    reply.header("Cache-Control", "no-store");
    try {
      const page = readFileSync("/opt/weered/office-control.html", "utf8");
      return reply.send(page.replaceAll("{{OFFICE_FIRM}}", officeFirm()));
    } catch {
      return reply.code(404).send("control not found");
    }
  });

  // Follow-up bookings and the calendar feed (routes/officeBooking.ts).
  await officeBookingRoutes(app, { authFromHeader, officeHostFromReq });
}
