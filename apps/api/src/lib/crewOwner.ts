import { prisma } from "./prisma";
import { createNotification } from "./notifications";
import { swallow } from "./logger";
import { teamNews } from "./teamSite";

/**
 * A crew whose owner is going: it passes to its highest member, longest there
 * first, who still has an account. One with nobody left goes too. Before
 * 2026-12-22 the owner's id simply stayed on it, so nobody could edit the
 * crew, change a role or close it.
 */
export async function handOffCrew(crewId: string, ownerId: string): Promise<"passed" | "closed"> {
  const members = await prisma.crewMember.findMany({
    where: { crewId, userId: { not: ownerId } },
    // LEADER, OFFICER, MEMBER: the enum's own order.
    orderBy: [{ role: "asc" }, { joinedAt: "asc" }],
    select: { id: true, userId: true },
  });
  const here = new Set(
    (
      await prisma.user.findMany({
        where: { id: { in: members.map((m) => m.userId) }, deletedAt: null, banned: false },
        select: { id: true },
      })
    ).map((u) => u.id),
  );
  const heir = members.find((m) => here.has(m.userId));
  if (!heir) {
    await prisma.crew.deleteMany({ where: { id: crewId, ownerId } });
    return "closed";
  }
  // As it was led: whose it is says which site it's on.
  const { site } = await teamNews(crewId);
  const [crew] = await prisma.$transaction([
    prisma.crew.update({
      where: { id: crewId },
      data: { ownerId: heir.userId },
      select: { name: true },
    }),
    prisma.crewMember.update({ where: { id: heir.id }, data: { role: "LEADER" } }),
    prisma.crewMember.deleteMany({ where: { crewId, userId: ownerId } }),
  ]);
  await createNotification({
    userId: heir.userId,
    type: "CREW_INVITE",
    title: `You now lead ${crew.name}`,
    body: "Its leader left, and you were next in line.",
    actionUrl: `/crew/${crewId}`,
    meta: { crewId },
    site,
  }).catch(swallow);
  return "passed";
}

/** Every crew this person owns (their account is going). */
export async function handOffCrews(userId: string): Promise<void> {
  const owned = await prisma.crew.findMany({ where: { ownerId: userId }, select: { id: true } });
  for (const c of owned) await handOffCrew(c.id, userId).catch(swallow);
}
