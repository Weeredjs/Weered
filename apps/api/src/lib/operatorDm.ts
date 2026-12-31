import { log } from "./logger";
import { prisma } from "./prisma";
import { getAI } from "./ai";
import { aiSpent, outOfCredit } from "./aiSpend";
import { buildOperatorSystemPrompt } from "./operatorPrompt";
import { quick, saidBy } from "./shortAnswer";
import { takeAiBudget } from "./aiBudget";
import { dmDeliver, getOperatorUserId } from "./notifications";
import { onSite } from "./messageSite";
import { BoundedMap } from "./boundedMap";

/**
 * The Operator answers its DMs the way it answers @operator in a room. The
 * welcome DM invites people to reply, and until 2026-10-03 nothing did: a new
 * member's first DM to it went unanswered. Same model and the same daily
 * allowance as the room path (the "operator" bucket); guests never cost a call.
 */
const HISTORY = 8;
// One model call per member at a time: six quick DMs used to start six calls
// over the same history and send six near-identical replies.
const inFlight = new Set<string>();
// The "out of questions" note goes once a day, not once per DM.
const toldOut = new BoundedMap<string, string>(50_000);

type Turn = { role: "user" | "assistant"; content: string };

/** A DM thread (oldest first) as model turns: same-side runs merged, starting
 *  and ending on the member. Empty when there is nothing to answer. */
export function toTurns(
  rows: Array<{ fromId: string; body: string | null }>,
  operatorId: string,
): Turn[] {
  const turns: Turn[] = [];
  for (const r of rows) {
    const text = String(r.body || "").trim();
    if (!text) continue;
    const role = r.fromId === operatorId ? "assistant" : "user";
    const last = turns[turns.length - 1];
    if (last && last.role === role) last.content += "\n\n" + text;
    else turns.push({ role, content: text });
  }
  while (turns.length && turns[0].role !== "user") turns.shift();
  if (!turns.length || turns[turns.length - 1].role !== "user") return [];
  return turns;
}

async function deliver(operatorId: string, toUserId: string, body: string): Promise<void> {
  const dm = await prisma.directMessage.create({
    data: { fromId: operatorId, toId: toUserId, body, site: "weered" },
    select: { id: true, fromId: true, toId: true, body: true, createdAt: true },
  });
  dmDeliver(
    toUserId,
    { type: "dm:message", message: { ...dm, createdAt: dm.createdAt.toISOString() } },
    "weered",
  );
}

export async function answerOperatorDm(
  fromId: string,
  toId: string,
  isGuest: boolean,
  site: string = "weered",
): Promise<void> {
  let mine = false;
  try {
    const operatorId = await getOperatorUserId();
    // The Operator is Weered's: it answers only there (lib/messageSite.ts).
    if (toId !== operatorId || fromId === operatorId || isGuest || site !== "weered") return;
    if (inFlight.has(fromId)) return;
    // AI first: with AI off, a DM must not spend one of the member's 30.
    const ai = await getAI("weered");
    const sayOnce = async (line: string) => {
      const today = new Date().toISOString().slice(0, 10);
      if (toldOut.get(fromId) === today) return;
      toldOut.set(fromId, today);
      await deliver(operatorId, fromId, line);
    };
    // Switched off, it says nothing; out for the day or out of credit, it says so.
    const later = "I can't answer right now. Try me again later.";
    if (!ai) {
      if (aiSpent("weered")) await sayOnce("I'm done for today. Try me again tomorrow.");
      else if (outOfCredit()) await sayOnce(later);
      return;
    }
    if (!takeAiBudget(fromId, "operator")) {
      await sayOnce("I've answered all your questions for today. Try me again tomorrow.");
      return;
    }
    inFlight.add(fromId);
    mine = true;
    const rows = await prisma.directMessage.findMany({
      where: {
        deletedAt: null,
        AND: [
          {
            OR: [
              { fromId, toId: operatorId },
              { fromId: operatorId, toId: fromId },
            ],
          },
          onSite("weered"),
        ],
      },
      orderBy: { createdAt: "desc" },
      take: HISTORY,
      select: { fromId: true, body: true },
    });
    const messages = toTurns(rows.reverse(), operatorId);
    if (!messages.length) return;
    const response = await ai.messages
      .create({
        ...quick,
        max_tokens: 300,
        system: buildOperatorSystemPrompt("", "dm"),
        messages,
      })
      .catch(async (e: unknown) => {
        await sayOnce(later);
        throw e;
      });
    await deliver(operatorId, fromId, saidBy(response) || "I can't help with that one.");
  } catch (e) {
    log.error("[operatorDm]", e);
  } finally {
    if (mine) inFlight.delete(fromId);
  }
}
