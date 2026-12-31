"use client";

// Alerts on this browser: messages, mentions and invitations, shown by the
// computer or phone when no Weered page is open (lib/pushHere.ts). The one
// switch in Notifications; the four that were here before it did nothing.
import React, { useEffect, useState } from "react";
import { alertsAllowed, pushState, turnOffPush, turnOnPush } from "@/lib/pushHere";
import { askApp, inApp } from "@/lib/phoneApp";

type State = "checking" | "on" | "off" | "blocked" | "unsupported";

const WORDS: Record<State, string> = {
  checking: "",
  on: "On. Direct messages and other news for you show up here when the site isn't open.",
  off: "Off. Nothing reaches you here unless the site is open.",
  blocked:
    "Your browser is blocking alerts from this site. Allow them in the browser's settings for this page, then come back.",
  unsupported:
    "This browser can't show alerts. On an iPhone or iPad, add the site to your Home Screen first and open it from there.",
};

// The phone app's own words (lib/phoneApp.ts).
const APP_WORDS: Record<State, string> = {
  checking: "",
  on: "On. Direct messages and other news for you show up on this phone when the app isn't open.",
  off: "Off. Nothing reaches you unless the app is open.",
  blocked: "Your phone is blocking Weered's alerts. Allow them in the phone's settings.",
  unsupported: "The app couldn't check. Close it, open it again and come back here.",
};

export default function AlertsHere() {
  const [state, setState] = useState<State>("checking");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const app = inApp();
  useEffect(() => {
    const look = () =>
      void pushState()
        .then(setState)
        .catch(() => setState("unsupported"));
    look();
    // Back from the phone's settings page.
    window.addEventListener("weeredapp:resume", look);
    return () => window.removeEventListener("weeredapp:resume", look);
  }, []);

  const flip = async () => {
    setBusy(true);
    setErr("");
    try {
      if (state === "on") await turnOffPush();
      else if (!(await turnOnPush()) && (await alertsAllowed()))
        setErr("That didn't go through. Try again in a moment.");
    } catch {
      setErr("That didn't go through. Try again in a moment.");
    }
    setState(await pushState().catch(() => "unsupported" as const));
    setBusy(false);
  };

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 14,
        padding: "10px 0",
        justifyContent: "space-between",
      }}
    >
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 700 }}>
          {app ? "Alerts on this phone" : "Alerts on this browser"}
        </div>
        <div
          role="status"
          style={{ fontSize: 11.5, lineHeight: 1.45, opacity: 0.65, marginTop: 3 }}
        >
          {err || (app ? APP_WORDS : WORDS)[state]}
        </div>
      </div>
      {(state === "on" || state === "off" || (app && state === "blocked")) && (
        <button
          type="button"
          disabled={busy}
          aria-pressed={state === "blocked" ? undefined : state === "on"}
          onClick={() => void (state === "blocked" ? askApp("settings") : flip())}
          style={{
            flexShrink: 0,
            padding: "7px 14px",
            borderRadius: 8,
            border: "1px solid var(--weered-border, rgba(255,255,255,.16))",
            background: "transparent",
            color: "inherit",
            fontSize: 12,
            fontWeight: 800,
            fontFamily: "inherit",
            cursor: busy ? "default" : "pointer",
            opacity: busy ? 0.5 : 1,
          }}
        >
          {state === "blocked" ? "Open settings" : state === "on" ? "Turn off" : "Turn on"}
        </button>
      )}
    </div>
  );
}
