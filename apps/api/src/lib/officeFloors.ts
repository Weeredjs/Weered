// The office as a building (James 2026-11-29: "Let's go"). Its floors are
// ordinary Weered lobbies; these two variables in apps/api/.env say which ones
// the office's door leads to, in the order the directory lists them:
//
//   OFFICE_COMMONS_LOBBY=commons           the open floor anyone can walk into
//   OFFICE_SUITES=ravelstone:demo,acme     suites: a partner firm's own lobby
//                                          (":demo" marks a demonstration suite)
//
// Unset both and the office is the Review Room alone, as before. A floor is
// entered as a guest of that one lobby (routes/guestJoin.ts), so nothing here
// widens what a guest can reach.

export type FloorRef = { id: string; kind: "commons" | "suite"; demo: boolean };

const ID = /^[A-Za-z0-9_-]{1,64}$/;
let cached: { key: string; floors: FloorRef[] } | null = null;

export function officeFloors(): FloorRef[] {
  const commons = String(process.env.OFFICE_COMMONS_LOBBY || "").trim();
  const suites = String(process.env.OFFICE_SUITES || "").trim();
  const key = `${commons}|${suites}`;
  if (cached?.key === key) return cached.floors;
  const floors: FloorRef[] = [];
  const seen = new Set<string>();
  if (ID.test(commons)) {
    floors.push({ id: commons, kind: "commons", demo: false });
    seen.add(commons);
  }
  for (const raw of suites.split(",")) {
    const [id = "", flag = ""] = raw.trim().split(":");
    if (!ID.test(id) || seen.has(id)) continue;
    seen.add(id);
    floors.push({ id, kind: "suite", demo: flag.trim() === "demo" });
  }
  cached = { key, floors };
  return floors;
}

/** The Commons' lobby id, or "" when there is none. */
export function commonsLobbyId(): string {
  return officeFloors().find((f) => f.kind === "commons")?.id || "";
}

/** One of the office's floors (its rooms carry no Weered robot). */
export function isOfficeFloor(lobbyId: string | null | undefined): boolean {
  if (!lobbyId) return false;
  return officeFloors().some((f) => f.id === lobbyId);
}
