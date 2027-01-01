import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Taking yourself off the list for a floor's event (routes/floorCalendar.ts).
vi.mock("../../src/lib/email", () => ({ sendMail: async () => ({ ok: true }) }));
vi.mock("../../src/lib/prisma", () => ({ prisma: {} }));

import floorCalendarRoutes from "../../src/routes/floorCalendar";

const dir = mkdtempSync(join(tmpdir(), "event-list-"));
const file = join(dir, "calendars.json");
const on = (userId: string) => ({ key: userId, userId, name: userId, email: "", at: "" });
let app: ReturnType<typeof Fastify>;

const off = (event: string, as = "ann") =>
  app.inject({
    method: "DELETE",
    url: `/events/${event}/rsvp`,
    headers: as ? { authorization: as } : {},
  });

beforeAll(async () => {
  vi.stubEnv("FLOOR_CALENDARS_FILE", file);
  app = Fastify();
  await floorCalendarRoutes(app, {
    authFromHeader: (h?: string) => (h ? { id: h, name: h } : null),
  } as any);
});
afterAll(async () => {
  await app.close();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});
beforeEach(() =>
  writeFileSync(
    file,
    JSON.stringify({ floors: {}, rsvps: { e1: [on("ann"), on("bob")] }, invited: {} }),
  ),
);
const lists = () => JSON.parse(readFileSync(file, "utf8")).rsvps;

describe("leaving an event's list", () => {
  it("takes off the person asking, and nobody else", async () => {
    const r = await off("e1");
    expect(r.json()).toEqual({ ok: true, count: 1 });
    expect(lists().e1.map((x: any) => x.userId)).toEqual(["bob"]);
  });

  it("changes nothing for someone who isn't on it, or an event that isn't there", async () => {
    rmSync(file);
    expect((await off("e1", "cam")).json()).toEqual({ ok: true, count: 0 });
    for (const id of ["nothing-here", "__proto__", "constructor"]) {
      const r = await off(id);
      expect([r.statusCode, r.json().count]).toEqual([200, 0]);
    }
    expect(existsSync(file)).toBe(false); // nothing was written
  });

  it("needs someone signed in", async () => {
    expect((await off("e1", "")).statusCode).toBe(401);
    expect(lists().e1).toHaveLength(2);
  });
});
