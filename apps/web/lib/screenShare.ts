// Screen sharing in calls, the same in every room and the office (James
// 2026-12-12: "Go ahead with the changes").
//
// - The newest share is what everyone sees, the way YouTube works in a room.
//   When it stops, the screen falls back to whoever is still sharing.
// - A share is published under the time it started ("screen@<ms>"), so every
//   viewer orders the shares the same way without asking the server.
// - A viewer may switch to another share for themselves; a newer share takes
//   everyone back to it.
// - The host may keep screens to the hosts for the call. The voice server
//   holds that rule in the call itself (api lib/livekitAdmin.ts): it leaves
//   the screen out of everyone else's permission, and their page reads it.
// - A phone's browser can't share a screen at all, so it gets a note instead.

export const SCREEN_PREFIX = "screen@";

/** The name a share is published under: when it started. */
export function screenTrackName(now: number = Date.now()): string {
  return `${SCREEN_PREFIX}${Math.floor(now)}`;
}

/** When a share started, from its name. 0 for a share from a page older than this. */
export function screenStartedAt(name?: string | null): number {
  const m = /^screen@(\d{1,16})$/.exec(String(name || ""));
  return m ? Number(m[1]) : 0;
}

export type Share = { id: string; at: number };

/** Shares, newest first. The same time falls back to the id, so every viewer agrees. */
export function sortShares<T extends Share>(shares: T[]): T[] {
  return [...shares].sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** A viewer's own choice, made while the newest share started at `newestAt`. */
export type SharePick = { id: string; newestAt: number } | null;

/** The share this viewer sees: the newest, unless they picked another since it started. */
export function shownShare<T extends Share>(shares: T[], pick: SharePick): T | null {
  const list = sortShares(shares);
  const newest = list[0] || null;
  if (!newest || !pick || pick.newestAt !== newest.at) return newest;
  return list.find((s) => s.id === pick.id) || newest;
}

/** Pick a share to watch, against the shares on screen now. */
export function pickShare(shares: Share[], id: string): SharePick {
  const newest = sortShares(shares)[0];
  return newest ? { id, newestAt: newest.at } : null;
}

/** LiveKit's number for a screen in a permission's list of sources. */
const SCREEN_SOURCE = 3;

/** Does this call permission let its holder share a screen? No list means every source. */
export function permitsScreen(
  perm?: { canPublish?: boolean; canPublishSources?: number[] } | null,
): boolean {
  if (!perm) return true;
  if (perm.canPublish === false) return false;
  const s = perm.canPublishSources || [];
  return !s.length || s.includes(SCREEN_SOURCE);
}

export type ScreenPolicy = "all" | "hosts";

/** The call's rule, from the call's own metadata (set by the server only). */
export function screenPolicyOf(metadata?: string | null): ScreenPolicy {
  try {
    const m = JSON.parse(String(metadata || "{}"));
    return m && m.screen === "hosts" ? "hosts" : "all";
  } catch {
    return "all";
  }
}

/** Can this browser share a screen at all? Phone browsers can't. */
export function deviceCanShare(): boolean {
  try {
    return (
      typeof navigator !== "undefined" &&
      typeof (navigator.mediaDevices as any)?.getDisplayMedia === "function"
    );
  } catch {
    return false;
  }
}

export const SHARE_NOTE = {
  phone: "Share from a computer",
  phoneTitle: "Phone browsers can't share a screen. Join from a computer to share yours.",
  hosts: "Only the host can share",
  hostsTitle: "The host is keeping screen sharing to the hosts for this call.",
};

/** The Weered user behind a call identity (a second device is `<id>~<device>`). */
export const userOfIdentity = (identity: string) => String(identity || "").split("~")[0];
