import type { ChallengeInstance, ChallengeDefinition } from "@prisma/client";
import { prisma } from "./prisma";
import { CHESS_OBJECTIVE_TYPES } from "./chessObjectives";

type Instance = ChallengeInstance & { definition: ChallengeDefinition };
export type EnrollResult =
  | { ok: true; enrollment: unknown; already?: boolean }
  | { ok: false; error: string; message: string };

/** The game account a challenge is read from. Every one of them asked for a
 *  Bungie account, a chess one too (hardening 2026-12-22). */
async function accountMissing(objectives: any[], userId: string) {
  if (objectives.length > 0 && objectives.every((o) => CHESS_OBJECTIVE_TYPES.has(o?.type))) {
    const me = await prisma.user.findUnique({
      where: { id: userId },
      select: { lichessUsername: true, chessComUsername: true },
    });
    if (me?.lichessUsername || me?.chessComUsername) return null;
    return {
      ok: false as const,
      error: "chess_not_linked",
      message: "Add your Lichess or Chess.com name first, so your games can be counted.",
    };
  }
  const acct = await prisma.userGameAccount.findFirst({
    where: { userId, gameType: "BUNGIE" },
    select: { id: true },
  });
  if (acct) return null;
  return {
    ok: false as const,
    error: "bungie_not_linked",
    message: "Link your Bungie account in Settings first, so your runs can be counted.",
  };
}

/** Takes up a challenge, or takes it up again after leaving it: that answered
 *  "already enrolled" and left the row where no worker looks. */
export async function enrollIn(instance: Instance, userId: string): Promise<EnrollResult> {
  const objectives = (instance.definition.objectives as any[]) || [];
  const missing = await accountMissing(objectives, userId);
  if (missing) return missing;
  const progress: Record<string, any> = {};
  for (const obj of objectives)
    progress[obj.id] = { current: 0, target: obj.target, completed: false };
  const where = { instanceId: instance.id, userId };
  try {
    const enrollment = await prisma.challengeEnrollment.create({ data: { ...where, progress } });
    return { ok: true, enrollment };
  } catch (e: any) {
    if (e?.code !== "P2002") throw e;
  }
  const back = await prisma.challengeEnrollment.updateMany({
    where: { ...where, status: "ABANDONED" },
    data: { status: "ACTIVE" },
  });
  const enrollment = await prisma.challengeEnrollment.findUnique({
    where: { instanceId_userId: where },
  });
  return { ok: true, enrollment, already: back.count === 0 };
}
