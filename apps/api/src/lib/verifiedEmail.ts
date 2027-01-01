import { prisma } from "./prisma";

/** The address a person's sign-in has proven: a confirmed password account's,
 *  or the one LinkedIn or Google vouched for (lib/googleLink.ts keeps User.email
 *  only when the provider said it was verified). */
export async function verifiedEmailOf(userId: string): Promise<string | null> {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
      googleId: true,
      linkedinId: true,
      LocalAuth: { select: { email: true, emailVerified: true } },
    },
  });
  if (!u) return null;
  if (u.LocalAuth?.email) return u.LocalAuth.emailVerified ? u.LocalAuth.email.toLowerCase() : null;
  return (u.googleId || u.linkedinId) && u.email ? u.email.toLowerCase() : null;
}

/** Whoever signs in with this address and has proven it. */
export async function whoHasEmail(email: string): Promise<string[]> {
  const at = { equals: email.trim(), mode: "insensitive" as const };
  if (!at.equals) return [];
  const rows = await prisma.user.findMany({
    where: { isGuest: false, OR: [{ email: at }, { LocalAuth: { email: at } }] },
    select: { id: true },
    take: 5,
  });
  const out: string[] = [];
  for (const { id } of rows)
    if ((await verifiedEmailOf(id)) === at.equals.toLowerCase()) out.push(id);
  return out;
}
