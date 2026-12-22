// The phone's back button, in the phone app: with a window open over the page
// it closes that, as it does everywhere on Android. It only ever went back a
// page, so back out of Settings left the lobby, and the window with it.
// The windows have no one owner (sheets, side panels, messages, some eighty
// modals), so this goes by what they share: Escape, or their own Close button.
const WINDOWS =
  '[aria-modal="true"], .weered-sheet-root, .weered-overlay-panel, .weered-dock-drawer';

function openWindows(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(WINDOWS)].filter((el) => {
    const s = getComputedStyle(el);
    if (s.display === "none" || s.visibility === "hidden") return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
}

/** Some fade out first, so it's given a moment. By which are open, not by how
    many: closing one can bring back another it was covering. */
async function oneWent(open: HTMLElement[]): Promise<boolean> {
  for (let i = 0; i < 8; i++) {
    const now = openWindows();
    if (open.some((w) => !now.includes(w))) return true;
    await new Promise((r) => setTimeout(r, 40));
  }
  return false;
}

/** Closes what is open over the page. False when nothing was, or it won't go. */
export async function closeTopWindow(): Promise<boolean> {
  const open = openWindows();
  if (!open.length) return false;
  (document.activeElement || document.body).dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
  );
  if (await oneWent(open)) return true;
  const close = openWindows()
    .pop()
    ?.querySelector<HTMLElement>('button[aria-label^="Close"], button[title^="Close"]');
  close?.click();
  return !!close && oneWent(open);
}
