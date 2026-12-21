"use client";

import React from "react";
import { settingsFetch } from "./SettingsSheet";

// Sign out of every device (James 2026-12-21, after the 12-20 hardening pass).
// Sign out only clears this browser, and an account that signs in with
// Google, LinkedIn or Discord has no password to reset, so a lost phone or a
// stolen sign-in stayed in. This ends every session on the account, this one
// included (api routes/auth.ts /auth/logout-everywhere). Settings is shared
// by Weered and Reply All, so it's on both.

const API = (process.env.NEXT_PUBLIC_API_BASE as string) || "https://api.weered.ca";

const btn: React.CSSProperties = {
  padding: "7px 14px",
  borderRadius: 8,
  border: "1px solid var(--weered-border, rgba(255,255,255,.16))",
  background: "transparent",
  color: "var(--weered-text, rgba(243,244,246,.92))",
  fontSize: 12,
  fontWeight: 800,
  fontFamily: "inherit",
  cursor: "pointer",
};

export default function SignOutEverywhere() {
  const [asking, setAsking] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");

  async function go() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const r = await settingsFetch(`${API}/auth/logout-everywhere`, { method: "POST" });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ok) throw new Error();
      try {
        localStorage.removeItem("weered_user");
        localStorage.removeItem("weered_token");
        localStorage.removeItem("weered:role");
      } catch {}
      window.location.assign("/");
    } catch {
      setBusy(false);
      setError("That didn't go through. Try again in a moment.");
    }
  }

  return (
    <div
      data-testid="signout-everywhere"
      style={{
        marginTop: 18,
        borderRadius: 10,
        border: "1px solid var(--weered-border, rgba(255,255,255,.10))",
        padding: 14,
      }}
    >
      <div
        style={{
          fontSize: 11,
          fontWeight: 800,
          letterSpacing: "0.10em",
          textTransform: "uppercase",
          color: "var(--weered-muted, rgba(148,163,184,.85))",
          marginBottom: 8,
        }}
      >
        Sign out of every device
      </div>
      <div
        style={{
          fontSize: 12,
          color: "var(--weered-muted, rgba(148,163,184,.72))",
          marginBottom: 10,
          lineHeight: 1.5,
        }}
      >
        Ends every session on this account: phones, other computers, the app, and this browser too.
        Use it if you lost a device or think someone else is signed in as you. You can sign straight
        back in.
      </div>
      {!asking ? (
        <button type="button" style={btn} onClick={() => setAsking(true)}>
          Sign out everywhere
        </button>
      ) : (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <span style={{ fontSize: 12, fontWeight: 700 }}>
            Sign out of every device, this one too?
          </span>
          <button type="button" style={btn} onClick={go} disabled={busy}>
            {busy ? "Signing out…" : "Yes, sign out everywhere"}
          </button>
          <button
            type="button"
            style={{ ...btn, border: "1px solid transparent" }}
            onClick={() => setAsking(false)}
            disabled={busy}
          >
            Cancel
          </button>
        </div>
      )}
      {error && (
        <div role="alert" style={{ marginTop: 8, fontSize: 12, color: "rgba(252,165,165,.9)" }}>
          {error}
        </div>
      )}
    </div>
  );
}
