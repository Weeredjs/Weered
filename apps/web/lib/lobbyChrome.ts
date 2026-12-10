"use client";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { hydrateLobbyLang, clearLobbyLang } from "./lobbyLang";
import { TIMBOS_LOBBY_ID } from "./timbosCopy";
import { lobbyViews } from "./lobbySections";
import { THEMEABLE_LOBBY_IDS, FORCED_THEME_LOBBIES } from "./lobbyThemes";

/**
 * How a lobby's chrome behaves: which lobbies are themed, which force their
 * theme, which are bilingual, and which section the page is showing.
 *
 * This started life as timbosLobby.ts for one demo room and grew into the
 * platform's lobby-navigation layer, which made the name actively misleading.
 * It is universal now. A lobby's participation is a list entry below, not a
 * file of its own — one copy of the logic, N lines of config.
 *
 * That matters: the themeable list previously existed in THREE places (the
 * lobby page's gate, that page's `themeable` prop, and RoomCanvas) and they had
 * already drifted apart, which is why themed lobbies silently lost their theme
 * the moment a member walked into one of their rooms.
 *
 * Everything here is published as an attribute on <html> — data-weered-lobby,
 * data-weered-lang, data-weered-view, data-weered-views — so CSS can key off it
 * and components can observe it without prop-drilling or a provider. LeftRail
 * in particular MUST read attributes rather than call useSearchParams: it
 * renders in the root layout, so it is on statically-exported pages like
 * /_not-found, and that hook forces dynamic rendering and fails the build.
 */

// ── Which lobbies have a reskin ──────────────────────────────────────────
// The lists live in lib/lobbyThemes (a plain module the server layout can import).
export { THEMEABLE_LOBBY_IDS, FORCED_THEME_LOBBIES } from "./lobbyThemes";

export function isThemeableLobby(lobbyId: string): boolean {
  return THEMEABLE_LOBBY_IDS.includes(lobbyId);
}

/**
 * Lobbies whose reskin is FORCED for every viewer, member or not. Only the
 * viewer's own "Keep default theme" toggle (keepsDefaultTheme) turns it off.
 *
 * These are the rooms we hand to a prospect. A prospect is a non-member on
 * default settings, which is exactly the viewer the opt-in gate hides the theme
 * from — they would open the link and get flagship purple. Keep this to demo
 * rooms: a real community's lobby should honour what its members chose.
 *
 * A forced lobby also shows no join bar (LobbyJoinBar) and opens on Modules
 * rather than Rooms, because a preview room has no rooms yet and "No rooms open
 * here" reads as an empty product.
 */
// Forced: the theme applies to everyone, member or not, unless they turned on
// "Keep default theme" themselves. Reserved for lobbies whose URL goes to a
// prospect who has not joined anything — an unthemed lobby is the entire pitch
// failing to land at the only moment it gets to.

export function isForcedThemeLobby(lobbyId: string): boolean {
  return FORCED_THEME_LOBBIES.includes(lobbyId);
}

/**
 * The viewer's "Keep default theme in themed lobbies" setting. ON means the
 * standard Weered theme in every lobby and room, forced lobbies included; OFF
 * (the default) shows each lobby's own skin. It lives in a fresh field,
 * keepDefaultTheme: the old keepDefaultThemeInLobbies defaulted to true and
 * was saved into nearly everyone's settings, so it could never read as off.
 */
export function keepsDefaultTheme(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = localStorage.getItem("weered:settings:v0");
    return !!raw && JSON.parse(raw)?.keepDefaultTheme === true;
  } catch {
    return false;
  }
}

/** keepsDefaultTheme(), kept current when the setting changes (any tab). */
export function useKeepDefaultTheme(): boolean {
  const [keep, setKeep] = useState<boolean>(keepsDefaultTheme);
  useEffect(() => {
    const read = () => setKeep(keepsDefaultTheme());
    read();
    window.addEventListener("weered:settings", read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener("weered:settings", read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return keep;
}

/** Lobbies whose chrome is offered in more than one language. */
export const BILINGUAL_LOBBIES: string[] = [TIMBOS_LOBBY_ID];

export function isBilingualLobby(lobbyId: string): boolean {
  return BILINGUAL_LOBBIES.includes(lobbyId);
}

/**
 * Inside a lobby the left rail lists THAT LOBBY's sections, not the platform's,
 * with one "Weered · Home" link out. Every lobby, not a list — being in a lobby
 * is the whole condition. See lib/lobbySections.ts for the reasoning.
 */
export function isScopedRailLobby(lobbyId: string): boolean {
  return !!lobbyId && lobbyId !== "lobby";
}

/**
 * Module types that give a lobby a Modules tab.
 *
 * Was a 27-arm `||` chain inside the lobby page, which meant a room could not
 * ask the same question — and a room needs to, or its scoped rail cannot offer
 * the section holding the lobby's actual content.
 */
const MODULE_TYPES = new Set([
  "BUNGIE",
  "TWITCH",
  "MARATHON",
  "MLB",
  "PGA",
  "NEWS",
  "RIOT",
  "FORTNITE",
  "TRADING",
  "POKER",
  "HEADQUARTERS",
  "CS2",
  "DOTA2",
  "STUDY",
  "PUBG",
  "DND",
  "POE",
  "POE2",
  "DIVISION2",
  "ASSETTOCORSA",
  "WINDROSE",
  "HELLDIVERS2",
  "CHESS",
  "EVE",
  "MTG",
  "HLL",
  "HLLV",
  "COWORK",
  "BAR",
  "VIRTUAL_AIRLINE",
]);

/** Timbo's panel is keyed on the lobby id rather than a ModuleType, so it is
 *  named here too. See the render branch in the lobby page. */
export function lobbyHasModules(lobbyId: string, moduleType?: string | null): boolean {
  return lobbyId === TIMBOS_LOBBY_ID || MODULE_TYPES.has(String(moduleType || ""));
}

// ── Which section the lobby is showing ───────────────────────────────────
const VIEWS = [
  "rooms",
  "feed",
  "modules",
  "events",
  "lfg",
  "reddit",
  "brackets",
  "home",
  "requests",
  "pages",
] as const;
export type LobbyView = (typeof VIEWS)[number];

export function initialLobbyView(lobbyId: string, view?: string | null): LobbyView {
  if (view && (VIEWS as readonly string[]).includes(view)) return view as LobbyView;
  return isForcedThemeLobby(lobbyId) ? "modules" : "rooms";
}

/**
 * The lobby's current view, and a setter.
 *
 * Owns the state so the page needs neither the type nor the initial helper.
 * Scoped rail links are real hrefs so a member can bookmark or share a section,
 * but Next keeps the page mounted across them and nothing would otherwise
 * re-run — hence watching `?view=`. Only acts when the param is present, so it
 * never fights the tab buttons.
 */
/** Ask an open lobby page for one of its tabs: detail { lobbyId, view }. */
export const LOBBY_VIEW_EVENT = "weered:lobby-view";

export function useLobbyView(lobbyId: string): [LobbyView, (v: LobbyView) => void] {
  const sp = useSearchParams();
  const v = sp?.get("view") || null;
  const [view, setView] = useState<LobbyView>(() => initialLobbyView(lobbyId, v));
  // The address dropped its view (Home from the rail while on the forum, or
  // Back): the lobby goes back to its own first tab (James 2026-12-10).
  const prevV = useRef(v);
  useEffect(() => {
    if (v) setView(initialLobbyView(lobbyId, v));
    else if (prevV.current) setView(initialLobbyView(lobbyId, null));
    prevV.current = v;
  }, [v, lobbyId]);
  // A rail link to this lobby names its tab even when the address stays the
  // same (a tab picked on the page never touches the address).
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ lobbyId?: string; view?: string | null }>).detail || {};
      if (d.lobbyId && d.lobbyId !== lobbyId) return;
      setView(initialLobbyView(lobbyId, d.view || null));
    };
    window.addEventListener(LOBBY_VIEW_EVENT, on);
    return () => window.removeEventListener(LOBBY_VIEW_EVENT, on);
  }, [lobbyId]);
  useEffect(() => {
    document.documentElement.setAttribute("data-weered-view", view);
    return () => document.documentElement.removeAttribute("data-weered-view");
  }, [view]);
  return [view, setView];
}

/**
 * Publish which sections this lobby actually has, so the scoped rail never
 * offers a tab that would render empty.
 */
export function usePublishLobbyViews(
  lobbyId: string,
  hasModules: boolean,
  hasStartgg = false,
): void {
  // Empty when there is no lobby — a standalone room must not advertise
  // sections that belong to nobody.
  const joined = lobbyId ? lobbyViews(lobbyId, hasModules, hasStartgg).join(",") : "";
  useEffect(() => {
    const d = document.documentElement;
    if (!joined) {
      d.removeAttribute("data-weered-views");
      return;
    }
    d.setAttribute("data-weered-views", joined);
    return () => d.removeAttribute("data-weered-views");
  }, [joined]);
}

/**
 * Restore the viewer's last language on entry to a bilingual lobby and drop the
 * attribute on the way out, so no other surface is left in a language it has no
 * copy for. No-op for every other lobby.
 */
export function useBilingualLobby(lobbyId: string): void {
  useEffect(() => {
    if (!isBilingualLobby(lobbyId)) return;
    hydrateLobbyLang();
    return () => clearLobbyLang();
  }, [lobbyId]);
}
