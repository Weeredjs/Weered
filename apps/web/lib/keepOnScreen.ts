// A small panel under its button, kept on the screen. A menu hangs from one edge
// of its button, so on a phone a wide one runs off the side whenever the button
// isn't at that edge (reported 2026-12-14: Reply All's colours off the left, a
// room's Q&A off the right). It's measured as it opens and moved by what it's over.
import { useLayoutEffect, type RefObject } from "react";

/** How far to move something sideways so it sits inside the screen. When it's
 *  wider than the screen its left edge wins: that's where reading starts. */
export function shiftOntoScreen(left: number, right: number, width: number, pad = 8): number {
  let dx = 0;
  if (right > width - pad) dx = width - pad - right;
  if (left + dx < pad) dx = pad - left;
  return Math.round(dx);
}

/** Keep an absolutely placed panel on the screen while it's open. */
export function useKeepOnScreen(ref: RefObject<HTMLElement | null>, open: boolean): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    const place = () => {
      el.style.marginLeft = "";
      el.style.marginRight = "";
      const r = el.getBoundingClientRect();
      const dx = shiftOntoScreen(r.left, r.right, document.documentElement.clientWidth);
      if (!dx) return;
      // One of the two counts, whichever edge the panel hangs from.
      el.style.marginLeft = `${dx}px`;
      el.style.marginRight = `${-dx}px`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [ref, open]);
}
