// The Explore page's communities (app/explore): which are listed, in what
// order and under which heading. Plain, so the server page and a test share it.
import { descriptionLead } from "./descriptionLead";
import { downtownOrder, SQUARE_ID, type Orderable } from "./downtownOrder";

export type ExploreKind = "games" | "sports" | "work" | "talk";

export const EXPLORE_KINDS: { id: ExploreKind; label: string }[] = [
  { id: "games", label: "Games" },
  { id: "sports", label: "Sports" },
  { id: "work", label: "Study and work" },
  { id: "talk", label: "Talk and culture" },
];

export type ExploreLobby = Orderable & {
  name?: string | null;
  description?: string | null;
  moduleType?: string | null;
  accentColor?: string | null;
  logoUrl?: string | null;
  bannerUrl?: string | null;
};

export type ExplorePlace = {
  id: string;
  href: string;
  name: string;
  lead: string;
  kind: ExploreKind;
  accent: string;
  logo: string | null;
  banner: string | null;
  here: number;
};

// A lobby with its own game or tool says what it is by its module.
const BY_MODULE: Record<string, ExploreKind> = {
  STUDY: "work",
  COWORK: "work",
  MLB: "sports",
  PGA: "sports",
  NEWS: "talk",
  TRADING: "talk",
  HEADQUARTERS: "talk",
};
// These modules fit any subject and say nothing about it.
const ANY_SUBJECT = new Set(["", "NONE", "FEED", "TWITCH"]);
// So the built-in lobbies that wear one are named here. A member's own lobby
// isn't, and sits under Talk and culture.
const BY_ID: Record<string, ExploreKind> = {
  "apex-legends": "games",
  "call-of-duty": "games",
  "cnc-generals": "games",
  "gta-online": "games",
  gta6: "games",
  "rocket-league": "games",
  valorant: "games",
  warframe: "games",
  nhl: "sports",
  "ufc-mma": "sports",
};

export function kindOf(l: Pick<ExploreLobby, "id" | "moduleType">): ExploreKind {
  const m = String(l.moduleType || "").toUpperCase();
  return BY_ID[l.id] || BY_MODULE[m] || (ANY_SUBJECT.has(m) ? "talk" : "games");
}

// Not places to send a stranger: Weered's own desk and the Reddit mirrors.
const SKIP = new Set(["hq", "weered.ca", "path-of-exile"]);
const listed = (id: string) => !!id && !SKIP.has(id) && !/^r(\/|%2F)/i.test(id);

const HEX = /^#[0-9a-f]{6}$/i;

function place(l: ExploreLobby): ExplorePlace {
  return {
    id: l.id,
    href: l.id === SQUARE_ID ? "/lobby" : `/lobby/${encodeURIComponent(l.id)}`,
    name: l.name || l.id,
    lead: descriptionLead(l.description, 110),
    kind: kindOf(l),
    accent: HEX.test(l.accentColor || "") ? (l.accentColor as string) : "#7c3aed",
    logo: l.logoUrl || null,
    banner: l.bannerUrl || null,
    here: Math.max(0, Number(l.onlineCount) || 0),
  };
}

/** The Town Square on its own, then every other community in Downtown's order. */
export function explorePlaces(lobbies: ExploreLobby[]): {
  square: ExplorePlace | null;
  places: ExplorePlace[];
} {
  const all = downtownOrder(lobbies.filter((l) => l && listed(l.id))).map(place);
  return {
    square: all.find((p) => p.id === SQUARE_ID) || null,
    places: all.filter((p) => p.id !== SQUARE_ID),
  };
}

/** Does it answer what was typed? Every word, anywhere in its name or blurb. */
export function matchesPlace(p: ExplorePlace, typed: string): boolean {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = `${p.name} ${p.id} ${p.lead}`.toLowerCase();
  return words.every((w) => text.includes(w));
}
