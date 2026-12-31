import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The reminders a floor's calendar sends (routes/floorCalendar.ts): the day
// before, and fifteen minutes before, to the visitor and to the host. Each one
// has a page and a plain text, and both have to say the names as written.
const mails: any[] = [];
vi.mock("../../src/lib/email", () => ({
  sendMail: async (m: any) => void mails.push(m),
}));
vi.mock("../../src/lib/officeFloors", () => ({ isOfficeFloor: (id: string) => id === "acme" }));
vi.mock("../../src/lib/prisma", () => ({
  prisma: {
    lobby: {
      findUnique: async () => ({ id: "acme", name: "Acme", ownerId: "owner", deletedAt: null }),
    },
    event: { findMany: async () => [] },
  },
}));

import { applyFloorSettings, floorCal, readCal, writeCal } from "../../src/lib/floorCalendar";
import floorCalendarRoutes from "../../src/routes/floorCalendar";

const HOUR = 60 * 60_000;
// Tuesday 2027-07-06, 10:00 Halifax: a summer day, when every Node agrees.
const START = Date.parse("2027-07-06T13:00:00Z");
const dir = mkdtempSync(join(tmpdir(), "floor-reminders-"));
let app: ReturnType<typeof Fastify>;

/** Five minutes pass on the server, and whatever that sends is sent. */
const tick = async () => {
  await vi.advanceTimersByTimeAsync(5 * 60_000);
  return mails.splice(0);
};

beforeAll(async () => {
  vi.stubEnv("FLOOR_CALENDARS_FILE", join(dir, "calendars.json"));
  vi.useFakeTimers({ now: START - 72 * HOUR, toFake: ["Date", "setInterval", "clearInterval"] });
  app = Fastify();
  await floorCalendarRoutes(app, { authFromHeader: () => null });
});
afterAll(async () => {
  await app.close();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});
beforeEach(() => {
  mails.length = 0;
  const c = readCal();
  const cal = floorCal(c, "acme", "Acme");
  applyFloorSettings(cal, {
    open: true,
    hostName: "Dana <Dee> & Fox",
    hostEmail: "dana@example.com",
  });
  cal.bookings = [
    {
      id: "b1",
      start: new Date(START).toISOString(),
      end: new Date(START + HOUR / 2).toISOString(),
      name: "Pat Lee",
      email: "pat@example.com",
      by: "visitor",
      createdAt: new Date(START - 72 * HOUR).toISOString(),
      key: "cancel-key",
    },
  ];
  writeCal(c);
});

describe("a floor's reminders", () => {
  it("reminds the visitor the day before, once, with the host's name as written", async () => {
    vi.setSystemTime(START - 23 * HOUR);
    const [m, ...rest] = await tick();
    expect(rest).toEqual([]);
    expect(m.to).toBe("pat@example.com");
    expect(m.text).toContain(
      "A reminder: you meet Dana <Dee> & Fox tomorrow at 10:00 a.m. Atlantic.",
    );
    expect(m.html).toContain(
      "you meet <b>Dana &lt;Dee&gt; &amp; Fox</b> tomorrow at <b>10:00 a.m. Atlantic</b>.",
    );
    expect(await tick()).toEqual([]);
  });

  it("tells both of them fifteen minutes before", async () => {
    vi.setSystemTime(START - 19 * 60_000);
    const sent = await tick();
    const to = (who: string) => sent.filter((m) => m.to === who).at(-1);
    expect(to("pat@example.com").text).toContain(
      "Your time with Dana <Dee> & Fox starts at 10:00 a.m. Atlantic. Come up to the floor.",
    );
    expect(to("dana@example.com").subject).toBe("In 15 minutes: Pat Lee");
    expect(await tick()).toEqual([]);
  });
});
