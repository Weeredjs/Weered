"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { askApp, inApp, onPhone } from "@/lib/phoneApp";
import { weeredToast } from "@/lib/toast";
import { followDockLink, readDockLink } from "@/lib/dockLink";
import { closeTopWindow } from "@/lib/backButton";
import { useVoice } from "./VoiceContext";
import { useWeered } from "./WeeredProvider";
import { useOverlay } from "./overlays/OverlayProvider";

// In Weered's phone app (lib/phoneApp.ts): tells the phone when a call is on,
// so it goes on with the screen off or another app in front, and lets the
// phone's own "Leave" button end it. A tapped alert or link turns the page
// here, without a fresh load that would drop the call. In a phone's browser it
// only says when the page is put away; on a computer it does nothing.
export default function PhoneApp() {
  const { connState, tiles, muted, disconnect } = useVoice();
  const { wsReady, sendRaw } = useWeered();
  const { clearSheets } = useOverlay();
  const router = useRouter();
  const on = connState === "connected";
  const video = on && tiles.some((t) => t.hasVideo || t.hasScreenShare);

  useEffect(() => {
    if (!inApp()) return;
    document.documentElement.setAttribute("data-phone-app", "1");
    const open = (e: Event) => {
      const to = new URL(String((e as CustomEvent).detail), window.location.origin);
      // The way back from signing in is a fresh start (app/auth/app).
      if (to.origin !== window.location.origin || to.pathname === "/auth/app") return;
      e.preventDefault();
      clearSheets(); // Settings, or a profile, was still in front of it
      window.dispatchEvent(new Event("weered:menu:close"));
      // The conversation opens over whatever is on screen: a call stays put.
      if (readDockLink(to.search)) void followDockLink(to.search);
      else router.push(to.pathname + to.search + to.hash);
    };
    const saved = (e: Event) => {
      const { name, ok } = (e as CustomEvent).detail || {};
      if (ok) weeredToast.success(`Saved to your phone's Downloads: ${name}`);
      else weeredToast.error("That file couldn't be saved on this phone.");
    };
    // Back closes what's open over the page; the app goes back itself if nothing is.
    const back = (e: Event) => {
      e.preventDefault();
      void closeTopWindow().then((done) => askApp("back", { done }));
    };
    window.addEventListener("weeredapp:back", back);
    window.addEventListener("weeredapp:open", open);
    window.addEventListener("weeredapp:saved", saved);
    return () => {
      window.removeEventListener("weeredapp:back", back);
      window.removeEventListener("weeredapp:open", open);
      window.removeEventListener("weeredapp:saved", saved);
    };
  }, [router, clearSheets]);

  // Put away, it's nobody looking: alerts go to the phone again, though the
  // line is still up (the API's isLooking). A new line starts as looking.
  useEffect(() => {
    if (!wsReady || !onPhone()) return;
    const say = () => sendRaw({ type: "page:away", away: document.hidden });
    if (document.hidden) say();
    document.addEventListener("visibilitychange", say);
    return () => document.removeEventListener("visibilitychange", say);
  }, [wsReady, sendRaw]);

  useEffect(() => {
    if (!on || !inApp()) return;
    void askApp("call", { on: true, video });
    // Again when the microphone comes on: the phone may have only just allowed it.
  }, [on, video, muted]);

  useEffect(() => {
    if (!on || !inApp()) return;
    window.addEventListener("weeredapp:leave-call", disconnect);
    return () => {
      window.removeEventListener("weeredapp:leave-call", disconnect);
      void askApp("call", { on: false });
    };
  }, [on, disconnect]);

  return null;
}
