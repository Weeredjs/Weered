import { prisma } from "./prisma";
import { swallow } from "./logger";
import { cutoffNow, forgetAccount } from "./sessionCutoff";

/** No more alerts for this account, in any browser or on any phone. Each
 *  device signs up again when it is signed back in. */
export async function dropAlerts(userId: string, db: any = prisma): Promise<void> {
  try {
    await db.pushSubscription.deleteMany({ where: { userId } });
    await db.expoPushToken.deleteMany({ where: { userId } });
  } catch (e) {
    swallow(e);
  }
}

/**
 * Signs an account out everywhere: every session made before now is refused
 * (HTTP at once, sockets within the minute) and every device's alerts stop.
 *
 * One way to do it, for every place that does: a password reset and a ban
 * ended the sessions and left the alerts, so a browser signed in with a stolen
 * password went on showing the account's messages (hardening 2026-12-22).
 */
export async function endSessions(userId: string): Promise<void> {
  await prisma.user.update({ where: { id: userId }, data: { tokensValidAfter: cutoffNow() } });
  forgetAccount(userId);
  await dropAlerts(userId);
}
