// The office as a building (James 2026-11-29: "Let's go"). Its floors are
// ordinary Weered lobbies; these two variables in apps/api/.env say which ones
// the office's door leads to, in the order the directory lists them:
//
//   OFFICE_COMMONS_LOBBY=commons           the open floor anyone can walk into
//   OFFICE_SUITES=ravelstone:demo,acme     suites: a partner firm's own lobby
//                                          (":demo" marks a demonstration suite)
//
// A suite can also say what kind of firm it is (2026-11-30), which is how the
// building groups its floors: ":carrier", ":mga" or ":brokerage", in any order
// with ":demo" ("northfield:demo:carrier").
//
// Unset both and the office is the Review Room alone, as before. A floor is
// entered as a guest of that one lobby (routes/guestJoin.ts), so nothing here
// widens what a guest can reach.

export type FloorTier = "" | "carrier" | "mga" | "brokerage";
export type FloorRef = {
  id: string;
  kind: "commons" | "suite";
  demo: boolean;
  /** What kind of firm a suite is, when it says. */
  tier: FloorTier;
};

const TIERS = new Set(["carrier", "mga", "brokerage"]);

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
    floors.push({ id: commons, kind: "commons", demo: false, tier: "" });
    seen.add(commons);
  }
  for (const raw of suites.split(",")) {
    const [id = "", ...rest] = raw.trim().split(":");
    if (!ID.test(id) || seen.has(id)) continue;
    seen.add(id);
    const flags = rest.map((f) => f.trim().toLowerCase());
    floors.push({
      id,
      kind: "suite",
      demo: flags.includes("demo"),
      tier: (flags.find((f) => TIERS.has(f)) || "") as FloorTier,
    });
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
