import jwt from "jsonwebtoken";
import { prisma } from "./prisma";

/** How long after a denied appeal before another can be filed. */
export const APPEAL_COOLDOWN_MS = 30 * 86_400_000;

/** Someone who signs in with Discord, Google or LinkedIn has no password to put
 *  on the appeal form, so a ban left them no way to appeal. The refused sign-in
 *  hands them this instead: an hour to file one, and good for nothing else (it
 *  names no "sub", so no route takes it for a session). */
export function appealPass(userId: string): string {
  return jwt.sign({ appealFor: userId }, String(process.env.JWT_SECRET), { expiresIn: "1h" });
}
export function readAppealPass(pass: unknown): string | null {
  if (typeof pass !== "string" || !pass) return null;
  try {
    const d: any = jwt.verify(pass, String(process.env.JWT_SECRET), { algorithms: ["HS256"] });
    return typeof d?.appealFor === "string" ? d.appealFor : null;
  } catch {
    return null;
  }
}

/**
 * What a banned person is told when they try to sign in: the ban, and where
 * their latest appeal stands, with the staff note. The appeal page promised
 * "you'll see the result the next time you try to sign in", and sign-in said
 * only "banned" (ops audit 2026-11-01). `ra`: read on Reply All, which has no
 * appeal page of its own, only people to write to.
 */
export async function bannedMessage(userId: string, ra = false): Promise<string> {
  const base = "Your account has been suspended.";
  const at = ra ? "by writing to us at replyall.group/contact" : "at weered.ca/ban-court";
  const a = await prisma.banAppeal
    .findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: { status: true, reviewerNote: true, reviewedAt: true },
    })
    .catch(() => null);
  if (!a) return `${base} You can appeal ${at}.`;
  if (a.status === "PENDING") return `${base} Your appeal is waiting for a person to review it.`;
  if (a.status !== "DENIED") return base;
  const note = a.reviewerNote ? ` Staff said: "${a.reviewerNote}"` : "";
  const after = a.reviewedAt ? new Date(a.reviewedAt.getTime() + APPEAL_COOLDOWN_MS) : null;
  const again =
    after && after.getTime() > Date.now()
      ? ` You can appeal again after ${after.toDateString()}.`
      : ` You can appeal again ${at}.`;
  return `${base} Your appeal was denied.${note}${again}`;
}
