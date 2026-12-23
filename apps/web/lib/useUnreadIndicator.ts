"use client";

import { useEffect, useRef } from "react";

const FAVICON_DEFAULT = "/brand/logo/weered-logo-32.png";
const FAVICON_DOT = "/brand/logo/weered-logo-32-dot.png";
const STORAGE_MUTE = "weered_sound_muted";

let lastChimeAt = 0;
// ~1 minute between chimes: in a busy room you get one noise, then it stays
// quiet until you come back. The tab (N) badge still counts every message;
// only the sound is spaced out.
const CHIME_DEBOUNCE_MS = 60_000;

function findFaviconLink(): HTMLLinkElement | null {
  if (typeof document === "undefined") return null;
  return (
    document.querySelector('link[rel~="icon"]') ||
    document.querySelector('link[rel="shortcut icon"]') ||
    null
  );
}

function setFavicon(url: string) {
  let link = findFaviconLink();
  if (!link) {
    link = document.createElement("link");
    link.rel = "icon";
    document.head.appendChild(link);
  }
  if (link.href !== new URL(url, window.location.origin).href) {
    link.href = url;
  }
}

/** The number goes before the title the page has now: it went before the one
 *  the first page had, and named that page after you had moved on. */
function setTitle(count: number) {
  if (typeof document === "undefined") return;
  const stripped = document.title.replace(/^\(\d+\)\s+/, "");
  document.title = count > 0 ? `(${count}) ${stripped}` : stripped;
}

/**
 * Something happened that you may have missed. `what` names it, and one thing
 * counts once until you look at the page, however many ways the page hears of
 * it: a direct message comes as itself and as its bell item, and someone whose
 * phone drops off and comes back walks in each time (James 2026-12-23).
 */
export function unreadTick(what: string) {
  try {
    window.dispatchEvent(new CustomEvent("weered:unread-tick", { detail: what }));
  } catch {}
}

/** A bell item's name: the message it is about, when it is about one. */
export const bellTick = (n: any) =>
  n?.meta?.msgId ? `said:${n.meta.msgId}` : `bell:${n?.id || ""}`;

function playChime() {
  try {
    if (typeof window === "undefined") return;
    const muted = localStorage.getItem(STORAGE_MUTE) === "1";
    if (muted) return;
    const now = Date.now();
    if (now - lastChimeAt < CHIME_DEBOUNCE_MS) return;
    lastChimeAt = now;

    const AudioCtx: typeof AudioContext =
      (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(880, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(660, ctx.currentTime + 0.12);
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.2);
    o.onended = () => ctx.close().catch(() => {});
  } catch {}
}

export function useUnreadIndicator() {
  const countRef = useRef(0);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const counted = new Set<string>();

    function bump(what?: string) {
      const focused = document.visibilityState === "visible" && document.hasFocus();
      if (!focused && what) {
        if (counted.has(what)) return;
        counted.add(what);
      }
      playChime();
      if (focused) return;
      countRef.current += 1;
      setTitle(countRef.current);
      setFavicon(FAVICON_DOT);
    }

    function clear() {
      counted.clear();
      if (countRef.current === 0) return;
      countRef.current = 0;
      setTitle(0);
      setFavicon(FAVICON_DEFAULT);
    }

    function onVisibility() {
      if (document.visibilityState === "visible") clear();
    }

    function onFocus() {
      clear();
    }

    function onTick(e: Event) {
      bump(String((e as CustomEvent).detail || ""));
    }

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    window.addEventListener("weered:unread-tick", onTick);

    function onSwMessage(e: MessageEvent) {
      if (e?.data?.type !== "weered:push-suppressed") return;
      // The page's own connection has already said these.
      if (/^(dm|notif):/.test(String(e.data.data?.tag || ""))) return;
      bump();
    }
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", onSwMessage);
    }

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("weered:unread-tick", onTick);
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("message", onSwMessage);
      }
    };
  }, []);
}
