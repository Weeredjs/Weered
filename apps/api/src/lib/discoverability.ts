/**
 * Who can find a lobby (James 2026-11-28: "Unless featured they should be able
 * to choose if they are discoverable"). Three choices, set by the owner in
 * Admin → Front door:
 *
 *   public  listed on Weered (browse, search, the map) and open to search engines
 *   weered  listed on Weered, kept out of search engines (noindex, no sitemap)
 *   link    off every listing and out of search engines: only the link finds it
 *
 * Stored as two columns: `unlisted` (Weered's own listings, which the listing
 * hold also uses) and `searchHidden` (search engines). A featured (front row)
 * or pinned lobby is placed by Weered and stays public.
 */
export type DiscoverMode = "public" | "weered" | "link";
export const DISCOVER_MODES: DiscoverMode[] = ["public", "weered", "link"];

type LobbyLike = {
  unlisted?: boolean | null;
  searchHidden?: boolean | null;
  listingHeld?: boolean | null;
  featured?: boolean | null;
  pinned?: boolean | null;
  deletedAt?: Date | string | null;
};

/** Placed by Weered: its discoverability isn't the owner's to change. */
export const placedByWeered = (l: LobbyLike) => Boolean(l.featured || l.pinned);

/** The owner's choice as it stands. A held lobby (waiting on three members)
 *  is unlisted by the hold, not by choice, so it reads as what it will be. */
export function discoverMode(l: LobbyLike): DiscoverMode {
  if (l.unlisted && !l.listingHeld) return "link";
  return l.searchHidden ? "weered" : "public";
}

/** May search engines index this lobby's pages (lobby, About, forum threads)? */
export function indexable(l: LobbyLike | null | undefined): boolean {
  if (!l || l.deletedAt) return false;
  if (placedByWeered(l)) return true;
  return !l.unlisted && !l.searchHidden;
}
