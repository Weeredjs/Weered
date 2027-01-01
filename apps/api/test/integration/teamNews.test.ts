import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import crewsRoutes from "../../src/routes/crews";
import invitesRoutes from "../../src/routes/invites";
import { handOffCrew } from "../../src/lib/crewOwner";
import { OFFICE_SOURCE } from "../../src/lib/officeMember";
import { prisma } from "../../src/lib/prisma";
import { teamNews } from "../../src/lib/teamSite";
import { buildTestApp, testAuthFromHeader, testToken } from "../helpers/buildTestApp";

// What happens in a firm's Team is told on Reply All, in its words. All of it
// used to be sent as Weered's, where nobody at the firm looks (2027-01-01).
const stamp = Date.now().toString(36);
const WEERED = "api.weered.ca";
const REPLYALL = "replyall.group";
const PEOPLE = ["lead", "broker", "player", "joiner", "twin", "other"] as const;
const who = {} as Record<(typeof PEOPLE)[number], string>;
const crew = { team: "", weered: "" };
let notices: any[] = [];
let app: any;

beforeAll(async () => {
  for (const k of PEOPLE)
    who[k] = (
      await prisma.user.create({
        data: {
          usernameKey: `itest_tn_${k}_${stamp}`,
          // Two of them go by the same name.
          name: k === "joiner" || k === "twin" ? `Robin Vale ${stamp}` : k,
          signupSource: k === "player" || k === "other" ? null : OFFICE_SOURCE,
        },
        select: { id: true },
      })
    ).id;
  for (const [k, ownerId] of [
    ["team", who.lead],
    ["weered", who.player],
  ] as const)
    crew[k] = (
      await prisma.crew.create({
        data: {
          name: `Quillfeather ${stamp} ${k}`,
          ownerId,
          members: { create: { userId: ownerId, name: "x", role: "LEADER" } },
        },
      })
    ).id;
  const asked = {
    authFromHeader: testAuthFromHeader,
    verifyToken: (t: string) => testAuthFromHeader(`Bearer ${t}`),
    awardNotoriety: async () => null,
    createNotification: async (n: any) => void notices.push(n),
    rooms: new Map(),
    getGlobalRole: async () => "USER",
    canAssignRoles: () => false,
    WEB_URL: "https://weered.ca",
  } as any;
  app = await buildTestApp(async (a: any) => {
    await crewsRoutes(a, asked);
    await invitesRoutes(a, asked);
  });
});

beforeEach(() => {
  notices = [];
});

afterAll(async () => {
  await app?.close();
  const ids = Object.values(who);
  await prisma.invite.deleteMany({ where: { createdBy: { in: ids } } });
  await prisma.directMessage.deleteMany({ where: { fromId: { in: ids } } });
  await prisma.notification.deleteMany({ where: { userId: { in: ids } } });
  await prisma.crew.deleteMany({ where: { id: { in: Object.values(crew) } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
});

const ask = async (method: "GET" | "POST", host: string, url: string, as: string, body?: any) => {
  const r = await app.inject({
    method,
    url,
    headers: { host, authorization: `Bearer ${testToken(as)}` },
    ...(body ? { payload: body } : {}),
  });
  return { status: r.statusCode, ...r.json() };
};
const tokenOf = (n: any) => String(n.actionUrl).replace("/invite/", "");

describe("a firm's team and its news", () => {
  it("knows whose a crew is", async () => {
    expect(await teamNews(crew.team)).toEqual({ site: "ra", word: "team" });
    expect(await teamNews(crew.weered)).toEqual({ site: "weered", word: "crew" });
    expect(await teamNews("nothing-here")).toEqual({ site: "weered", word: "crew" });
  });

  it("an invitation rings on the site the team is on", async () => {
    await ask("POST", REPLYALL, `/crews/${crew.team}/invite/${who.broker}`, who.lead);
    await ask("POST", WEERED, `/crews/${crew.weered}/invite/${who.other}`, who.player);
    expect(notices.map((n) => [n.userId, n.site])).toEqual([
      [who.broker, "ra"],
      [who.other, "weered"],
    ]);
  });

  it("two people who share a name are each invited", async () => {
    for (const k of ["joiner", "twin", "joiner"] as const)
      expect(
        (await ask("POST", REPLYALL, `/crews/${crew.team}/invite/${who[k]}`, who.lead)).invited,
      ).toBe(true);
    // The second try for the first of them is the one still waiting.
    expect(notices.map((n) => n.userId)).toEqual([who.joiner, who.twin]);
  });

  it("taken up on Reply All, it lands on the team there and says so there", async () => {
    await ask("POST", REPLYALL, `/crews/${crew.team}/invite/${who.broker}`, who.lead);
    const token =
      notices.length > 0
        ? tokenOf(notices[0])
        : (
            await prisma.invite.findFirst({
              where: { targetId: crew.team, note: { contains: `itest_tn_broker_${stamp}` } },
            })
          )?.token;
    const seen = await ask("GET", REPLYALL, `/invites/${token}`, who.broker);
    // No empty "[]" after a team that has no tag.
    expect(seen.invite.targetName).toBe(`Quillfeather ${stamp} team`);
    const r = await ask("POST", REPLYALL, `/invites/${token}/accept`, who.broker, {});
    expect(r.redirect).toBe("/lobby/commons?dock=crew");
    const said = await prisma.directMessage.findFirst({
      where: { fromId: who.broker, toId: who.lead },
    });
    expect(said?.site).toBe("ra");
    expect(said?.body).toContain(`joined Quillfeather ${stamp} team with your invite`);
    expect(said?.body).not.toContain(crew.team);
  });

  it("asking to join, and the answer, ring there too", async () => {
    await ask("POST", REPLYALL, `/crews/${crew.team}/requests`, who.twin, {});
    expect(notices.at(-1)).toMatchObject({ userId: who.lead, site: "ra" });
    await ask("POST", REPLYALL, `/crews/${crew.team}/requests/${who.twin}/decline`, who.lead, {});
    expect(notices.at(-1)).toMatchObject({
      userId: who.twin,
      site: "ra",
      actionUrl: "/lobby/commons?dock=crew",
    });
    await ask("POST", WEERED, `/crews/${crew.weered}/requests`, who.other, {});
    expect(notices.at(-1)).toMatchObject({ userId: who.player, site: "weered" });
  });

  it("a team whose leader leaves tells the next one on Reply All", async () => {
    expect(await handOffCrew(crew.team, who.lead)).toBe("passed");
    await expect
      .poll(() =>
        prisma.notification.findFirst({
          where: { userId: who.broker, type: "CREW_INVITE" },
          select: { site: true },
        }),
      )
      .toMatchObject({ site: "ra" });
  });
});

describe("an invitation sent by name", () => {
  const send = (username: string) =>
    ask("POST", REPLYALL, "/invites/send", who.other, { type: "PLATFORM", username });

  it("asks which, when two people are called that", async () => {
    const r = await send(`Robin Vale ${stamp}`);
    expect(r.status).toBe(409);
    expect(r.message).toMatch(/@username/);
    expect(await prisma.directMessage.count({ where: { fromId: who.other } })).toBe(0);
  });

  it("goes to the one whose username was typed", async () => {
    expect((await send(`@itest_tn_twin_${stamp}`)).ok).toBe(true);
    const sent = await prisma.directMessage.findMany({ where: { fromId: who.other } });
    expect(sent.map((m) => m.toId)).toEqual([who.twin]);
  });
});
