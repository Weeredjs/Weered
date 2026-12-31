// How many people are here. The server's lists of who's present carry the house
// AI too (The Operator; Fathom on Reply All's floors), so a list can show it and
// people can ask it things. A number never counts it: a place with nobody in it
// read "1 here". The server's own counts are people only for the same reason
// (api routes/lobbyPresence.ts, lib/lobbyCount.ts).

type Listed = { id?: unknown } | null | undefined;

/** Not the AI, whose id is the same under either name. */
export const isPerson = (u: Listed): boolean => !!u?.id && u.id !== "operator";

/** How many people. A big room sends a sample of its names with the whole
 *  number beside it (WeeredProvider's metaByRoom): then that number. */
export function headCount(
  users: readonly Listed[] | null | undefined,
  room?: { sampled?: boolean; count?: number } | null,
): number {
  if (room?.sampled && typeof room.count === "number") return room.count;
  return (users || []).filter(isPerson).length;
}
