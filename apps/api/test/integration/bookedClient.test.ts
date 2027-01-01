import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// A client who booked a time with a firm, in on the link in their e-mail: told
// who they're meeting and where, with the firm's owner told they've come. And a
// link opened near its end, or again in the same browser, still does its job.
const stamp = `${Date.now().toString(36)}${process.pid}`;
const FIRM = `itest-bc-firm-${stamp}`;
const OTHER = `itest-bc-other-${stamp}`;
const CAL = path.join(os.tmpdir(), `itest-bc-cal-${process.pid}.json`);
vi.hoisted(() => {
  process.env.MY_OFFICES_FILE = `${process.env.TEMP || "/tmp"}/itest-bc-${process.pid}.json`;
});
process.env.OFFICE_SUITES = `${FIRM}:brokerage,${OTHER}:brokerage`;
process.env.OFFICE_FLOORS_FILE = path.join(os.tmpdir(), `itest-bc-f-${process.pid}.json`);
process.env.FLOOR_CALENDARS_FILE = CAL;

import jwt from "jsonwebtoken";
import guestJoinRoutes from "../../src/routes/guestJoin";
import invitesRoutes from "../../src/routes/invites";
import { registerFrontDesk } from "../../src/routes/frontDesk";
import { defaultSettings } from "../../src/lib/officeBooking";
import { floorMaker } from "../../src/lib/guestVisit";
import { saveOffice } from "../../src/lib/myOffice";
import { prisma } from "../../src/lib/prisma";
import { buildTestApp } from "../helpers/buildTestApp";

const JWT_SECRET = "weered-integration-test-secret";
const OFFICE = "my-00bb11cc22dd";
const MIN = 60_000;
const soon = new Date(Date.now() + 20 * MIN).toISOString();
const later = new Date(Date.now() + 3 * 24 * 60 * MIN).toISOString();
const ids: Record<string, string> = {};
const links: Record<string, string> = {};
let app: any;

const auth = (h?: string) => {
  try {
    const d: any = jwt.verify(String(h || "").replace(/^Bearer\s+/i, ""), JWT_SECRET);
    return {
      id: String(d.sub),
      name: String(d.name || ""),
      ...(d.guest ? { guest: true, scope: d.scope ?? null } : {}),
    };
  } catch {
    return null;
  }
};
const booking = (id: string, start: string) => ({
  id,
  start,
  end: new Date(Date.parse(start) + 30 * MIN).toISOString(),
  name: "Pat Client",
  email: "pat@example.com",
  by: "visitor",
  createdAt: new Date().toISOString(),
});
const link = async (note: string, over: object = {}) =>
  (
    await prisma.invite.create({
      data: {
        type: "GUEST",
        targetId: FIRM,
        createdBy: floorMaker(FIRM),
        note,
        maxUses: 10,
        expiresAt: new Date(Date.now() + 110 * MIN),
        ...over,
      },
    })
  ).token;
const as = (token: string) => (token ? { authorization: `Bearer ${token}` } : {});
async function come(inviteToken: string, name = "Pat Client", token = "") {
  const r = await app.inject({
    method: "POST",
    url: "/auth/guest-lobby",
    headers: as(token),
    payload: { inviteToken, name },
  });
  const set = String(r.headers["set-cookie"] || "");
  return { r, j: r.json(), token: /weered_token=([^;]+)/.exec(set)?.[1] || "" };
}
const open = (token: string, as_ = "") =>
  app.inject({ method: "GET", url: `/invites/${token}`, headers: as(as_) });
const told = () =>
  prisma.notification.findMany({
    where: { userId: ids.owner, title: { contains: "is here for" } },
  });
const uses = async (token: string) =>
  (await prisma.invite.findUnique({ where: { token }, select: { uses: true } }))!.uses;

beforeAll(async () => {
  for (const k of ["owner", "member"])
    ids[k] = (
      await prisma.user.create({
        data: { usernameKey: `itest_bc_${k}_${stamp}`, name: k },
        select: { id: true },
      })
    ).id;
  for (const id of [FIRM, OTHER])
    await prisma.lobby.create({
      data: {
        id,
        name: id === FIRM ? "Acme Benefits" : "Elsewhere",
        ownerId: ids.owner,
        layout: { blocks: [{ type: "frontdesk" }] } as any,
      },
    });
  saveOffice(ids.owner, {
    roomId: OFFICE,
    lobbyId: FIRM,
    pinned: true,
    mode: "auto",
    text: "",
    at: 0,
    door: "knock",
  } as any);
  const cal = (bookings: object[]) => ({
    open: true,
    hostName: "Jordan Lake",
    hostEmail: "",
    settings: { ...defaultSettings(), tz: "America/Halifax" },
    bookings,
  });
  fs.writeFileSync(
    CAL,
    JSON.stringify({
      floors: { [FIRM]: cal([booking("b-soon", soon), booking("b-later", later)]) },
      rsvps: {},
      invited: {},
    }),
  );
  links.soon = await link("booking b-soon");
  links.later = await link("booking b-later");
  links.person = await link("For: Sam", { createdBy: ids.owner, maxUses: 2 });
  links.short = await link("Meeting: quick one", {
    createdBy: ids.owner,
    maxUses: 0,
    expiresAt: new Date(Date.now() + 5 * MIN),
  });
  app = await buildTestApp(async (a: any) => {
    await guestJoinRoutes(a, { JWT_SECRET });
    await invitesRoutes(a, {
      authFromHeader: auth,
      awardNotoriety: async () => 0,
      getGlobalRole: async () => null,
      canAssignRoles: () => false,
      WEB_URL: "https://replyall.group",
    } as any);
    registerFrontDesk(a, { authFromHeader: auth as any });
  });
});

afterAll(async () => {
  await app?.close();
  await prisma.notification
    .deleteMany({ where: { userId: { in: Object.values(ids) } } })
    .catch(() => {});
  await prisma.invite.deleteMany({ where: { targetId: FIRM } }).catch(() => {});
  await prisma.lobby.deleteMany({ where: { id: { in: [FIRM, OTHER] } } }).catch(() => {});
  await prisma.user.deleteMany({ where: { id: { in: Object.values(ids) } } }).catch(() => {});
  await prisma.user
    .deleteMany({ where: { isGuest: true, name: { in: ["Pat Client", "Sam Client"] } } })
    .catch(() => {});
  for (const f of [CAL, process.env.MY_OFFICES_FILE!, process.env.OFFICE_FLOORS_FILE!])
    fs.rmSync(f, { force: true });
  await prisma.$disconnect();
});

describe("a client in on their booking's link", () => {
  it("sees who and when on the link itself, and never the floor's own note", async () => {
    const { invite } = (await open(links.soon)).json();
    expect(invite.note).toBeNull();
    expect(invite.booked).toMatchObject({ with: "Jordan Lake", room: null });
    expect(invite.booked.when).toMatch(/ at \d{1,2}:\d\d .* Atlantic$/);
    // An owner's own label for a link they made is theirs too.
    expect((await open(links.person)).json().invite.note).toBeNull();
  });

  it("is sent to the host's own office, and the owner is told once", async () => {
    const first = await come(links.soon);
    expect(first.j.booked).toMatchObject({ with: "Jordan Lake", room: OFFICE, told: true });
    const notes = await told();
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ actionUrl: `/room/${OFFICE}` });
    expect(notes[0].title).toContain("Pat Client is here for");
    // Back in again a moment later: no second notice, and the page still says so.
    expect((await come(links.soon, "Pat Client", first.token)).j.booked.told).toBe(true);
    expect(await told()).toHaveLength(1);
  });

  it("isn't announced days early", async () => {
    const r = await come(links.later);
    expect(r.j.booked).toMatchObject({ with: "Jordan Lake", told: false });
    expect(await told()).toHaveLength(1);
  });
});

describe("a guest link", () => {
  it("opened near its end still gives a whole meeting", async () => {
    const { j } = await come(links.short, "Sam Client");
    const u = await prisma.user.findUnique({ where: { id: j.user.id } });
    expect(u!.guestExpiresAt!.getTime()).toBeGreaterThan(Date.now() + 119 * MIN);
  });

  it("takes no new use from the same browser, and lets them back in when it's full", async () => {
    const one = await come(links.person, "Sam Client");
    expect(await uses(links.person)).toBe(1);
    const again = await come(links.person, "Sam Client", one.token);
    expect(again.r.statusCode).toBe(200);
    expect(await uses(links.person)).toBe(1);
    await come(links.person, "Sam Client"); // another device
    const full = await open(links.person);
    expect(full.statusCode).toBe(410);
    expect(full.json()).toMatchObject({ error: "exhausted", guest: true, books: true });
    expect(full.json().stillIn).toBe(false);
    expect((await open(links.person, again.token)).json().stillIn).toBe(true);
    expect((await come(links.person, "Sam Client", again.token)).r.statusCode).toBe(200);
  });
});

describe("the front desk's bell", () => {
  const ring = (lobby: string, token: string) =>
    app.inject({ method: "POST", url: `/lobbies/${lobby}/ring`, headers: as(token) });
  const pass = (scope: object) =>
    jwt.sign({ sub: `g-${Math.random()}`, name: "Pat", guest: true, scope }, JWT_SECRET);

  it("rings for a guest of that floor only, and not for a pass to one office", async () => {
    expect((await ring(OTHER, pass({ lobby: FIRM }))).statusCode).toBe(403);
    expect((await ring(FIRM, pass({ lobby: FIRM, room: OFFICE }))).statusCode).toBe(403);
    const ok = await ring(FIRM, pass({ lobby: FIRM }));
    expect(ok.statusCode, ok.body).toBe(200);
  });
});
