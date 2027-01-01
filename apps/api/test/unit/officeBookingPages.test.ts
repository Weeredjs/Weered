import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The two pages behind the office's booking emails (routes/officeBooking.ts).
// The host answers a request on one; the visitor takes an offered time on the
// other. Each opens with the private key in its own link, and with nothing else.
const mails: any[] = [];
vi.mock("../../src/lib/email", () => ({
  sendMail: async (m: any) => void mails.push(m),
}));
vi.mock("../../src/lib/officeAlert", () => ({ alertOffice: async () => {} }));

import {
  active,
  book,
  defaultSettings,
  openSlots,
  readStore,
  writeStore,
} from "../../src/lib/officeBooking";
import officeBookingRoutes from "../../src/routes/officeBooking";

// Monday 2026-11-16, 08:00 Halifax.
const NOW = Date.parse("2026-11-16T12:00:00Z");
const dir = mkdtempSync(join(tmpdir(), "office-pages-"));
let app: ReturnType<typeof Fastify>;
let id = "";
let key = "";
/** Who is signed in as the host, looked up in the database: it takes a moment. */
let host: any = null;

const page = (path: string, query: Record<string, string>) =>
  app.inject({ method: "GET", url: `/office/booking/${path}`, query });
const press = (path: string, payload: any) =>
  app.inject({ method: "POST", url: `/office/booking/${path}`, payload });

beforeAll(async () => {
  vi.stubEnv("OFFICE_BOOKINGS_FILE", join(dir, "bookings.json"));
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  app = Fastify();
  await officeBookingRoutes(app, {
    authFromHeader: () => null,
    officeHostFromReq: async () => {
      await new Promise((r) => setTimeout(r, 20));
      return host;
    },
  });
});
afterAll(async () => {
  await app.close();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});
beforeEach(() => {
  mails.length = 0;
  const store = { settings: { ...defaultSettings(), confirmFirst: true }, bookings: [] };
  const start = openSlots(store)[0];
  const r = book(store, {
    start,
    name: "Pat <Lee>",
    email: "pat@example.com",
    note: "Two lives",
    by: "visitor",
  });
  if (!r.ok) throw new Error(r.error);
  writeStore(store);
  id = r.booking.id;
  key = r.booking.decideKey!;
});

describe("the host's page for a request", () => {
  it("opens with its own key, and shows who asked", async () => {
    const r = await page(`decide/${id}`, { k: key });
    expect(r.statusCode).toBe(200);
    expect(r.body).toContain("Pat &lt;Lee&gt; asked for");
    expect(r.body).toContain(`const K=${JSON.stringify(key)};`);
    expect(r.headers["cache-control"]).toBe("no-store");
  });

  it("stays shut for any other key, whatever it's made of", async () => {
    const other = (key[0] === "A" ? "B" : "A") + key.slice(1);
    // The third has as many letters as the real one, and more bytes.
    for (const k of ["", other, "é".repeat(key.length), `${key}x`]) {
      const r = await page(`decide/${id}`, { k });
      expect(r.statusCode).toBe(404);
      expect(r.body).not.toContain("Pat");
      expect((await press(`decide/${id}`, { k, do: "confirm" })).statusCode).toBe(404);
    }
    expect(readStore().bookings[0].status).toBe("pending");
    expect(mails).toEqual([]);
  });

  it("sends one invite when the host presses Confirm twice at once", async () => {
    host = { id: "host" };
    const both = await Promise.all([1, 2].map(() => press(`decide/${id}`, { do: "confirm" })));
    host = null;
    expect(both.map((r) => r.json().message.split(/[:.]/)[0]).sort()).toEqual([
      "Already confirmed",
      "Confirmed",
    ]);
    await new Promise((r) => setTimeout(r, 50));
    expect(mails.filter((m) => m.to === "pat@example.com")).toHaveLength(1);
  });

  it("confirms once", async () => {
    expect((await press(`decide/${id}`, { k: key, do: "confirm" })).json().message).toContain(
      "Confirmed. Pat has the invite",
    );
    await vi.waitFor(() => expect(mails.map((m) => m.to)).toContain("pat@example.com"));
    expect((await press(`decide/${id}`, { k: key, do: "confirm" })).json().message).toContain(
      "Already confirmed",
    );
    expect((await page(`decide/${id}`, { k: key })).body).toContain("Already confirmed");
  });
});

describe("the visitor's page for an offered time", () => {
  it("opens with its own key, books the time, and books it once", async () => {
    const [, second, third] = openSlots(readStore());
    await press(`decide/${id}`, { k: key, do: "suggest", times: [second, third] });
    const { offerKey } = readStore().bookings[0];
    await vi.waitFor(() => expect(mails).toHaveLength(1));
    expect(mails[0].text).toContain(offerKey);

    // The host's key is not the visitor's.
    expect((await page(`offer/${id}`, { k: key, start: second })).statusCode).toBe(404);
    const open = await page(`offer/${id}`, { k: offerKey!, start: second });
    expect(open.statusCode).toBe(200);
    expect(open.body).toContain("Book it");
    expect(open.body).toContain(`const K=${JSON.stringify(offerKey)};`);
    expect(open.body).not.toContain(key);

    expect((await press(`offer/${id}`, { k: key, start: second })).statusCode).toBe(404);
    expect((await press(`offer/${id}`, { k: offerKey, start: second })).json().ok).toBe(true);
    expect((await press(`offer/${id}`, { k: offerKey, start: third })).json().message).toContain(
      "You're already booked",
    );
    expect(
      readStore()
        .bookings.filter(active)
        .map((b) => b.start),
    ).toEqual([second]);
  });
});
