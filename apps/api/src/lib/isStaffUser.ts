import { prisma } from "./prisma";
import { roleHere } from "./floorStaff";

// Shared staff check. Prefers the injected getGlobalRole/canAccessStaff
// (the canonical role resolution); falls back to a direct DB lookup when a
// caller doesn't have them wired. Deduplicates 3 byte-identical copies that
// lived in flair.ts / tournaments.ts / flair-contests.ts.
export async function isStaffUser(
  userId: string,
  getGlobalRole?: (userId: string) => Promise<any>,
  canAccessStaff?: (role: any) => boolean,
): Promise<boolean> {
  if (getGlobalRole && canAccessStaff) {
    const role = await getGlobalRole(userId);
    return canAccessStaff(role);
  }
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { globalRole: true } });
  return ["GOD", "ADMIN", "STAFF"].includes(String(u?.globalRole || ""));
}

/**
 * The same question asked about one place: on a Reply All floor (or in one of
 * its rooms) a Weered staff role counts only for lib/floorStaff.ts's accounts.
 * Anything that acts on, or shows, one lobby or room asks this one; isStaffUser
 * is for what belongs to the whole site.
 */
export async function staffHere(
  userId: string,
  lobbyId?: string | null,
  roomId?: string | null,
): Promise<boolean> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { globalRole: true } });
  return ["GOD", "ADMIN", "STAFF"].includes(roleHere(u?.globalRole, userId, lobbyId, roomId));
}
