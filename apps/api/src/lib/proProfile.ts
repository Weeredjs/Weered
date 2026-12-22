// A member's professional profile on the network's hosts (James 2026-12-05:
// "your company profile, your bio, basically your linked in without your entire
// history of work experience"). The title, firm and LinkedIn page stay on the
// user row (routes/officeAuth.ts); the rest is kept here, one entry per member:
//
//   PRO_PROFILES_FILE (default /opt/weered/pro-profiles.json)
//
// Everything is the member's own words, cleaned to plain text and capped. It is
// shown to anyone who opens their card, like a business card.
import fs from "node:fs";
import { writeJsonFile } from "./jsonStore";

export const COMPANY_SIZES = ["1", "2-10", "11-50", "51-200", "201-1000", "1000+"] as const;

export type ProProfile = {
  about: string;
  /** One line for the hover card (James 2026-12-06: "in the hover card with
   *  some bio info"), never beside the name. */
  bio: string;
  location: string;
  website: string;
  specialties: string[];
  designations: string[];
  languages: string[];
  company: { about: string; website: string; size: string; lines: string[] };
  at: number;
};

type Store = { people: Record<string, ProProfile> };

const FILE = () => process.env.PRO_PROFILES_FILE || "/opt/weered/pro-profiles.json";
let cache: { mtime: number; store: Store } | null = null;

function readStore(): Store {
  const file = FILE();
  try {
    const mtime = fs.statSync(file).mtimeMs;
    if (cache && cache.mtime === mtime) return cache.store;
    const j = JSON.parse(fs.readFileSync(file, "utf8"));
    const store: Store = j && typeof j.people === "object" && j.people ? j : { people: {} };
    cache = { mtime, store };
    return store;
  } catch {
    return { people: {} };
  }
}

function writeStore(s: Store) {
  const file = FILE();
  writeJsonFile(file, s);
  cache = null;
}

export function emptyPro(): ProProfile {
  return {
    about: "",
    bio: "",
    location: "",
    website: "",
    specialties: [],
    designations: [],
    languages: [],
    company: { about: "", website: "", size: "", lines: [] },
    at: 0,
  };
}

/** Plain text: no control characters or markup brackets, runs of spaces made
 *  one, trimmed to max. Line breaks survive where multi is set. */
export function plain(v: unknown, max: number, multi = false): string {
  if (typeof v !== "string") return "";
  let s = v.replace(/[<>]/g, "");
  s = multi
    ? s
        .replace(/\r\n?/g, "\n")

        .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, "")
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
    : s.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ");
  return s.trim().slice(0, max).trim();
}

/** A web address: https only (http is made https), at most 200 characters. */
export function webAddress(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return "";
  const withScheme = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname)) return null;
    if (u.username || u.password) return null;
    u.protocol = "https:";
    const out = u.toString();
    return out.length <= 200 ? out : null;
  } catch {
    return null;
  }
}

/** A short list of tags: each cleaned and capped, no repeats, at most n. */
export function tags(v: unknown, n: number, each: number): string[] {
  const list = Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const x of list) {
    const t = plain(x, each);
    const k = t.toLowerCase();
    if (!t || seen.has(k)) continue;
    seen.add(k);
    out.push(t);
    if (out.length >= n) break;
  }
  return out;
}

/** Members whose credentials or line of bio carry these words (Reply All's
 *  search, routes/officeSearch.ts). */
export function proIdsMatching(q: string, max = 40): string[] {
  const k = q.trim().toLowerCase();
  if (k.length < 2) return [];
  const out: string[] = [];
  for (const [id, p] of Object.entries(readStore().people)) {
    const hay = `${(p.designations || []).join(" ")} ${p.bio || ""}`.toLowerCase();
    if (hay.includes(k)) out.push(id);
    if (out.length >= max) break;
  }
  return out;
}

export function proOf(userId: string): ProProfile {
  const p = readStore().people[userId];
  if (!p) return emptyPro();
  const e = emptyPro();
  return { ...e, ...p, company: { ...e.company, ...(p.company || {}) } };
}

/** Their account is gone. */
export function dropPro(userId: string): void {
  const s = readStore();
  if (!s.people[userId]) return;
  const { [userId]: _gone, ...people } = s.people;
  writeStore({ people });
}

export class ProProfileError extends Error {}

/** Apply the fields the member sent (only those) and keep the result. */
export function savePro(userId: string, body: any): ProProfile {
  const cur = proOf(userId);
  const next: ProProfile = { ...cur, company: { ...cur.company } };
  if ("about" in body) next.about = plain(body.about, 1500, true);
  if ("bio" in body) next.bio = plain(body.bio, 140);
  if ("location" in body) next.location = plain(body.location, 60);
  if ("website" in body) {
    const w = webAddress(body.website);
    if (w === null) throw new ProProfileError("That website address doesn't look right.");
    next.website = w;
  }
  if ("specialties" in body) next.specialties = tags(body.specialties, 10, 40);
  if ("designations" in body) next.designations = tags(body.designations, 8, 24);
  if ("languages" in body) next.languages = tags(body.languages, 6, 24);
  const c = body.company && typeof body.company === "object" ? body.company : null;
  if (c) {
    if ("about" in c) next.company.about = plain(c.about, 1000, true);
    if ("website" in c) {
      const w = webAddress(c.website);
      if (w === null) throw new ProProfileError("The firm's website address doesn't look right.");
      next.company.website = w;
    }
    if ("size" in c)
      next.company.size = (COMPANY_SIZES as readonly string[]).includes(String(c.size))
        ? String(c.size)
        : "";
    if ("lines" in c) next.company.lines = tags(c.lines, 10, 40);
  }
  next.at = Date.now();
  const s = readStore();
  writeStore({ people: { ...s.people, [userId]: next } });
  return next;
}
