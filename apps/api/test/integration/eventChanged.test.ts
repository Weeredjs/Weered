import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// What the people coming to a floor's event hear when it changes: a new time or
// a cancellation, and nothing when it was held and its owner marks it done.
const stamp = `${Date.now().toString(36)}${process.pid}`;
const FLOOR = `itest-evc-${stamp}`;
const CAL = path.join(os.tmpdir(), `itest-evc-${process.pid}.json`);
process.env.OFFICE_SUITES = `${FLOOR}:brokerage`;
process.env.OFFICE_FLOORS_FILE = path.join(os.tmpdir(), `itest-evc-f-${process.pid}.json`);
process.env.FLOOR_CALENDARS_FILE = CAL;
const mail = vi.hoisted(() => ({ out: [] as any[] }));
vi.mock("../../src/lib/email", async (original) => ({
  ...(await original<object>()),
  sendMail: async (m: any) => {
    mail.out.push(m);
    return { ok: true, messageId: "t" };
  },
}));

import { eventChanged } from "../../src/routes/floorCalendar";
import { floorMaker } from "../../src/lib/guestVisit";
import { prisma } from "../../src/lib/prisma";

const HOUR = 3600_000;
let owner = "";
let pass = "";
const event = (over: object = {}) => ({
  id: `ev-${stamp}`,
  title: "Renewal season",
  description: "",
  startsAt: new Date(Date.now() - 10 * 60_000),
  endsAt: new Date(Date.now() + HOUR),
  createdAt: new Date(),
  lobbyId: FLOOR,
  status: "PUBLISHED",
  ...over,
});
const coming = () => JSON.parse(fs.readFileSync(CAL, "utf8")).rsvps[`ev-${stamp}`];
const passStands = async () => !!(await prisma.invite.findUnique({ where: { token: pass } }));

beforeAll(async () => {
  owner = (
    await prisma.user.create({
      data: { usernameKey: `itest_evc_${stamp}`, name: "Owner" },
      select: { id: true },
    })
  ).id;
  await prisma.lobby.create({ data: { id: FLOOR, name: "Acme Benefits", ownerId: owner } });
});
beforeEach(async () => {
  mail.out = [];
  pass = (
    await prisma.invite.create({
      data: {
        type: "GUEST",
        targetId: FLOOR,
        createdBy: floorMaker(FLOOR),
        maxUses: 10,
        expiresAt: new Date(Date.now() + 2 * HOUR),
      },
    })
  ).token;
  const rsvp = { key: "k1", name: "Pat Client", email: "pat@example.com", pass, at: "" };
  fs.writeFileSync(
    CAL,
    JSON.stringify({ floors: {}, rsvps: { [`ev-${stamp}`]: [rsvp] }, invited: {} }),
  );
});
afterAll(async () => {
  await prisma.invite.deleteMany({ where: { targetId: FLOOR } }).catch(() => {});
  await prisma.lobby.deleteMany({ where: { id: FLOOR } }).catch(() => {});
  await prisma.user.deleteMany({ where: { id: owner } }).catch(() => {});
  for (const f of [CAL, process.env.OFFICE_FLOORS_FILE!]) fs.rmSync(f, { force: true });
  await prisma.$disconnect();
});

describe("an event people said they'd come to", () => {
  it("marked as done: nobody is told it was cancelled, and their links still work", async () => {
    await eventChanged(event(), event({ status: "COMPLETED" }));
    expect(mail.out).toHaveLength(0);
    expect(coming()).toBeUndefined(); // no more reminders
    expect(await passStands()).toBe(true);
  });

  it("called off, or deleted: everyone hears, and the links stop", async () => {
    await eventChanged(event(), event({ status: "CANCELED" }));
    expect(mail.out.map((m) => m.subject)).toEqual(["Cancelled: Renewal season"]);
    expect(await passStands()).toBe(false);
  });

  it("deleted before it starts: the same", async () => {
    await eventChanged(event({ startsAt: new Date(Date.now() + HOUR) }), null);
    expect(mail.out.map((m) => m.subject)).toEqual(["Cancelled: Renewal season"]);
  });

  it("moved: the new time, and the link follows it", async () => {
    const later = new Date(Date.now() + 24 * HOUR);
    await eventChanged(event(), event({ startsAt: later, endsAt: new Date(+later + HOUR) }));
    expect(mail.out.map((m) => m.subject)).toEqual(["New time: Renewal season"]);
    const row = await prisma.invite.findUnique({ where: { token: pass } });
    expect(row!.expiresAt!.getTime()).toBe(+later + 2 * HOUR);
  });

  it("with only its words changed: nobody is told anything", async () => {
    const was = event();
    await eventChanged(was, { ...was, title: "Renewal season, part two" });
    expect(mail.out).toHaveLength(0);
    expect(coming()).toHaveLength(1);
  });
});
