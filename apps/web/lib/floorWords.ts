"use client";

// The words of a page both sites share. They're written as Weered says them; on
// Reply All the reader runs, or stands on, a firm's floor, so a lobby and a
// community are both a floor there and the site is Reply All. A sentence that
// needs more than that gives its own second version.
import { useCallback, useSyncExternalStore } from "react";
import { isProHost } from "./officeFloors";

const SWAPS: [RegExp, string][] = [
  [/\b(?:communities|lobbies)\b/g, "floors"],
  [/\b(?:Communities|Lobbies)\b/g, "Floors"],
  [/\b(?:community|lobby)\b/g, "floor"],
  [/\b(?:Community|Lobby)\b/g, "Floor"],
  [/\bWeered\b/g, "Reply All"],
  // The admin menu's own name for that tab there (app/lobby/[id]/admin/page.tsx).
  [/Admin → Host\b/g, "Admin → Front desk"],
];

export const floorWords = (s: string): string =>
  SWAPS.reduce((t, [from, to]) => t.replace(from, to), s);

// Which site this is never changes while a page is open.
const never = () => () => {};

/** `say(weered, onAFloor?)`: the sentence as it reads on the site it's read on. */
export function useWords(): (weered: string, onAFloor?: string) => string {
  const pro = useSyncExternalStore(never, isProHost, () => false);
  return useCallback(
    (weered: string, onAFloor?: string) => (pro ? (onAFloor ?? floorWords(weered)) : weered),
    [pro],
  );
}
