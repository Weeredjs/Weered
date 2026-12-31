// What sits above what, for the pieces that can be open at the same time. The
// box that asks "Delete this message?" was drawn under the messages panel: its
// button couldn't be pressed, and on a phone it couldn't be seen (2026-12-29).
export const LAYER = {
  /** The shade behind the messages panel, and the panel. */
  panelShade: 25_000,
  panel: 30_000,
  /** A question or a report: over whatever asked it, and over the page and
   *  lobby designers. The desktop app's title bar is at 100,000. */
  box: 99_998,
  /** The line at the bottom that says what happened. */
  notice: 99_999,
} as const;
