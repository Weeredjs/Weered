import { swallow } from "../lib/logger";
import { prisma } from "../lib/prisma";
import { publishState } from "../lib/roomState";
import { DOOR_MESSAGE, floodOn, siteDoor } from "../lib/flood";

/** Who stays in when the door is shut: the people who run Weered. */
export const DOOR_KEEPERS = ["SUPPORT", "STAFF", "ADMIN", "GOD"];

/** "Weered is full" (or down for maintenance), then a clean close the web
 *  won't retry (4010); it checks /site/status instead. */
export function shutOut(ws: any, send: (ws: any, msg: any) => void) {
  const door = siteDoor();
  if (door === "open") return;
  send(ws, { type: "site:closed", door, message: DOOR_MESSAGE[door] });
  try {
    ws.close(4010, door);
  } catch (e) {
    swallow(e);
  }
}

// Connection-lifecycle WS handlers extracted from index.ts wss.on("connection"):
// handleAuthHello -- the auth:hello entry gate, still dispatched FIRST (before the
// !ws.user guard) because it is what sets ws.user; and handleClose -- the
// ws.on("close") cleanup (pending-knock removal, debounced crew offline presence
// via setTimeout, leaveRoom). Both fan crew:presence out over wss.clients. ws is
// `any`; wss + rooms injected by reference. handleClose is sync (it schedules its
// own async work). Every bare return; (incl. the invalid-token / banned exits and
// the nested crew-IIFE early return) is preserved verbatim.

export async function handleAuthHello(
  ws: any,
  msg: any,
  opts: {
    verifyToken: (token?: string) => any;
    hydrateGlobalRole: (user: any) => Promise<any>;
    isGloballyBanned: (userId: string) => Promise<boolean>;
    /** True when the account is deleted or the token predates its sign-out cut-off. */
    sessionEnded?: (userId: string, iat: number) => Promise<boolean>;
    /** An office host pass still stands (lib/hostPass.ts). */
    hostPassOk?: (decoded: any) => Promise<boolean>;
    send: (ws: any, msg: any) => void;
    awardNotoriety: (userId: string, action: string) => Promise<number | null>;
    wss: any;
  },
): Promise<void> {
  const {
    verifyToken,
    hydrateGlobalRole,
    isGloballyBanned,
    sessionEnded,
    hostPassOk,
    send,
    awardNotoriety,
    wss,
  } = opts;

  if (msg.type === "auth:hello") {
    const u = verifyToken(msg.token);
    if (!u) {
      send(ws, { type: "auth:fail", reason: "Invalid token" });
      return;
    }
    if ((u as any).guest) {
      const gu = await prisma.user
        .findUnique({
          where: { id: u.id },
          select: { isGuest: true, banned: true, guestExpiresAt: true },
        })
        .catch(() => null);
      if (
        !gu ||
        !gu.isGuest ||
        gu.banned ||
        (gu.guestExpiresAt && gu.guestExpiresAt.getTime() < Date.now())
      ) {
        send(ws, { type: "auth:fail", reason: "Guest session ended." });
        try {
          ws.close(4001, "guest_revoked");
        } catch (e) {
          swallow(e);
        }
        return;
      }
      ws.user = { ...u, globalRole: "USER", tier: "INNOCENT" } as any;
      send(ws, {
        type: "auth:ok",
        user: {
          id: ws.user.id,
          name: ws.user.name,
          globalRole: "USER",
          tier: "INNOCENT",
          isGuest: true,
        },
      });
      return;
    }
    if ((u as any).host) {
      if (hostPassOk && !(await hostPassOk(u))) {
        send(ws, { type: "auth:fail", reason: "This pass is no longer valid." });
        return;
      }
      ws.user = { ...u, globalRole: "USER", tier: "INNOCENT" } as any;
      (ws as any).tokenIat = Number((u as any).iat) || 0;
      send(ws, {
        type: "auth:ok",
        user: {
          id: ws.user.id,
          name: ws.user.name,
          globalRole: "USER",
          tier: "INNOCENT",
          isHost: true,
        },
      });
      return;
    }
    // The user is attached only after every check passes. Attaching first let
    // a banned or signed-out session act for up to ~30 s: ws still delivers
    // messages while a socket closes, and the handlers only check ws.user.
    const hydrated = await hydrateGlobalRole(u);
    if (await isGloballyBanned(hydrated.id)) {
      ws.user = undefined;
      send(ws, { type: "auth:fail", reason: "Your account has been suspended." });
      try {
        ws.close(4003, "banned");
      } catch (e) {
        swallow(e);
      }
      return;
    }
    // A deleted account, or a token older than the account's sign-out-everywhere
    // cut-off (a password reset), may not open a socket (audit 2026-09-27).
    if (sessionEnded && (await sessionEnded(hydrated.id, Number((u as any).iat) || 0))) {
      ws.user = undefined;
      send(ws, { type: "auth:fail", reason: "Session ended. Please sign in again." });
      try {
        ws.close(4001, "session_revoked");
      } catch (e) {
        swallow(e);
      }
      return;
    }
    // The door is shut (lib/flood.ts): everyone but staff is told why and let
    // go cleanly; 4010 tells the web not to reconnect.
    if (siteDoor() !== "open" && !DOOR_KEEPERS.includes(String(hydrated.globalRole))) {
      ws.user = undefined;
      shutOut(ws, send);
      return;
    }
    ws.user = hydrated;
    // When its token was issued, for the minute sweep (lib/sessionSweep.ts): a password
    // reset after this moment ends the socket too.
    (ws as any).tokenIat = Number((u as any).iat) || 0;
    send(ws, {
      type: "auth:ok",
      ...(floodOn() ? { flood: true } : {}),
      user: {
        id: ws.user.id,
        name: ws.user.name,
        globalRole: ws.user.globalRole,
        tier: ws.user.tier || "INNOCENT",
        avatarColor: ws.user.avatarColor,
        avatar: ws.user.avatar,
        panelBgColor: ws.user.panelBgColor,
        panelAccentColor: ws.user.panelAccentColor,
        pillBgColor: ws.user.pillBgColor,
        pillAccentColor: ws.user.pillAccentColor,
        // Skipped the username step after a Google or Discord sign-up
        // (lib/standInName.ts): the web sends them back to it.
        ...((ws.user as any).needsUsername ? { needsUsername: true } : {}),
      },
    });
    awardNotoriety(ws.user.id, "DAILY_ACTIVE").catch(swallow);
    void (async () => {
      try {
        const memberships = await prisma.crewMember.findMany({
          where: { userId: ws.user!.id },
          select: { crewId: true },
        });
        if (!memberships.length) return;
        const crewIds = memberships.map((m: any) => m.crewId);
        const mates = await prisma.crewMember.findMany({
          where: { crewId: { in: crewIds }, userId: { not: ws.user!.id } },
          select: { userId: true, crewId: true },
        });
        const payload = {
          type: "crew:presence",
          userId: ws.user!.id,
          name: ws.user!.name,
          online: true,
        };
        for (const mate of mates) {
          for (const sock of wss.clients) {
            if (sock.user?.id === mate.userId) send(sock, payload);
          }
        }
      } catch (e) {
        swallow(e);
      }
    })();
    return;
  }
}

export function handleClose(
  ws: any,
  opts: {
    rooms: Map<string, any>;
    isUserOnline: (userId: string) => boolean;
    send: (ws: any, msg: any) => void;
    leaveRoom: (ws: any, how?: "left" | "dropped") => void;
    wss: any;
  },
): void {
  const { rooms, isUserOnline, send, leaveRoom, wss } = opts;

  if (ws.pendingRoomId && ws.user) {
    const r = rooms.get(ws.pendingRoomId);
    if (r) {
      const set = r.pending.get(ws.user.id);
      if (set) set.delete(ws);
      if (set && set.size === 0) {
        r.pending.delete(ws.user.id);
        // Their knock leaves with them: knocks from closed tabs used to pile
        // up in the moderators' list (2026-10-31).
        const before = r.knocks.length;
        r.knocks = r.knocks.filter((k: any) => k.userId !== ws.user.id);
        if (r.knocks.length !== before) publishState(r);
      }
    }
  }
  if (ws.user) {
    const closingUserId = ws.user.id;
    const closingUserName = ws.user.name;
    setTimeout(() => {
      if (!isUserOnline(closingUserId)) {
        void (async () => {
          try {
            const memberships = await prisma.crewMember.findMany({
              where: { userId: closingUserId },
              select: { crewId: true },
            });
            if (!memberships.length) return;
            const crewIds = memberships.map((m: any) => m.crewId);
            const mates = await prisma.crewMember.findMany({
              where: { crewId: { in: crewIds }, userId: { not: closingUserId } },
              select: { userId: true },
            });
            const payload = {
              type: "crew:presence",
              userId: closingUserId,
              name: closingUserName,
              online: false,
            };
            for (const mate of mates) {
              for (const sock of wss.clients) {
                if (sock.user?.id === mate.userId) send(sock, payload);
              }
            }
          } catch (e) {
            swallow(e);
          }
        })();
      }
    }, 2000);
  }
  leaveRoom(ws, "dropped");
}
