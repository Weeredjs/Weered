// Who works at a firm, as its floor's owner says (James 2026-12-05: "only the
// owner of a floor can approve an advisor/employee setting their floor as
// their affiliation ... make it both. The domain or approval. Only approved
// users get access to the fathom subscription though").
//
// - The owner lists the firm's email domains. Someone whose VERIFIED sign-in
//   email is on one joins at once (via "domain"); the owner can remove them.
// - Anyone else (a Gmail address, a contractor) asks; the owner approves.
// - Fathom is never part of it: the owner turns it on person by person, and
//   they still need their own Fathom seat (routes/fathomLink.ts).
// One firm per person: asking another floor withdraws the last. One JSON file.
import { existsSync, readFileSync } from "node:fs";
import { writeJsonFile } from "./jsonStore";

export const AFFILIATION_FILE = () =>
  process.env.FLOOR_AFFILIATIONS_FILE || "/opt/weered/floor-affiliations.json";

export type AffStatus = "approved" | "requested";
export type Affiliate = {
  status: AffStatus;
  via: "domain" | "owner";
  name: string;
  email?: string;
  at: string;
  fathom?: boolean;
};
export type FloorPeople = {
  domains: string[];
  people: Record<string, Affiliate>;
  /** Who the owner took off, or who left: their address doesn't walk them back in. */
  out?: Record<string, "removed" | "left">;
};
export type AffFile = { floors: Record<string, FloorPeople> };

export function readAff(file = AFFILIATION_FILE()): AffFile {
  try {
    if (existsSync(file)) {
      const j = JSON.parse(readFileSync(file, "utf8"));
      if (j?.floors && typeof j.floors === "object") return { floors: j.floors };
    }
  } catch {
    /* broken reads as empty, and is never written over (lib/jsonStore.ts) */
  }
  return { floors: {} };
}

export function writeAff(a: AffFile, file = AFFILIATION_FILE()): void {
  writeJsonFile(file, a, 2);
}

export function floorPeople(a: AffFile, id: string): FloorPeople {
  const f = (a.floors[id] ||= { domains: [], people: {} });
  f.domains = Array.isArray(f.domains) ? f.domains : [];
  f.people = f.people && typeof f.people === "object" ? f.people : {};
  return f;
}

/** Webmail and home internet: never a firm's domain, nor is anything under one
 *  (ns.sympatico.ca). The families below cover every country's ending
 *  (hotmail.ca, yahoo.co.uk). */
const PUBLIC_MAIL = new Set(
  `gmail.com googlemail.com me.com mac.com icloud.com aol.com aim.com proton.me protonmail.com
  protonmail.ch pm.me gmx.com gmx.net gmx.de web.de mail.com email.com usa.com fastmail.com
  fastmail.fm hey.com hushmail.com tutanota.com tuta.com tuta.io zoho.com zohomail.com mail.ru
  yandex.com yandex.ru qq.com 163.com 126.com naver.com inbox.com lycos.com duck.com
  privaterelay.appleid.com shaw.ca shawcable.net telus.net rogers.com rogers.blackberry.net
  sympatico.ca bell.net bellaliant.net bellaliant.ca aliant.net nbnet.nb.ca nfld.net nf.net
  nl.rogers.com eastlink.ca accesscable.net accesswave.ca auracom.com ns.sympatico.ca pei.sympatico.ca
  videotron.ca videotron.net cogeco.ca cogeco.net sasktel.net mts.net mymts.net xplornet.com
  xplornet.ca teksavvy.com primus.ca look.ca execulink.com distributel.net fido.ca virginmobile.ca
  koodomobile.com freedommobile.ca northwestel.net tbaytel.net wightman.ca golden.net vianet.ca
  comcast.net verizon.net att.net sbcglobal.net bellsouth.net cox.net charter.net spectrum.net
  earthlink.net optonline.net juno.com btinternet.com sky.com virginmedia.com ntlworld.com`
    .split(/\s+/)
    .filter(Boolean),
);
const MAIL_FAMILY =
  /(^|\.)(hotmail|outlook|live|msn|yahoo|ymail|rocketmail|gmx)(\.[a-z]{2,3}){1,2}$/;
/** Endings a whole province or country shares: firm.ns.ca is a firm, ns.ca isn't. */
const SHARED_ENDING =
  /^((ab|bc|mb|nb|nf|nl|ns|nt|nu|on|pe|qc|sk|yt|gc)\.ca|(co|org|ac|gov|net|ltd|plc|me)\.uk|(com|net|org|edu|gov|co)\.[a-z]{2})$/;
export function sharedDomain(d: string): boolean {
  if (SHARED_ENDING.test(d) || MAIL_FAMILY.test(d)) return true;
  const parts = d.split(".");
  return parts.some((_, i) => PUBLIC_MAIL.has(parts.slice(i).join(".")));
}

const DOMAIN = /^(?=.{3,190}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;

/** The owner's list, cleaned: lower case, no "@" or "www.", no webmail, at most 10. */
export function cleanDomains(raw: unknown): { domains: string[]; refused: string[] } {
  const list = Array.isArray(raw) ? raw : String(raw || "").split(/[\s,;]+/);
  const domains: string[] = [];
  const refused: string[] = [];
  for (const x of list) {
    // Cut first (hardening 2026-12-08): the patterns below take time with the
    // square of what they're given. No domain, with a name and a path, needs more.
    const d = String(x || "")
      .slice(0, 320)
      .trim()
      .toLowerCase()
      .replace(/^.*@/, "")
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .replace(/\/.*$/, "");
    if (!d) continue;
    if (!DOMAIN.test(d) || sharedDomain(d)) {
      refused.push(d);
      continue;
    }
    if (!domains.includes(d)) domains.push(d);
  }
  return { domains: domains.slice(0, 10), refused };
}

/** Whether a verified address is on one of the firm's domains (or a subdomain). */
export function onDomain(email: string | null | undefined, domains: string[]): boolean {
  const at =
    String(email || "")
      .toLowerCase()
      .split("@")[1] || "";
  if (!at) return false;
  // A shared one saved before the list was longer counts for nobody.
  return domains.some((d) => (at === d || at.endsWith(`.${d}`)) && !sharedDomain(d));
}

/** The floor a person is with (approved) or has asked (requested), if any. */
export function affiliationOf(
  a: AffFile,
  userId: string,
): { floor: string; who: Affiliate } | null {
  let asked: { floor: string; who: Affiliate } | null = null;
  for (const [floor, f] of Object.entries(a.floors)) {
    const who = f.people?.[userId];
    if (!who) continue;
    if (who.status === "approved") return { floor, who };
    asked ||= { floor, who };
  }
  return asked;
}

/** Off a firm's list, and kept off: the site looks for a firm by e-mail domain
 *  on every page, and used to put a removed employee straight back
 *  (hardening 2026-12-22). */
export function takeOff(f: FloorPeople, userId: string, how: "removed" | "left"): boolean {
  if (!f.people?.[userId]) return false;
  delete f.people[userId];
  (f.out ||= {})[userId] = how;
  return true;
}

/** Ask a floor (or join it, on a matching verified domain); withdraws any other. */
export function askFloor(
  a: AffFile,
  floorId: string,
  user: { id: string; name: string; verifiedEmail: string | null },
  now = Date.now(),
): Affiliate {
  for (const [id, f] of Object.entries(a.floors)) if (id !== floorId) delete f.people?.[user.id];
  const f = floorPeople(a, floorId);
  const have = f.people[user.id];
  if (have?.status === "approved") return have;
  // Taken off by the owner: asking again is for the owner to answer, whatever
  // address they still have. Someone who left can walk back in.
  const match = f.out?.[user.id] !== "removed" && onDomain(user.verifiedEmail, f.domains);
  if (match) delete f.out?.[user.id];
  const next: Affiliate = {
    status: match ? "approved" : "requested",
    via: match ? "domain" : "owner",
    name: user.name.slice(0, 80),
    ...(user.verifiedEmail ? { email: user.verifiedEmail } : {}),
    at: new Date(now).toISOString(),
  };
  f.people[user.id] = next;
  return next;
}

/** May this person open Fathom cases on this floor? The owner always; anyone
 *  else only once the owner has switched Fathom on for them. A floor whose
 *  owner has never listed anyone keeps the old rule (its admins). */
export function fathomAllowed(
  a: AffFile,
  floorId: string,
  userId: string,
  isOwner: boolean,
): boolean {
  if (isOwner) return true;
  const f = a.floors[floorId];
  if (!f || !(Object.keys(f.people || {}).length || Object.keys(f.out || {}).length)) return true;
  const who = f.people[userId];
  return !!who && who.status === "approved" && who.fathom === true;
}

/** A deleted account leaves every firm's list: the verified email kept there
 *  went on being shown to the floor's owner (hardening 2026-12-20). */
export function forgetPerson(userId: string, file = AFFILIATION_FILE()): boolean {
  const a = readAff(file);
  let changed = false;
  for (const f of Object.values(a.floors)) {
    if (f?.people?.[userId] || f?.out?.[userId]) {
      delete f.people?.[userId];
      delete f.out?.[userId];
      changed = true;
    }
  }
  if (changed) writeAff(a, file);
  return changed;
}
