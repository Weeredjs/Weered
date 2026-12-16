import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const removed: string[] = [];
let firms: any[] = [];
vi.mock("../../src/lib/prisma", () => ({
  prisma: {
    invite: {
      count: async () => 2,
      deleteMany: async () => (removed.push("invites"), { count: 2 }),
    },
    lobbyAudit: { count: async () => 0, deleteMany: async () => ({ count: 0 }) },
    roomAudit: { count: async () => 0, deleteMany: async () => ({ count: 0 }) },
    globalAudit: {
      count: async () => 1,
      deleteMany: async () => (removed.push("audits"), { count: 1 }),
    },
    lobby: { findMany: async (q: any) => (q.select?.ownerId ? firms : []) },
    room: { count: async () => 0, deleteMany: async () => ({ count: 0 }) },
  },
}));
import { runRetention, lastRuns } from "../../src/lib/retention";

// The privacy policy's schedule (James 2026-12-06): counts until it's live,
// removes once it is, and every run is recorded.
describe("retention", () => {
  let dir = "";
  const now = Date.parse("2027-06-01T00:00:00Z");
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "ret-"));
    removed.length = 0;
    process.env.RETENTION_RUNS_FILE = join(dir, "runs.jsonl");
    process.env.MATE_LOG_FILE = join(dir, "mate.jsonl");
    process.env.FLOOR_CALENDARS_FILE = join(dir, "cal.json");
    process.env.FLOOR_ROSTERS_FILE = join(dir, "rosters.json");
    process.env.FLOOR_CALLS_FILE = join(dir, "calls.json");
    process.env.FLOOR_PAGES_FILE = join(dir, "pages.json");
    process.env.FLOOR_AFFILIATIONS_FILE = join(dir, "aff.json");
    firms = [];
    const ask = { by: "g", name: "Sam", reach: "902-555-0148", about: ["life"], room: "r" };
    writeFileSync(
      process.env.FLOOR_CALLS_FILE,
      JSON.stringify({
        floors: {
          f1: {
            offers: {},
            asks: [
              { ...ask, id: "old", at: "2026-01-10T15:00:00Z" },
              { ...ask, id: "new", at: "2027-05-10T15:00:00Z" },
            ],
          },
        },
      }),
    );
    writeFileSync(
      process.env.MATE_LOG_FILE,
      [
        JSON.stringify({ at: "2027-01-01T00:00:00Z", q: "old" }),
        JSON.stringify({ at: "2027-05-20T00:00:00Z", q: "new" }),
      ].join("\n") + "\n",
    );
    writeFileSync(
      process.env.FLOOR_CALENDARS_FILE,
      JSON.stringify({
        floors: {
          f1: {
            open: true,
            bookings: [
              { id: "a", start: "2026-01-10T15:00:00Z", end: "2026-01-10T15:30:00Z" },
              { id: "b", start: "2027-05-10T15:00:00Z", end: "2027-05-10T15:30:00Z" },
            ],
          },
        },
      }),
    );
    writeFileSync(
      process.env.FLOOR_ROSTERS_FILE,
      JSON.stringify({
        floors: {
          f1: {
            people: [
              { email: "a@x.ca", name: "A", addedAt: "2026-01-01T00:00:00Z" },
              { email: "b@x.ca", name: "B", addedAt: "2027-05-01T00:00:00Z" },
              {
                email: "c@x.ca",
                name: "C",
                addedAt: "2027-05-01T00:00:00Z",
                joinedAt: "2027-05-02T00:00:00Z",
              },
            ],
          },
        },
        applied: {},
      }),
    );
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    for (const k of [
      "RETENTION_RUNS_FILE",
      "MATE_LOG_FILE",
      "FLOOR_CALENDARS_FILE",
      "FLOOR_CALLS_FILE",
      "FLOOR_ROSTERS_FILE",
      "RETENTION_LIVE",
    ])
      delete process.env[k];
  });

  it("only counts until it's switched on, and records the run", async () => {
    const out = await runRetention(now);
    const by = Object.fromEntries(out.map((j) => [j.job, j]));
    expect(by["guest passes"]).toMatchObject({ found: 2, removed: 0 });
    expect(by["bookings"]).toMatchObject({ found: 1, removed: 0 });
    expect(by["questions to Mate"]).toMatchObject({ found: 1, removed: 0 });
    expect(by["roster entries"]).toMatchObject({ found: 2, removed: 0 });
    expect(removed).toEqual([]);
    expect(readFileSync(process.env.MATE_LOG_FILE!, "utf8")).toMatch(/old/);
    expect(lastRuns()[0]).toMatchObject({ live: false });
  });

  it("removes what's past its time once live", async () => {
    process.env.RETENTION_LIVE = "on";
    await runRetention(now);
    expect(removed.sort()).toEqual(["audits", "invites"]);
    expect(readFileSync(process.env.MATE_LOG_FILE!, "utf8")).not.toMatch(/old/);
    const calls = JSON.parse(readFileSync(process.env.FLOOR_CALLS_FILE!, "utf8"));
    expect(calls.floors.f1.asks.map((a: any) => a.id)).toEqual(["new"]);
    const cal = JSON.parse(readFileSync(process.env.FLOOR_CALENDARS_FILE!, "utf8"));
    expect(cal.floors.f1.bookings.map((b: any) => b.id)).toEqual(["b"]);
    const r = JSON.parse(readFileSync(process.env.FLOOR_ROSTERS_FILE!, "utf8"));
    expect(r.floors.f1.people.map((p: any) => p.name)).toEqual(["B"]);
    expect(lastRuns()[0]).toMatchObject({ live: true });
  });

  it("takes down a deleted firm's public page, and whoever has left a firm", async () => {
    const page = (people: object) => ({ on: true, about: "x", people });
    const at = "2027-01-01T00:00:00Z";
    writeFileSync(
      process.env.FLOOR_PAGES_FILE!,
      JSON.stringify({
        floors: {
          gone: page({ boss: at }),
          here: page({ boss: at, ana: at, left: at }),
          unread: page({ ana: at }),
        },
      }),
    );
    writeFileSync(
      process.env.FLOOR_AFFILIATIONS_FILE!,
      JSON.stringify({
        floors: { here: { domains: [], people: { ana: { status: "approved", at } } } },
      }),
    );
    firms = [
      { id: "gone", ownerId: "boss", deletedAt: new Date("2027-04-01") },
      { id: "here", ownerId: "boss", deletedAt: null },
      { id: "unread", ownerId: "boss", deletedAt: null },
    ];
    const job = (r: any[]) => r.find((x) => x.job === "firms' public pages");
    const kept = () => JSON.parse(readFileSync(process.env.FLOOR_PAGES_FILE!, "utf8")).floors;
    delete process.env.RETENTION_LIVE;
    expect(job(await runRetention(now))).toMatchObject({ found: 2, removed: 0 });
    expect(Object.keys(kept())).toEqual(["gone", "here", "unread"]);
    process.env.RETENTION_LIVE = "on";
    expect(job(await runRetention(now))).toMatchObject({ found: 2, removed: 2 });
    delete process.env.RETENTION_LIVE;
    expect(Object.keys(kept())).toEqual(["here", "unread"]);
    expect(Object.keys(kept().here.people)).toEqual(["boss", "ana"]);
    expect(Object.keys(kept().unread.people)).toEqual(["ana"]);
  });
});
