// One nudge on screen at a time. "Stay in the loop" (PushPrompt) and "Keep
// Weered close" (InstallPrompt) used to stack at the bottom middle of every
// page, over the chat box. The first to claim the slot in a tab keeps it for
// that visit; the other waits for a later one.
import { onReplyAll } from "./officeFloors";

const KEY = "weered:nudge";

/** The one page a nudge shows on: where a member of this site lands. Reply All
 *  has no /home (it goes to the Commons), so nobody there was ever asked
 *  whether they wanted alerts. */
export function nudgePage(): string {
  return onReplyAll() ? "/lobby/commons" : "/home";
}

export function claimNudge(who: string): boolean {
  try {
    const held = sessionStorage.getItem(KEY);
    if (held && held !== who) return false;
    sessionStorage.setItem(KEY, who);
    return true;
  } catch {
    return true;
  }
}

/** Desktop: under the top bar on the right, clear of every chat box. Phones
 *  keep the bottom, above the tab bar. On Reply All what's under that bar is
 *  the Commons' announcements, so there it takes the bar's own empty middle, or
 *  the bottom left where the bar has none to spare. */
export const NUDGE_DESKTOP_CSS = `
@media (min-width: 768px) {
  .weered-nudge {
    top: 76px !important;
    bottom: auto !important;
    left: auto !important;
    right: 76px !important;
    transform: none !important;
    animation-name: weeredNudgeIn !important;
  }
  html[data-pro-host] .weered-nudge {
    top: auto !important;
    bottom: 16px !important;
    left: 16px !important;
    right: auto !important;
  }
}
@media (min-width: 1300px) {
  html[data-pro-host] .weered-nudge {
    top: 12px !important;
    bottom: auto !important;
    left: auto !important;
    right: calc(590px * var(--wz, 1)) !important;
  }
}
@keyframes weeredNudgeIn { from { opacity: 0; transform: translateY(-12px); } to { opacity: 1; transform: none; } }
`;
