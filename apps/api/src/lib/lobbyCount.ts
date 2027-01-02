// How many people are in a lobby right now: everyone in any of its rooms, each
// person once. The one count every lobby listing uses (Home, Downtown, the
// public list, My lobbies). Before 2026-11-09 the listings counted only the
// lobby's front room, so a lobby whose people were all in its other rooms read
// as empty, while Home counted The Operator (the AI) and so showed "1 online"
// on every lobby: Home and Downtown never agreed.
/** One walk over the rooms, then the answer for any lobby: a list of them asked
 *  lobby by lobby walked every room each time. */
export function onlineCounts(rooms: Map<string, any>): (lobbyId: string) => number {
  const people = new Map<string, Set<string>>();
  for (const [rid, room] of rooms) {
    // A lobby's front room is keyed by its id.
    for (const lobby of new Set([rid, room?.lobbyId]))
      for (const uid of room?.users?.keys() ?? []) {
        if (!lobby || uid === "operator") continue;
        const there = people.get(lobby);
        if (there) there.add(uid);
        else people.set(lobby, new Set([uid]));
      }
  }
  return (lobbyId) => people.get(lobbyId)?.size ?? 0;
}
