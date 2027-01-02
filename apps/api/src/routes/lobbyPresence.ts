import type { FastifyInstance } from "fastify";
import { isAIAvailable, OPERATOR_PRESENCE, roleOf } from "../lib/roomState";
import { FATHOM_PRESENCE } from "../lib/fathomAgent";
import { lobbyLevelOf } from "../lib/lobbyAccess";
import { roleHere } from "../lib/floorStaff";
import { everOfficeFloor, isOfficeFloor } from "../lib/officeFloors";
import { floatingOfficeIds } from "../lib/myOffice";
import { inTheirMeeting, isClientHere, namesOccupants } from "../lib/roomOccupants";
import { keptOut } from "../lib/whoGetsIn";

// GET /lobbies/:lobbyId/presence: who is online in a lobby, for its member
// sidebar and the home page counts. Split out of routes/lobbies.ts (the file
// size tripwire), unchanged apart from the hidden-room rule it carries.
type Deps = {
  authFromHeader: (h?: string) => { id: string; name: string } | null;
  getGlobalRole: (userId: string) => Promise<any>;
  canAccessStaff: (role: any) => boolean;
  rooms: Map<string, any>;
};

export function registerLobbyPresence(app: FastifyInstance, deps: Deps) {
  const { authFromHeader, getGlobalRole, canAccessStaff, rooms } = deps;

  app.get("/lobbies/:lobbyId/presence", async (req, reply) => {
    const lobbyId = String((req as any).params?.lobbyId || "");
    if (!lobbyId) return reply.code(400).send({ ok: false, error: "missing lobbyId" });

    // Someone in a room the viewer could not enter still shows as online in the
    // lobby, but not WHERE (audit 2026-09-27: this unauthenticated list placed
    // people inside the vOCN staff room, which every other listing hides).
    const viewer = authFromHeader((req as any).headers?.authorization);
    const viewerLevel = !viewer
      ? 0
      : canAccessStaff(roleHere(await getGlobalRole(viewer.id), viewer.id, lobbyId))
        ? Number.POSITIVE_INFINITY
        : await lobbyLevelOf(viewer.id, lobbyId).catch(() => 0);
    const seen = new Map<string, any>();
    // A client in someone's private office came in on a link and typed a name
    // at the door. That name is for the people in the meeting and the office's
    // owner; everyone else gets a number (2026-12-28). One with an account
    // shows as online, but not where; and nobody is placed in an office its
    // owner keeps off every list. On a Reply All floor the names themselves are
    // for someone signed in, and in a community with its own way in for those
    // who are in it: anyone else gets the number.
    const unnamed = new Set<string>();
    const noNames = (!viewer && everOfficeFloor(lobbyId)) || !!(await keptOut(viewer, lobbyId));
    const floating = floatingOfficeIds();
    for (const [, room] of rooms) {
      if (room.lobbyId !== lobbyId) continue;
      const theirMeeting = inTheirMeeting(room.roomId, room, viewer);
      const roomHidden =
        (Number(room.minLevel) || 0) > viewerLevel ||
        !namesOccupants({ id: room.roomId, locked: room.locked }, room, viewer) ||
        (!theirMeeting && floating.has(room.roomId));
      for (const [uid, u] of room.users) {
        const client = !theirMeeting && isClientHere(room.roomId, room, uid, u);
        if (noNames || (client && u.isGuest)) {
          unnamed.add(uid);
          continue;
        }
        const placeHidden = roomHidden || client;
        if (!seen.has(uid)) {
          seen.set(uid, {
            id: uid,
            name: u.name,
            // owner / mod / member here (the room's, or the lobby's rank): it was
            // copied from a field the entry never had, so lists never sorted
            // moderators up or badged them (2026-10-31).
            role: roleOf(room, uid),
            // Rank in this lobby (1..5) — the client turns it into a title and
            // icon via the lobby's roleNames/roleIcons.
            lobbyRoleLevel: u.lobbyRoleLevel ?? null,
            globalRole: u.globalRole,
            tier: u.tier,
            avatarColor: u.avatarColor,
            avatar: u.avatar,
            isAway: Boolean(u.isAway),
            steamId: u.steamId,
            twitchLogin: u.twitchLogin,
            xboxGamertag: u.xboxGamertag,
            livePresence: u.livePresence ?? null,
            pillBgColor: u.pillBgColor ?? null,
            pillAccentColor: u.pillAccentColor ?? null,
            statusText: u.statusText ?? null,
            statusEmoji: u.statusEmoji ?? null,
            nameEffect: u.nameEffect ?? null,
            avatarFrame: u.avatarFrame ?? null,
            // Their background, as the room's entry already carries it (only
            // while allowed: lib/lookBg.ts shownLookBg). Left off this list, it
            // showed on Home's live list and nowhere else.
            lookBg: u.lookBg ?? null,
            bannerUrl: u.bannerUrl ?? null,
            roomId: placeHidden ? null : room.roomId,
            roomName: placeHidden ? null : room.name || room.roomId,
          });
        }
      }
    }

    const users = Array.from(seen.values());
    let count = seen.size;
    for (const uid of unnamed) if (!seen.has(uid)) count++;
    // The Operator (AI) is an always-on presence — matches the WS presence:state,
    // so anon viewers see it too and the lobby never reads as fully empty.
    // Not on the office's floors (lib/officeFloors.ts): a Weered robot reads
    // as a games site in a room of insurance people.
    if (isAIAvailable() && !seen.has("operator")) {
      // Reply All's floors list Fathom in its place (lib/fathomAgent.ts).
      users.push(
        isOfficeFloor(lobbyId)
          ? { ...FATHOM_PRESENCE, isAway: false }
          : { ...OPERATOR_PRESENCE, isAway: false },
      );
    }
    // `count` is the headline number: people only, never The Operator (it made
    // every lobby read "1 online" on Home). The list keeps The Operator for the
    // member sidebar.
    return reply.send({ ok: true, count, users });
  });
}
