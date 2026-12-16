// A firm's public page (James 2026-12-15, "a public front page per paid floor":
// "Also fine."): the one page of a floor a stranger can open and a search
// engine can list. It is off until the floor's owner writes it and turns it on.
// It shows what the owner wrote and nothing of the floor itself: no rooms, no
// chat, no who's here. One JSON file, no schema change.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import type { AffFile } from "./floorAffiliation";
import { cleanEmail } from "./officeBooking";
import { officeFloors } from "./officeFloors";
import { plain, tags, webAddress } from "./proProfile";

export const FLOOR_PAGES_FILE = () =>
  process.env.FLOOR_PAGES_FILE || "/opt/weered/floor-pages.json";

/** Where a firm serves, in the order people list them: coast to coast. */
export const PLACES: Record<string, string> = {
  BC: "British Columbia",
  AB: "Alberta",
  SK: "Saskatchewan",
  MB: "Manitoba",
  ON: "Ontario",
  QC: "Quebec",
  NB: "New Brunswick",
  NS: "Nova Scotia",
  PE: "Prince Edward Island",
  NL: "Newfoundland and Labrador",
  YT: "Yukon",
  NT: "Northwest Territories",
  NU: "Nunavut",
};

export type FloorPage = {
  on: boolean;
  about: string;
  services: string[];
  places: string[];
  town: string;
  website: string;
  phone: string;
  email: string;
  /** Who put themselves on it, and when. Never anyone's word but their own. */
  people: Record<string, string>;
  updatedAt: string;
};
export type PagesFile = { floors: Record<string, FloorPage> };

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const empty = (): FloorPage => ({
  on: false,
  about: "",
  services: [],
  places: [],
  town: "",
  website: "",
  phone: "",
  email: "",
  people: {},
  updatedAt: "",
});

/** A file that's there but can't be read throws: an empty start would be
 *  written over what's in it. */
export function readPages(file = FLOOR_PAGES_FILE()): PagesFile {
  if (!existsSync(file)) return { floors: {} };
  const j = JSON.parse(readFileSync(file, "utf8"));
  return { floors: j?.floors && typeof j.floors === "object" ? j.floors : {} };
}

export function writePages(p: PagesFile, file = FLOOR_PAGES_FILE()): void {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(p, null, 2), { mode: 0o600 });
  renameSync(tmp, file);
}

export function pageOf(p: PagesFile, floorId: string): FloorPage {
  const f = Object.hasOwn(p.floors, floorId) ? p.floors[floorId] : undefined;
  return { ...empty(), ...f, people: { ...(f?.people || {}) } };
}

/** A firm's own floor: not the Commons, a shared room, or one made ready for a
 *  firm that hasn't said yes (nobody is shown as a tenant before they are one). */
export function mayHavePage(floorId: string): { demo: boolean } | null {
  if (!ID.test(floorId)) return null;
  const f = officeFloors().find((x) => x.id === floorId);
  return f && f.kind === "suite" && f.tier !== "space" && !f.preview ? { demo: f.demo } : null;
}

/** A phone number as people write one, or "" for none, or null for not one. */
export function phoneNumber(v: unknown): string | null {
  const s = plain(v, 40);
  if (!s) return "";
  const digits = s.replace(/\D/g, "").length;
  return digits >= 7 && digits <= 15 && /^[\d\s()+.,x#extEXT-]+$/.test(s) ? s : null;
}

/** Naming people in public waits on the privacy policy's paragraph about it
 *  (James's word); until then nobody can be added and nobody is shown. */
export const peopleListed = () => process.env.FLOOR_PAGE_PEOPLE === "on";

export const ABOUT_MIN = 40;

/** Apply what the owner sent, only those fields, or say what's wrong. */
export function editPage(
  page: FloorPage,
  body: Record<string, unknown>,
  now = Date.now(),
): { ok: true; page: FloorPage } | { ok: false; message: string } {
  const next: FloorPage = { ...page };
  if ("about" in body) next.about = plain(body.about, 1500, true);
  if ("services" in body) next.services = tags(body.services, 12, 48);
  if ("town" in body) next.town = plain(body.town, 60);
  if ("places" in body) {
    const picked = Array.isArray(body.places) ? body.places : [];
    next.places = Object.keys(PLACES).filter((k) => picked.includes(k));
  }
  if ("website" in body) {
    const w = webAddress(body.website);
    if (w === null) return { ok: false, message: "That website address doesn't look right." };
    next.website = w;
  }
  if ("phone" in body) {
    const n = phoneNumber(body.phone);
    if (n === null) return { ok: false, message: "That phone number doesn't look right." };
    next.phone = n;
  }
  if ("email" in body) {
    const typed = plain(body.email, 190);
    const e = typed ? cleanEmail(typed) : "";
    if (typed && !e) return { ok: false, message: "That email address doesn't look right." };
    next.email = e || "";
  }
  if (typeof body.on === "boolean") next.on = body.on;
  if (next.on && next.about.length < ABOUT_MIN)
    return {
      ok: false,
      message: "Write a sentence or two about the firm first, then turn the page on.",
    };
  next.updatedAt = new Date(now).toISOString();
  return { ok: true, page: next };
}

/** Whether this person may be on the firm's page: its owner, or someone the
 *  firm has confirmed. */
export function worksThere(a: AffFile, floorId: string, userId: string, ownerId: string | null) {
  return userId === ownerId || a.floors[floorId]?.people?.[userId]?.status === "approved";
}

/** Who shows on the page: they added themselves, they still work there, and
 *  they added themselves since the firm last took them on. Someone removed and
 *  later confirmed again isn't put back on a public page without asking. */
export function shownPeople(
  a: AffFile,
  floorId: string,
  page: FloorPage,
  ownerId: string | null,
): string[] {
  if (!peopleListed()) return [];
  return Object.entries(page.people)
    .filter(([uid, at]) => {
      if (uid === ownerId) return true;
      const who = a.floors[floorId]?.people?.[uid];
      return who?.status === "approved" && Date.parse(at) >= Date.parse(who.at);
    })
    .sort((x, y) => x[1].localeCompare(y[1]))
    .map(([uid]) => uid);
}
