import { prisma } from "./prisma";
import { swallow } from "./logger";

/** Does a message carry a link: a URL, a www. address, or a bare site name
 *  like discord.gg/x (the new-account link wait, Lobby.newAccountLinkHours). */
export function hasLink(body: string): boolean {
  return (
    /https?:\/\/|\bwww\.[a-z0-9-]/i.test(body) ||
    /\b[a-z0-9-]{2,63}\.(com|net|org|gg|io|ly|tv|me|co|xyz|ca|uk|us|app|dev|link|site|shop|store|club|info|biz|to|sh)(\/|\b)/i.test(
      body,
    )
  );
}

/**
 * What a lobby lets be said in its rooms: its blocked words and sites, and how
 * long a new account waits. One answer for a message and for an edit of one:
 * an edit went round all of it, so a plain message could be turned into the
 * link the lobby blocks (hardening 2026-12-22).
 */
type Policy = {
  blockedWords: string[];
  blockedDomains: string[];
  newAccountChatHours: number;
  newAccountLinkHours: number;
  expiresAt: number;
};
export type Refusal = { reason: string; message?: string };

const list = (v: unknown): string[] => (Array.isArray(v) ? v : []);

async function policyOf(room: any): Promise<Policy> {
  const kept = room.modPolicy as Policy | undefined;
  if (kept && kept.expiresAt > Date.now()) return kept;
  const l: any = await prisma.lobby
    .findUnique({
      where: { id: room.lobbyId },
      select: {
        blockedWords: true,
        blockedDomains: true,
        newAccountChatHours: true,
        newAccountLinkHours: true,
      } as any,
    })
    .catch(() => undefined);
  const policy: Policy = {
    blockedWords: list(l?.blockedWords),
    blockedDomains: list(l?.blockedDomains),
    newAccountChatHours: Number(l?.newAccountChatHours || 0),
    newAccountLinkHours: Number(l?.newAccountLinkHours || 0),
    expiresAt: Date.now() + 60_000,
  };
  if (l !== undefined) room.modPolicy = policy; // a failed read is not kept
  return policy;
}

/** Why this lobby won't have it said, or null. */
export async function lobbyRefuses(
  room: any,
  userId: string,
  body: string,
): Promise<Refusal | null> {
  if (!room.lobbyId) return null;
  const policy = await policyOf(room);
  const linkWait = policy.newAccountLinkHours > 0 && hasLink(body);
  if (policy.newAccountChatHours > 0 || linkWait) {
    try {
      const u = await prisma.user.findUnique({
        where: { id: userId },
        select: { createdAt: true },
      });
      const age = u ? Date.now() - u.createdAt.getTime() : Infinity;
      if (age < policy.newAccountChatHours * 3600 * 1000)
        return {
          reason: "account_too_new",
          message: `New accounts must wait ${policy.newAccountChatHours}h before chatting in this lobby.`,
        };
      if (linkWait && age < policy.newAccountLinkHours * 3600 * 1000)
        return {
          reason: "account_too_new_links",
          message: `New accounts can post links here after ${policy.newAccountLinkHours}h.`,
        };
    } catch (e) {
      swallow(e);
    }
  }
  const lower = body.toLowerCase();
  if (policy.blockedWords.some((w) => w && lower.includes(String(w).toLowerCase())))
    return { reason: "blocked_word" };
  if (policy.blockedDomains.length) {
    const urls = lower.match(/https?:\/\/[^\s)]+/g) || [];
    if (
      urls.some((u) => policy.blockedDomains.some((d) => d && u.includes(String(d).toLowerCase())))
    )
      return { reason: "blocked_domain" };
  }
  return null;
}
