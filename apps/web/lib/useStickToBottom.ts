"use client";
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

/**
 * Keeps a scrolling message list pinned to the newest message.
 *
 * The bug this replaces: every chat panel scrolled to `el.scrollHeight` inside a
 * single requestAnimationFrame. That measures the list ONE frame after render —
 * before avatars, link cards and embeds have loaded. Those elements have no
 * intrinsic height until their content arrives, so at measurement time the list
 * is genuinely shorter than it is about to be. The scroll lands on that stale
 * bottom, the images then resolve and push the content down, and the view is
 * left sitting slightly short of the newest message. Quiet chats hide it; a busy
 * one makes it obvious.
 *
 * So instead of measuring once, this re-pins for a short settling window and
 * again whenever a descendant finishes loading.
 *
 * The other half is knowing when NOT to scroll. The old code scrolled on every
 * message-count change unconditionally, which yanks a reader out of the history
 * they were scrolled up reading the moment anyone says anything. Here, a reader
 * who has scrolled away is left alone until they come back to the bottom, or say
 * something themselves.
 */

/** How close to the bottom still counts as "at the bottom". A couple of lines:
 *  small enough that being genuinely scrolled up is respected, large enough to
 *  survive sub-pixel rounding and a partially visible last row. */
export const AT_BOTTOM_SLOP = 48;

/**
 * Whether a scroll position counts as "at the bottom".
 *
 * Pulled out as a pure function because it is the one piece here with a real
 * off-by-one risk, and because getting it wrong is invisible in one direction:
 * too tight and the list silently stops following new messages; too loose and
 * it drags a reader out of the history they are reading.
 */
export function isAtBottom(scrollTop: number, clientHeight: number, scrollHeight: number): boolean {
  // A list shorter than its viewport does not scroll at all — it is always at
  // the bottom, and the arithmetic below would otherwise go negative.
  if (scrollHeight <= clientHeight) return true;
  return scrollTop + clientHeight >= scrollHeight - AT_BOTTOM_SLOP;
}

/** How long to keep re-pinning after a jump. Covers avatars and link cards on a
 *  normal connection; the load listener catches anything slower. */
const SETTLE_MS = 700;

export function useStickToBottom(
  /** The scrolling box. It has to be there when this first runs: a list that
   *  comes and goes is a component of its own (chat/MessageList.tsx). */
  ref: React.RefObject<HTMLElement | null>,
  /** Which conversation. A different one: straight to its newest line. */
  talk: unknown,
  /** What's in it, oldest first. The newest one's id is what's followed, never
   *  how many there are: a room's page keeps its last 200, so a busy room's
   *  list stopped growing there and its chat stopped following (2026-12-30). */
  msgs: readonly { id?: string }[],
  /** The newest is the reader's own: it brings them down to it. */
  mine = false,
) {
  const newest = msgs.at(-1)?.id;
  const pinned = useRef(true);
  const settleUntil = useRef(0);
  const rafId = useRef<number | null>(null);
  /** Where the list was last put, by the reader or by us. */
  const at = useRef(0);
  /** The newest one when we last looked. */
  const last = useRef(newest);

  // Always instant: a smooth one would chase an end that is still moving, and
  // land short of it.
  const jump = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "auto" });
    at.current = el.scrollTop;
  }, [ref]);

  /** Re-pin every frame until the settle window expires. Cheap: it is a handful
   *  of frames, and it stops early the moment the reader takes hold of it. */
  const settle = useCallback(() => {
    settleUntil.current = Date.now() + SETTLE_MS;
    jump();
    if (rafId.current != null) return; // a loop is already running
    const step = () => {
      rafId.current = null;
      if (!pinned.current || Date.now() > settleUntil.current) return;
      jump();
      rafId.current = requestAnimationFrame(step);
    };
    rafId.current = requestAnimationFrame(step);
  }, [jump]);

  // Track whether the reader is at the bottom. This is what makes it safe to
  // follow new messages without stealing scroll from someone reading history.
  // A list also moves by itself: rows get their real heights after a jump, and
  // a full one drops its oldest. Taking that for the reader left a small box on
  // its oldest line and a busy one behind (2026-12-30). So only moving up lets
  // go, and while it settles, only the reader's own hand on it does.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onScroll = () => {
      const top = el.scrollTop;
      if (isAtBottom(top, el.clientHeight, el.scrollHeight)) pinned.current = true;
      else if (top < at.current - 1 && Date.now() > settleUntil.current) pinned.current = false;
      at.current = top;
    };
    const onHand = (e: Event) => {
      if (!(e instanceof WheelEvent) || e.deltaY < 0) settleUntil.current = 0;
    };
    const hands = ["wheel", "touchmove", "pointerdown", "keydown"];
    el.addEventListener("scroll", onScroll, { passive: true });
    hands.forEach((h) => el.addEventListener(h, onHand, { passive: true }));
    return () => {
      el.removeEventListener("scroll", onScroll);
      hands.forEach((h) => el.removeEventListener(h, onHand));
    };
  }, [ref]);

  // Late-loading media. `load` does not bubble, but it does capture — so one
  // listener on the container catches every img/iframe/video inside it.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onLoad = () => {
      if (pinned.current) jump();
    };
    el.addEventListener("load", onLoad, true);
    return () => el.removeEventListener("load", onLoad, true);
  }, [ref, jump]);

  // A smaller box (the window, a phone's keyboard, something arriving above
  // it) hides the newest lines without a scroll event: bring them back.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      if (pinned.current) jump();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, jump]);

  // Context switch: we are always pinned on arrival. This and the next run
  // before the page is drawn, so nobody sees the list a line short.
  useLayoutEffect(() => {
    pinned.current = true;
    settle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [talk]);

  // New content in the same room: follow it only if the reader is at the bottom.
  // One of theirs is only new if the last one is still above it: a message taken
  // back shows the one before as the newest.
  useLayoutEffect(() => {
    if (mine && msgs.some((m) => m.id === last.current)) pinned.current = true;
    last.current = newest;
    if (pinned.current) settle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newest]);

  useEffect(
    () => () => {
      if (rafId.current != null) cancelAnimationFrame(rafId.current);
      rafId.current = null;
    },
    [],
  );
}
