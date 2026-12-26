import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { writeJsonFile } from "./jsonStore";

/**
 * How many iPhones and how many Android phones open Reply All (James
 * 2026-12-26: "We really just need to know if IOS needs priority focus for
 * mobile"). Two totals a day, and nothing else: no name, no address, no page.
 *
 * A phone counts once a day. To tell a second visit from a second phone, a
 * scrambled mark of each is held in memory for that day only; the key it's
 * scrambled with is made here, is never written down, and goes with the day. A
 * restart forgets the marks, so a phone can count again after one.
 */
export type Phone = "ios" | "android";
type Totals = Record<string, { ios: number; android: number }>;

const FILE = () => process.env.PHONE_COUNT_FILE || "/opt/weered/phone-totals.json";
const KEEP_DAYS = 400;
/** Enough marks for a very big day; past it a phone may count twice. */
const MOST_MARKS = 50_000;

let day = "";
let key = randomBytes(32);
let seen = new Set<string>();

const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);

function read(): Totals {
  try {
    if (existsSync(FILE())) return JSON.parse(readFileSync(FILE(), "utf8")) || {};
  } catch {
    /* unreadable: writeJsonFile won't write over it */
  }
  return {};
}

/** Count a phone, once a day. True when it was new today. */
export function countPhone(phone: Phone, from: string, now = Date.now()): boolean {
  const today = dayOf(now);
  if (today !== day) {
    day = today;
    key = randomBytes(32);
    seen = new Set();
  }
  const mark = createHash("sha256").update(key).update(`${phone}|${from}`).digest("base64");
  if (seen.has(mark)) return false;
  if (seen.size < MOST_MARKS) seen.add(mark);
  const t = read();
  const row = t[today] || { ios: 0, android: 0 };
  row[phone] += 1;
  t[today] = row;
  const oldest = dayOf(now - KEEP_DAYS * 86_400_000);
  for (const d of Object.keys(t)) if (d < oldest) delete t[d];
  writeJsonFile(FILE(), t);
  return true;
}

/** The last 30 days, added up, and the first day there's a count for. */
export function phoneTotals(now = Date.now(), days = 30) {
  const from = dayOf(now - (days - 1) * 86_400_000);
  const t = read();
  const kept = Object.keys(t).filter((d) => d >= from);
  return {
    ios: kept.reduce((n, d) => n + (Number(t[d].ios) || 0), 0),
    android: kept.reduce((n, d) => n + (Number(t[d].android) || 0), 0),
    since: kept.reduce((a, d) => (!a || d < a ? d : a), "") || null,
  };
}
