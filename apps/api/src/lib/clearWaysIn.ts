import { dropLink } from "./fathomLink";
import { swallow } from "./logger";
import { officeOfUser } from "./myOffice";
import { createNotification } from "./notifications";
import { prisma } from "./prisma";
import { rooms } from "./roomState";

/**
 * For an account whose address nobody had confirmed, once its owner has: what
 * was given out of it before then stops. That is whoever helps run its office,
 * its Fathom link and its stream overlay's address. What was made in it stays,
 * because most of the time it's the same person; they're told, in case it isn't.
 */
export async function clearWaysIn(userId: string, db: any = prisma): Promise<void> {
  const office = officeOfUser(userId)?.roomId;
  if (office) {
    await db.roomMember
      .deleteMany({ where: { roomId: office, userId: { not: userId } } })
      .catch(swallow);
    rooms.get(office)?.mods.clear();
  }
  dropLink(userId);
  await db.user.update({ where: { id: userId }, data: { overlayToken: null } }).catch(swallow);
  await createNotification({
    userId,
    type: "SYSTEM",
    title: "This address already had an account here",
    body: "It was set up before the address was confirmed. If that was you, carry on. If it wasn't, have a look at its name, picture and posts, and change what isn't yours.",
  });
}
