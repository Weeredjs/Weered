import { prisma } from "./prisma";

/** The username a typed name becomes: "Robin Vale" is robin_vale. Reply All
 *  asks people their name, so this is also how they're found by it. */
export function usernameFrom(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
}

/**
 * The password account someone means by what they typed: their email, their
 * username (with its @ or without), or their name as they gave it when they
 * joined. Only what was typed was looked for, so a member who joined Reply All
 * as "Robin Vale" was refused by the name the form itself had filled in
 * (2027-01-01).
 */
export async function findLogin(typed: string) {
  const t = typed.trim().slice(0, 254);
  const low = t.toLowerCase().replace(/^@/, "");
  if (!low) return null;
  if (low.includes("@"))
    return prisma.localAuth.findUnique({ where: { email: low } }).catch(() => null);
  const by = (username: string) =>
    prisma.localAuth.findUnique({ where: { username } }).catch(() => null);
  const exact = await by(low.slice(0, 32));
  const made = usernameFrom(t);
  return exact || (made && made !== low ? by(made) : null);
}

const WAYS = [
  ["linkedinId", "LinkedIn"],
  ["googleId", "Google"],
  ["discordId", "Discord"],
] as const;

/**
 * For someone who asked for a new password and has none: whose account it is,
 * and the services it signs in with. Null when there's no such account, or
 * nowhere to write to.
 */
export async function waysInFor(
  typed: string,
): Promise<{ userId: string; email: string; ways: string[] } | null> {
  const low = typed.trim().toLowerCase().replace(/^@/, "").slice(0, 254);
  if (!low) return null;
  const u = await prisma.user.findFirst({
    where: {
      deletedAt: null,
      isGuest: false,
      ...(low.includes("@")
        ? { email: { equals: low, mode: "insensitive" as const } }
        : { usernameKey: low }),
    },
    select: { id: true, email: true, linkedinId: true, googleId: true, discordId: true },
  });
  const ways = u ? WAYS.filter(([k]) => u[k]).map(([, name]) => name) : [];
  return u?.email && ways.length > 0 ? { userId: u.id, email: u.email, ways } : null;
}
