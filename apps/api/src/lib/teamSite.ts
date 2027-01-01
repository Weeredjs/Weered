import { prisma } from "./prisma";
import { readRosters } from "./floorRoster";
import { everOfficeFloor } from "./officeFloors";
import { isOfficeHost, OFFICE_SOURCE } from "./officeMember";
import { hostOfRequest } from "./siteHost";
import type { Site } from "./messageSite";

// On Reply All a crew is a firm's Team, kept in the same table as Weered's
// crews. Its name and its people are for that site, as its members are
// (peopleOfThisSite in ./officeMember.ts): the lists that name people were
// split by site on 2026-12-22, and the ones that name crews were not
// (2026-12-29).
type Crew = { id: string; ownerId: string; publicInLobbies: string[] };

/** Which of these are a firm's team: a floor's own, one listed on a floor, or
 *  one led by somebody who joined at the office. */
export async function firmTeams(crews: Crew[]): Promise<Set<string>> {
  const own = new Set(Object.values(readRosters().floors).map((f) => f.crewId));
  const firms = new Set<string>();
  const ask: Crew[] = [];
  for (const c of crews)
    if (own.has(c.id) || c.publicInLobbies.some(everOfficeFloor)) firms.add(c.id);
    else ask.push(c);
  if (!ask.length) return firms;
  const leads = await prisma.user.findMany({
    where: { id: { in: [...new Set(ask.map((c) => c.ownerId))] }, signupSource: OFFICE_SOURCE },
    select: { id: true },
  });
  const office = new Set(leads.map((u) => u.id));
  for (const c of ask) if (office.has(c.ownerId)) firms.add(c.id);
  return firms;
}

/** Where one crew's news goes, and what it's called there. Everything about a
 *  firm's Team was sent as Weered's, so nobody at the firm heard of any of it
 *  (2027-01-01). */
export async function teamNews(crewId: string): Promise<{ site: Site; word: "crew" | "team" }> {
  const crew = await prisma.crew.findUnique({
    where: { id: crewId },
    select: { id: true, ownerId: true, publicInLobbies: true },
  });
  const firm = !!crew && (await firmTeams([crew])).size > 0;
  return firm ? { site: "ra", word: "team" } : { site: "weered", word: "crew" };
}

/** Of these crews, in their order, the ones that belong to the site the
 *  request came to. */
export async function crewsOfThisSite<T extends Crew>(req: any, crews: T[]): Promise<T[]> {
  if (!crews.length) return crews;
  const firms = await firmTeams(crews);
  const here = isOfficeHost(hostOfRequest(req));
  return crews.filter((c) => firms.has(c.id) === here);
}
