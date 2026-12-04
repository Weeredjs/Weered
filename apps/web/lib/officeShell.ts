// A member's own sidebars on the office's host (James 2026-11-30: "these are
// the same humans that like building, customizing and personalizing things").
// It is Weered's own layout model (lib/shellLayout.ts) and Design mode
// (lib/shellDesign.ts), with three differences:
//   - it is kept apart on the account (uiPrefs.officeShell), so arranging the
//     office never rearranges someone's Weered, nor the other way round;
//   - only the sections the office has are offered (no favourites, crew, hot
//     spots or Home), under the names the building uses for them;
//   - only the blocks that make sense on a desk are offered, and none that
//     read from a Weered lobby.
// The look is not part of it: the office has its own (lib/officeLooks.ts).

import {
  BLOCK_META,
  CORE_META,
  REGIONS,
  sanitizeShell,
  stockShell,
  type CoreId,
  type ShellBlockType,
  type ShellItem,
  type ShellLayout,
} from "./shellLayout";

/** True on the office's own host (set on <html> before anything paints). */
export const onOfficeHost = (): boolean =>
  typeof document !== "undefined" && document.documentElement.hasAttribute("data-pro-host");

/** The sections a sidebar can hold at the office, and what each is called. */
export const OFFICE_CORE: Partial<Record<CoreId, { name: string; blurb: string }>> = {
  card: { name: "Your card", blurb: "Your picture, name, title and firm." },
  nav: { name: "Your desk", blurb: "Home, your firm and the forum. Always on." },
  presence: { name: "On this floor", blurb: "Who is on the floor or in the room you are in." },
  recent: {
    name: "My places",
    blurb: "Your floors, where you've been, and Reply All's own pages. Always on.",
  },
  whoshere: { name: "Here now", blurb: "Faces on this floor." },
  rooms: { name: "Rooms", blurb: "The rooms where you are, and who is in them." },
  friends: { name: "Contacts", blurb: "Your contacts, and which of them are in." },
  crew: { name: "Team", blurb: "Your firm's people, and who's in. Always on." },
};
export const isOfficeCore = (id: unknown): id is CoreId =>
  typeof id === "string" && Object.prototype.hasOwnProperty.call(OFFICE_CORE, id);

/** The blocks offered at the office, in the catalogue's order, with the words
 *  an advisor would use and what a new one starts with. */
export const OFFICE_BLOCK: Partial<
  Record<ShellBlockType, { name: string; blurb: string; start?: Record<string, unknown> }>
> = {
  welcome: {
    name: "Banner",
    blurb: "A headline, a line, a button.",
    start: { title: "Good morning", body: "Your corner of the building. Make it yours." },
  },
  links: {
    name: "Links",
    blurb: "Carrier portals, your site, the tools you use.",
    start: { title: "My links" },
  },
  rules: {
    name: "List",
    blurb: "A to-do, renewal dates, reminders. One per line.",
    start: { title: "This week", body: "One thing per line." },
  },
  countdown: {
    name: "Countdown",
    blurb: "Counts down to a renewal, a deadline, a holiday.",
    start: { label: "Next renewal" },
  },
  image: { name: "Picture", blurb: "A photo, a certificate, your team." },
  stream: { name: "Live stream", blurb: "A Twitch channel, live: a webinar, a broadcast." },
  video: { name: "YouTube", blurb: "A video or a playlist." },
  music: { name: "Soundtrack", blurb: "A Spotify or YouTube playlist that plays on." },
  web: { name: "Webpage", blurb: "Any site that allows it, live. The rest as a link card." },
};
export const isOfficeBlock = (t: unknown): t is ShellBlockType =>
  typeof t === "string" && Object.prototype.hasOwnProperty.call(OFFICE_BLOCK, t);

/** The sidebars as the office draws them for someone who has arranged
 *  nothing: Weered's stock, less the sections the office does not have. */
export function officeStockShell(): ShellLayout {
  const s = stockShell();
  const off: CoreId[] = [];
  const keep = (list: ShellLayout["left"]) =>
    list.filter((it) => {
      if (typeof it !== "string" || isOfficeCore(it)) return true;
      off.push(it);
      return false;
    });
  const left = keep(s.left);
  const right = keep(s.right);
  return { ...s, left, right, hidden: [...s.hidden, ...off] };
}

/** A saved office layout, made safe to draw: a section the office does not
 *  have is switched off wherever it was put, and a block it does not offer is
 *  dropped. Null when there is nothing usable. */
export function sanitizeOfficeShell(raw: unknown): ShellLayout | null {
  const l = sanitizeShell(raw, false);
  if (!l) return null;
  const off: CoreId[] = [];
  for (const r of REGIONS) {
    if (r === "home") continue;
    l[r] = l[r].filter((it) => {
      if (typeof it === "string") {
        if (isOfficeCore(it)) return true;
        off.push(it);
        return false;
      }
      return isOfficeBlock(it.type);
    });
  }
  l.hidden = [...l.hidden, ...off.filter((id) => !l.hidden.includes(id))];
  // A layout saved before "My places" was the office's (2026-12-04) never
  // named it: it goes under "On this floor", or at the foot of the left rail,
  // and the order the member chose for everything else stays as it was.
  const named = (list: unknown) =>
    Array.isArray(list) && list.some((x) => x === "recent" || (x as any)?.type === "recent");
  const r0 = (raw || {}) as Record<string, unknown>;
  // Always on, like the menu: a layout that has it switched off (the office's
  // default did, before it was the office's) gets it back in the same place.
  if (!named(r0.left) && !named(r0.right)) {
    l.left = l.left.filter((x) => x !== "recent");
    l.right = l.right.filter((x) => x !== "recent");
    l.hidden = l.hidden.filter((x) => x !== "recent");
    const at = l.left.indexOf("presence");
    if (at >= 0) l.left.splice(at + 1, 0, "recent");
    else l.left.push("recent");
  }
  // Team, likewise (2026-12-04): always on, at the foot of the right rail.
  const team = (list: unknown) =>
    Array.isArray(list) && list.some((x) => x === "crew" || (x as any)?.type === "crew");
  if (!team(r0.left) && !team(r0.right)) {
    l.left = l.left.filter((x) => x !== "crew");
    l.right = l.right.filter((x) => x !== "crew");
    l.hidden = l.hidden.filter((x) => x !== "crew");
    l.right.push("crew");
  }
  return l;
}

/** The member's office sidebars from their stored preferences. */
export function officeShellFromPrefs(p: { officeShell?: unknown } | null | undefined): ShellLayout {
  return sanitizeOfficeShell(p?.officeShell) ?? officeStockShell();
}

/** What a section or block is called where this is being read: the office's
 *  words on its own host, Weered's everywhere else. For Design mode's panels,
 *  which only ever draw in the browser. */
export function shellWords(item: ShellItem): { name: string; blurb: string; icon: string } {
  const core = typeof item === "string";
  const base = core ? CORE_META[item] : BLOCK_META[item.type];
  const mine = !onOfficeHost() ? undefined : core ? OFFICE_CORE[item] : OFFICE_BLOCK[item.type];
  return {
    name: mine?.name ?? base?.name ?? String(core ? item : item.type),
    blurb: mine?.blurb ?? base?.blurb ?? "",
    icon: base?.icon ?? "▪",
  };
}

/** The office's accent as the page wears it now (a firm's on its floor), for
 *  Design mode's panels, which colour themselves from a hex. */
export function officeAccent(): { accent: string; hi: string } {
  const read = (name: string, dflt: string) => {
    try {
      const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      return /^#[0-9a-f]{6}$/i.test(v) ? v : dflt;
    } catch {
      return dflt;
    }
  };
  return { accent: read("--o-c6a15b", "#C6A15B"), hi: read("--o-d9b878", "#D9B878") };
}
