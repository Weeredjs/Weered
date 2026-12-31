import { prisma } from "./prisma";

// Is this person banned from this community? Asked on every socket frame aimed
// at one of its rooms, so it is remembered for a short while; a ban or an
// unban forgets it at once (routes/lobbies.ts). A ban takes every power in
// the community's rooms with it: a room someone owned or moderated before the
// ban is not theirs to run, rename, close or post in (hardening 2026-12-11).

const TTL_MS = 30_000;
const MAX = 5000;
const seen = new Map<string, { at: number; banned: boolean }>();

const key = (lobbyId: string, userId: string) => `${lobbyId}\u0000${userId}`;

export async function isLobbyBanned(
  lobbyId: string | null | undefined,
  userId: string | null | undefined,
): Promise<boolean> {
  if (!lobbyId || !userId) return false;
  const k = key(lobbyId, userId);
  const hit = seen.get(k);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.banned;
  let banned = false;
  try {
    banned = !!(await prisma.lobbyBan.findUnique({
      where: { lobbyId_userId: { lobbyId, userId } },
      select: { id: true },
    }));
  } catch {
    // Fails open only for the moment's cache; the join and the routes keep
    // their own checks.
    return hit?.banned ?? false;
  }
  if (seen.size >= MAX) seen.clear();
  seen.set(k, { at: Date.now(), banned });
  return banned;
}

export function forgetLobbyBan(lobbyId: string, userId: string): void {
  seen.delete(key(lobbyId, userId));
}
