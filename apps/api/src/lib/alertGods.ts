import { sendMail } from "./email";
import { log, swallow } from "./logger";
import { prisma } from "./prisma";

/** How long after an email that didn't go until it's tried again, and for how long. */
export const RETRY_MS = 10 * 60_000;
const TRIES = (24 * 60 * 60_000) / RETRY_MS;

/**
 * Emails the site's owners: a late backup, a full disk, the AI's money gone.
 *
 * Each watch says a thing once and counts it said, so one hiccup at the mail
 * service, or at the database that knows who to write to, used to mean silence
 * about it (2027-01-01). What didn't go is tried again for a day.
 */
export async function alertGods(subject: string, body: string): Promise<void> {
  log.warn(`[alert] ${subject}`);
  await attempt(subject, body, new Set(), 1);
}

async function attempt(subject: string, body: string, told: Set<string>, n: number) {
  let missed = false;
  try {
    const gods = await prisma.user.findMany({
      where: { globalRole: "GOD", email: { not: null }, deletedAt: null },
      select: { email: true },
    });
    for (const { email } of gods) {
      if (!email || told.has(email)) continue;
      const r = await sendMail({ to: email, subject, html: `<p>${body}</p>`, text: body });
      // A copy of the site with no mail set up only writes it in its log.
      if (r.ok || r.logOnly) told.add(email);
      else missed = true;
    }
  } catch (e) {
    missed = true;
    swallow(e);
  }
  if (!missed) return;
  if (n >= TRIES) return log.error(`[alert] gave up on the email "${subject}"`);
  setTimeout(() => void attempt(subject, body, told, n + 1), RETRY_MS).unref();
}
