// A founding floor's roster (James 2026-12-06: "catch the girls alongside Lyn
// when registering their account but auto filling their titles, company and
// logo in the profile ... auto added to a team together and as friends. Just
// have it all completed for them"). Staff list who works at the firm; when one
// of them signs in with that address proven (a confirmed password account, or
// Google / LinkedIn), once:
//   - their card fills in where it's empty: their name, title, the firm, and
//     their designations (whatever they've typed already stays theirs);
//   - they're on the floor, confirmed by the firm (the card's firm and mark);
//   - they're in the firm's team (a crew named for it), its lead leading it;
//   - they're colleagues (friends, accepted) with everyone else on the roster
//     who's already here.
// The floor's owner is still whoever claims it (routes/floorClaims.ts).
//   FLOOR_ROSTERS_FILE (default /opt/weered/floor-rosters.json):
//   { floors: { <floorId>: { team?, people: [{ email, name, title?, credentials?, lead? }],
//               crewId? } }, applied: { <userId>: "<floorId> <iso>" } }
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { prisma } from "./prisma";
import { log } from "./logger";
import { askFloor, readAff, writeAff } from "./floorAffiliation";
import { proOf, savePro } from "./proProfile";

export type RosterPerson = {
  email: string;
  name: string;
  title?: string;
  credentials?: string;
  /** Leads the firm's team. */
  lead?: boolean;
};
export type FloorRoster = { team?: string; people: RosterPerson[]; crewId?: string };
export type RosterFile = { floors: Record<string, FloorRoster>; applied: Record<string, string> };

const FILE = () => process.env.FLOOR_ROSTERS_FILE || "/opt/weered/floor-rosters.json";

export function readRosters(): RosterFile {
  try {
    if (!existsSync(FILE())) return { floors: {}, applied: {} };
    const j = JSON.parse(readFileSync(FILE(), "utf8"));
    return { floors: j?.floors || {}, applied: j?.applied || {} };
  } catch {
    return { floors: {}, applied: {} };
  }
}
export function writeRosters(r: RosterFile) {
  const tmp = FILE() + ".tmp";
  writeFileSync(tmp, JSON.stringify(r, null, 1), { mode: 0o600 });
  renameSync(tmp, FILE());
}

/** The roster entry for an address, and its floor. */
export function rosterFor(
  r: RosterFile,
  email: string | null | undefined,
): { floorId: string; person: RosterPerson } | null {
  const e = String(email || "")
    .trim()
    .toLowerCase();
  if (!e) return null;
  for (const [floorId, f] of Object.entries(r.floors))
    for (const person of f.people || [])
      if (String(person.email).trim().toLowerCase() === e) return { floorId, person };
  return null;
}

/** A name that's only their handle (letters, digits, underscores, no space). */
const isHandle = (name: string, key: string) =>
  !name || name === key || (/^[a-z0-9_]+$/i.test(name) && !/\s/.test(name));

/**
 * Set a rostered person up, once. `verifiedEmail` is the address their sign-in
 * has proven (never one they only typed). Returns the floor, or null.
 */
export async function applyRoster(
  userId: string,
  verifiedEmail: string | null,
): Promise<string | null> {
  if (!verifiedEmail) return null;
  const r = readRosters();
  if (r.applied[userId]) return null;
  const hit = rosterFor(r, verifiedEmail);
  if (!hit) return null;
  const { floorId, person } = hit;
  const floor = await prisma.lobby.findUnique({
    where: { id: floorId },
    select: { id: true, name: true, deletedAt: true },
  });
  if (!floor || floor.deletedAt) return null;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, usernameKey: true, proTitle: true, proFirm: true },
  });
  if (!user) return null;
  // Mark it first, on a fresh read with no await before the write: a second
  // sign-in racing this one does nothing, and a roster edit made during the
  // lookups survives. The entry notes it's been used (lib/retention.ts lets
  // it go then).
  const r2 = readRosters();
  if (r2.applied[userId] || !r2.floors[floorId]) return null;
  r2.applied[userId] = `${floorId} ${new Date().toISOString()}`;
  const entry = r2.floors[floorId].people.find(
    (p) => String(p.email).trim().toLowerCase() === String(person.email).trim().toLowerCase(),
  ) as (RosterPerson & { joinedAt?: string }) | undefined;
  if (entry) entry.joinedAt = new Date().toISOString();
  writeRosters(r2);

  try {
    // 1. Their card, where it's empty.
    await prisma.user.update({
      where: { id: userId },
      data: {
        ...(isHandle(user.name || "", user.usernameKey || "") && person.name
          ? { name: person.name }
          : {}),
        ...(!user.proTitle && person.title ? { proTitle: person.title } : {}),
        ...(!user.proFirm ? { proFirm: floor.name } : {}),
      },
    });
    if (person.credentials && !proOf(userId).designations.length)
      savePro(userId, { designations: person.credentials.split(/[,;]\s*/).filter(Boolean) });

    // 2. On the floor, confirmed by the firm.
    const a = readAff();
    const who = askFloor(a, floorId, {
      id: userId,
      name: person.name || user.name || "Member",
      verifiedEmail,
    });
    who.status = "approved";
    if (who.via !== "domain") who.via = "owner";
    writeAff(a);
    const mem = await prisma.lobbyMember.findUnique({
      where: { lobbyId_userId: { lobbyId: floorId, userId } },
      select: { id: true },
    });
    if (!mem)
      await prisma.lobbyMember.create({
        data: {
          lobbyId: floorId,
          userId,
          name: person.name || user.name || "",
          role: "MEMBER",
          roleLevel: 2,
        },
      });

    // 3. The firm's team.
    const fresh = readRosters();
    const fr = fresh.floors[floorId];
    let crewId = fr.crewId || "";
    const crew = crewId ? await prisma.crew.findUnique({ where: { id: crewId } }) : null;
    if (!crew) {
      const c = await prisma.crew.create({
        data: {
          name: fr.team || floor.name,
          ownerId: userId,
          description: `${floor.name} on Reply All.`,
        },
      });
      crewId = c.id;
      // Fresh read, no await before the write. If another first-joiner made
      // the team meanwhile, theirs stands and ours goes.
      const now = readRosters();
      const nf = now.floors[floorId];
      const theirs = nf?.crewId && nf.crewId !== crewId ? nf.crewId : "";
      if (nf && !theirs) {
        nf.crewId = crewId;
        writeRosters(now);
      }
      if (theirs) {
        await prisma.crew.delete({ where: { id: crewId } }).catch(() => {});
        crewId = theirs;
      }
    }
    await prisma.crewMember.upsert({
      where: { crewId_userId: { crewId, userId } },
      create: {
        crewId,
        userId,
        name: person.name || user.name || "",
        role: person.lead ? "LEADER" : "MEMBER",
      },
      update: person.lead ? { role: "LEADER" } : {},
    });
    if (person.lead) {
      // The lead leads: whoever opened the team before them steps back.
      await prisma.crew.update({ where: { id: crewId }, data: { ownerId: userId } });
      await prisma.crewMember.updateMany({
        where: { crewId, userId: { not: userId }, role: "LEADER" },
        data: { role: "MEMBER" },
      });
    }

    // 4. Colleagues: everyone on this roster who's already set up.
    const others = Object.entries(fresh.applied)
      .filter(([uid, v]) => uid !== userId && v.split(" ")[0] === floorId)
      .map(([uid]) => uid);
    for (const other of others) {
      const have = await prisma.friendRequest.findFirst({
        where: {
          OR: [
            { fromId: userId, toId: other },
            { fromId: other, toId: userId },
          ],
        },
      });
      if (have) {
        if (have.status !== "ACCEPTED" && have.status !== "BLOCKED")
          await prisma.friendRequest.update({
            where: { id: have.id },
            data: { status: "ACCEPTED" },
          });
      } else
        await prisma.friendRequest.create({
          data: { fromId: userId, toId: other, status: "ACCEPTED" },
        });
    }
    return floorId;
  } catch (e) {
    log.error("[floorRoster] apply", e);
    return null;
  }
}
