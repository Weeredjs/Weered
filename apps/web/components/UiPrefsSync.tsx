"use client";

// Lays the account's UI prefs (theme, colourway, corners, sidebar) over this
// browser's, once per session and account, and again on coming back to the page
// after a while: a phone's app stays open for days, and a look picked on the
// computer never reached it (James 2026-12-24). See lib/uiPrefs.ts.
import { useEffect } from "react";
import { pullUiPrefs } from "../lib/uiPrefs";

const PULLED = "weered:ui-prefs:pulled";
/** Coming back sooner than this asks nothing. */
export const AGAIN_MS = 60_000;

const signedIn = (): string | null => {
  try {
    return JSON.parse(localStorage.getItem("weered_user") || "null")?.id || null;
  } catch {
    return null;
  }
};

export default function UiPrefsSync() {
  useEffect(() => {
    let last = Date.now();
    const back = () => {
      if (document.hidden || Date.now() - last < AGAIN_MS || !signedIn()) return;
      // A look being tried on in Design isn't saved yet: leave it on.
      if (document.documentElement.hasAttribute("data-weered-shell-design")) return;
      last = Date.now();
      void pullUiPrefs({ ifChanged: true });
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);

  useEffect(() => {
    try {
      const id = signedIn();
      // Another account signing in during the session is pulled for too.
      if (!id || sessionStorage.getItem(PULLED) === id) return;
      sessionStorage.setItem(PULLED, id);
    } catch {
      return;
    }
    void pullUiPrefs();
  }, []);
  return null;
}
