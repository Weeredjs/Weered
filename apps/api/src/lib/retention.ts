// How long Reply All keeps things (the privacy policy, James 2026-12-06: "What
// is standard for investigations, audits? ... use your best judgment"; Daily
// Ops' schedule). Once a day each job finds what's past its time and, when
// RETENTION_LIVE=on, removes it; until then it only counts (the policy goes
// live on James's word). Every run is written to RETENTION_RUNS_FILE, so we can
// show it ran.
//
//   guest passes        30 days after the pass ends (guest accounts themselves
//                       go the hour they end: index.ts)
//   bookings            12 months after the meeting
//   requests for a call 12 months after they asked, or 30 days after the floor went
//   firms' public pages 30 days after the floor went; a person, once they leave
//   questions to Mate   90 days
//   audit records       12 months (floor, room and site audits)
//   roster entries      12 months for someone who never joined
//   deleted floors      their rooms and messages, 30 days after the floor went
//   server logs         Caddy and pm2 rotate in days, under the 90 allowed
//   billing             6 years: kept by Stripe; nothing here holds card data
import { appendFileSync, existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { prisma } from "./prisma";
import { log } from "./logger";
import { readCal, writeCal } from "./floorCalendar";
import { readCalls, writeCalls } from "./floorCalls";
import { readPages, worksThere, writePages } from "./floorPage";
import { readAff } from "./floorAffiliation";
import { readRosters, writeRosters, type RosterPerson } from "./floorRoster";

const DAY = 86400_000;
const live = () => process.env.RETENTION_LIVE === "on";
const RUNS = () => process.env.RETENTION_RUNS_FILE || "/opt/weered/retention-runs.jsonl";
const MATE_LOG = () => process.env.MATE_LOG_FILE || "/opt/weered/ra-mate-log.jsonl";

export type JobResult = { job: string; found: number; removed: number; note?: string };

async function guestPasses(now: number): Promise<JobResult> {
  const where = { type: "GUEST" as any, expiresAt: { lt: new Date(now - 30 * DAY) } };
  const found = await prisma.invite.count({ where });
  const removed = live() && found ? (await prisma.invite.deleteMany({ where })).count : 0;
  return { job: "guest passes", found, removed };
}

function bookings(now: number): JobResult {
  const cal = readCal();
  let found = 0;
  for (const f of Object.values(cal.floors || {})) {
    const keep = (f.bookings || []).filter((b) => Date.parse(b.end || b.start) >= now - 365 * DAY);
    found += (f.bookings || []).length - keep.length;
    if (live()) f.bookings = keep;
  }
  // An event's list of who came, a year after the last of them signed up.
  for (const [id, list] of Object.entries(cal.rsvps || {})) {
    if (!list.length || list.some((r) => Date.parse(r.at) >= now - 365 * DAY)) continue;
    found += list.length;
    if (live()) delete cal.rsvps[id];
  }
  if (live() && found) writeCal(cal);
  return { job: "bookings", found, removed: live() ? found : 0 };
}

async function callRequests(now: number): Promise<JobResult> {
  // The database first, the list after: someone may ask while it answers, and
  // theirs mustn't be written over.
  const gone = new Set(
    (
      await prisma.lobby.findMany({
        where: {
          id: { in: Object.keys(readCalls().floors) },
          deletedAt: { lt: new Date(now - 30 * DAY) },
        },
        select: { id: true },
      })
    ).map((l) => l.id),
  );
  const c = readCalls();
  let found = 0;
  for (const [id, f] of Object.entries(c.floors)) {
    const keep = gone.has(id) ? [] : f.asks.filter((a) => Date.parse(a.at) >= now - 365 * DAY);
    found += f.asks.length - keep.length;
    if (live()) f.asks = keep;
  }
  if (live() && found) writeCalls(c);
  return { job: "requests for a call", found, removed: live() ? found : 0 };
}

/** A firm's public page goes with its floor; someone who has left the firm
 *  comes off what's kept, not only off what's shown (lib/floorPage.ts). */
async function firmPages(now: number): Promise<JobResult> {
  const ids = Object.keys(readPages().floors);
  const lobbies = ids.length
    ? await prisma.lobby.findMany({
        where: { id: { in: ids } },
        select: { id: true, ownerId: true, deletedAt: true },
      })
    : [];
  // The database first, the pages after, with nothing awaited before the write.
  const store = readPages();
  const aff = readAff();
  let found = 0;
  for (const l of lobbies) {
    const page = store.floors[l.id];
    if (!page) continue;
    if (l.deletedAt && l.deletedAt.getTime() < now - 30 * DAY) {
      found++;
      if (live()) delete store.floors[l.id];
      continue;
    }
    // A firm list that couldn't be read looks empty: nobody is dropped on its word.
    if (!aff.floors[l.id]) continue;
    for (const uid of Object.keys(page.people || {})) {
      if (worksThere(aff, l.id, uid, l.ownerId)) continue;
      found++;
      if (live()) delete page.people[uid];
    }
  }
  if (live() && found) writePages(store);
  return { job: "firms' public pages", found, removed: live() ? found : 0 };
}

function mateQuestions(now: number): JobResult {
  const file = MATE_LOG();
  if (!existsSync(file)) return { job: "questions to Mate", found: 0, removed: 0 };
  const lines = readFileSync(file, "utf8").split("\n").filter(Boolean);
  const keep = lines.filter((l) => {
    try {
      return Date.parse(JSON.parse(l).at) >= now - 90 * DAY;
    } catch {
      return false;
    }
  });
  const found = lines.length - keep.length;
  if (live() && found) {
    writeFileSync(file + ".tmp", keep.map((l) => l + "\n").join(""));
    renameSync(file + ".tmp", file);
  }
  return { job: "questions to Mate", found, removed: live() ? found : 0 };
}

async function audits(now: number): Promise<JobResult> {
  const before = new Date(now - 365 * DAY);
  const [a, b, c] = await Promise.all([
    prisma.lobbyAudit.count({ where: { ts: { lt: before } } }),
    prisma.roomAudit.count({ where: { ts: { lt: before } } }),
    prisma.globalAudit.count({ where: { createdAt: { lt: before } } }),
  ]);
  const found = a + b + c;
  let removed = 0;
  if (live() && found) {
    removed += (await prisma.lobbyAudit.deleteMany({ where: { ts: { lt: before } } })).count;
    removed += (await prisma.roomAudit.deleteMany({ where: { ts: { lt: before } } })).count;
    removed += (await prisma.globalAudit.deleteMany({ where: { createdAt: { lt: before } } }))
      .count;
  }
  return { job: "audit records", found, removed };
}

function rosterEntries(now: number): JobResult {
  // An entry's job is done once its person joins (it's their account then); one
  // nobody claims goes after a year. Entries get their date the first night.
  const r = readRosters();
  let found = 0;
  let changed = false;
  for (const f of Object.values(r.floors)) {
    const people = f.people as Array<RosterPerson & { addedAt?: string; joinedAt?: string }>;
    for (const p of people)
      if (!p.addedAt) {
        p.addedAt = new Date(now).toISOString();
        changed = true;
      }
    const keep = people.filter((p) => !p.joinedAt && Date.parse(p.addedAt!) >= now - 365 * DAY);
    found += people.length - keep.length;
    if (live() && keep.length !== people.length) {
      f.people = keep;
      changed = true;
    }
  }
  if (changed) writeRosters(r);
  return { job: "roster entries", found, removed: live() ? found : 0 };
}

async function deletedFloors(now: number): Promise<JobResult> {
  const gone = await prisma.lobby.findMany({
    where: { deletedAt: { lt: new Date(now - 30 * DAY) } },
    select: { id: true },
  });
  if (!gone.length) return { job: "deleted floors' rooms", found: 0, removed: 0 };
  const where = { lobbyId: { in: gone.map((g) => g.id) } };
  const found = await prisma.room.count({ where });
  // Rooms take their messages and audits with them (onDelete: Cascade).
  const removed = live() && found ? (await prisma.room.deleteMany({ where })).count : 0;
  return { job: "deleted floors' rooms", found, removed };
}

/** Run every job once and record the run. */
export async function runRetention(now = Date.now()): Promise<JobResult[]> {
  const out: JobResult[] = [];
  for (const job of [
    guestPasses,
    bookings,
    callRequests,
    firmPages,
    mateQuestions,
    audits,
    rosterEntries,
    deletedFloors,
  ]) {
    try {
      out.push(await job(now));
    } catch (e) {
      log.error("[retention]", job.name, e);
      out.push({
        job: job.name,
        found: 0,
        removed: 0,
        note: "failed: " + String((e as any)?.message || e).slice(0, 120),
      });
    }
  }
  out.push({
    job: "server logs",
    found: 0,
    removed: 0,
    note: "rotated by Caddy and pm2 within days",
  });
  try {
    appendFileSync(
      RUNS(),
      JSON.stringify({ at: new Date(now).toISOString(), live: live(), jobs: out }) + "\n",
    );
  } catch (e) {
    log.error("[retention] run record", e);
  }
  return out;
}

/** The last few runs, newest first. */
export function lastRuns(n = 14): any[] {
  try {
    if (!existsSync(RUNS())) return [];
    return readFileSync(RUNS(), "utf8")
      .split("\n")
      .filter(Boolean)
      .slice(-n)
      .reverse()
      .map((l) => JSON.parse(l));
  } catch {
    return [];
  }
}
