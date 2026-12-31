// The founder's own office on Reply All, for its place in the building's
// directory. The card there pointed at the Review Room's door, which is the
// ECEB office's and not Reply All's: from inside, it opened the Commons (a
// member's note, 2026-12-16). It is a member's office like any other
// (lib/myOffice.ts) and its own door decides who walks in and who knocks.
import { prisma } from "./prisma";
import { officeOfUser } from "./myOffice";

const username = () => (process.env.OFFICE_FOUNDER_USERNAME || "").toLowerCase();
let who: { name: string; id: string } | null = null;

/** The room to send people to, or null when no office is open. */
export async function founderOffice(): Promise<{ roomId: string } | null> {
  const name = username();
  if (!name) return null;
  if (who?.name !== name) {
    const u = await prisma.user
      .findUnique({ where: { usernameKey: name }, select: { id: true } })
      .catch(() => null);
    if (!u) return null;
    who = { name, id: u.id };
  }
  const o = officeOfUser(who.id);
  return o ? { roomId: o.roomId } : null;
}
