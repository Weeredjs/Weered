import { prisma } from "./prisma";
import { swallow } from "./logger";
import { hostPassStands } from "./hostPass";
import { peopleInCalls, removeFromAllVoice, removeFromVoice } from "./livekitAdmin";
import { strayVisitors } from "./officeVisit";
import { issuedBeforeCutoff } from "./sessionCutoff";
import { rooms } from "./roomState";
import { staffHere } from "./isStaffUser";

/**
 * Once a minute: who is still connected and shouldn't be. HTTP checks every
 * request (lib/sessionFence.ts); a chat socket and a call are opened once and
 * would otherwise outlive the session that opened them.
 */
const EVERY_MS = 60_000;

type Socket = {
  user?: any;
  tokenIat?: number;
  close: (code: number, reason: string) => void;
};
type Opts = {
  sockets: () => Iterable<any>;
  isOfficeStaff: (userId?: string) => Promise<boolean>;
};

/** The ones whose guest pass has run out, been deleted or been banned. */
async function endedGuests(guests: Socket[]): Promise<Socket[]> {
  if (!guests.length) return [];
  const live = await prisma.user.findMany({
    where: {
      id: { in: [...new Set(guests.map((c) => String(c.user.id)))] },
      isGuest: true,
      banned: false,
      guestExpiresAt: { gt: new Date() },
    },
    select: { id: true },
  });
  const ok = new Set(live.map((u) => u.id));
  return guests.filter((c) => !ok.has(c.user.id));
}

/** Members too (fan-out audit, 2026-11-13): a socket opened before a password
 *  reset, a ban or a deletion kept working until the next restart. */
async function endedMembers(members: Socket[]): Promise<Socket[]> {
  if (!members.length) return [];
  const rows = await prisma.user.findMany({
    where: { id: { in: [...new Set(members.map((c) => String(c.user.id)))] } },
    select: { id: true, banned: true, deletedAt: true, tokensValidAfter: true },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  return members.filter((c) => {
    const row = byId.get(c.user.id);
    return (
      !row || row.banned || !!row.deletedAt || issuedBeforeCutoff(c.tokenIat, row.tokensValidAfter)
    );
  });
}

/** And an office host's pass, withdrawn or run out (hardening 2026-12-22). */
async function endedHosts(hosts: Socket[], isOfficeStaff: Opts["isOfficeStaff"]) {
  const out: Socket[] = [];
  for (const c of hosts) {
    const over = Number(c.user.passExp) > 0 && Number(c.user.passExp) * 1000 < Date.now();
    if (over || !(await hostPassStands({ by: c.user.by, iat: c.tokenIat }, isOfficeStaff)))
      out.push(c);
  }
  return out;
}

export async function sweepSessions({ sockets, isOfficeStaff }: Opts): Promise<void> {
  const all = [...sockets()].filter((c: any) => c.user?.id) as Socket[];
  const guests = all.filter((c) => c.user.guest);
  const hosts = all.filter((c) => c.user.host);
  const members = all.filter((c) => !c.user.guest && !c.user.host);
  const none = (e: unknown) => {
    swallow(e); // a failed lookup signs nobody out
    return [] as Socket[];
  };
  const ended: [Socket[], string][] = [
    [await endedGuests(guests).catch(none), "guest_revoked"],
    [await endedHosts(hosts, isOfficeStaff).catch(none), "session_revoked"],
    [await endedMembers(members).catch(none), "session_revoked"],
  ];
  const shut = new Set<Socket>();
  for (const [list, why] of ended)
    for (const c of list) {
      shut.add(c);
      try {
        c.close(4001, why);
      } catch (e) {
        swallow(e);
      }
    }
  // Their call ends with their last good connection, not with the call token.
  const still = new Set(all.filter((c) => !shut.has(c)).map((c) => c.user.id));
  for (const id of new Set([...shut].map((c) => String(c.user.id))))
    if (!still.has(id)) await removeFromAllVoice(id).catch(swallow);
}

/** An office's strays as the last sweep saw them, `<room>|<person>`. They go on
 *  the second one: a page whose connection is on its way back (this server just
 *  started again, a phone between two networks) keeps its call meanwhile. */
let straysSeen = new Set<string>();

/**
 * Who is in a call and shouldn't be: banned since it began, from the site, the
 * lobby or the room, kicked from the room a moment ago, or out of an office
 * they were a visitor in. Each of those puts them out as it happens
 * (lib/putOut.ts, lib/roomState.ts leaveRoom); this catches a call server that
 * didn't answer just then, or a page that dialled straight back in on a token
 * it already had.
 */
export async function sweepCalls(): Promise<void> {
  const before = straysSeen;
  straysSeen = new Set();
  for (const { roomId, userIds } of await peopleInCalls()) {
    if (!userIds.length) continue;
    const room = rooms.get(roomId);
    const lobbyId = room?.lobbyId || "";
    const kicked = userIds.filter((id) => (room?.kickedUntil?.get(id) ?? 0) > Date.now());
    const [gone, roomBans, lobbyBans, strays] = await Promise.all([
      prisma.user.findMany({
        where: { id: { in: userIds }, OR: [{ banned: true }, { deletedAt: { not: null } }] },
        select: { id: true },
      }),
      prisma.roomBan.findMany({
        where: { roomId, userId: { in: userIds } },
        select: { userId: true },
      }),
      lobbyId
        ? prisma.lobbyBan.findMany({
            where: { lobbyId, userId: { in: userIds } },
            select: { userId: true },
          })
        : [],
      strayVisitors(roomId, userIds),
    ]);
    const out = new Set([
      ...gone.map((u) => u.id),
      ...roomBans.map((b) => b.userId),
      ...lobbyBans.map((b) => b.userId),
      ...kicked,
    ]);
    for (const id of strays) {
      const key = `${roomId}|${id}`;
      straysSeen.add(key);
      if (before.has(key)) out.add(id);
    }
    const site = new Set(gone.map((u) => u.id));
    for (const id of out) {
      // Site staff may be where a lobby has shut its door, on its floors too.
      if (!site.has(id) && (await staffHere(id, lobbyId, roomId).catch(() => true))) continue;
      await removeFromVoice(roomId, id).catch(swallow);
    }
  }
}

export function startSessionSweep(opts: Opts) {
  let busy = false;
  setInterval(() => {
    if (busy) return;
    busy = true;
    void (async () => {
      await sweepSessions(opts).catch(swallow);
      await sweepCalls().catch(swallow);
    })().finally(() => {
      busy = false;
    });
  }, EVERY_MS).unref?.();
}
