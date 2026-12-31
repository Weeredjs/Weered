"use client";

import { useEffect, useState } from "react";
import { inApp, openAppLink, readReturn, takeSignInSecret } from "@/lib/phoneApp";
import { takeAfterAuth } from "@/lib/afterAuth";

// Between the phone's browser and Weered's phone app, after signing in with
// Google or Discord (lib/phoneApp.ts). In the browser it hands the person back
// to the app; in the app it trades the code for the session.
const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

async function finish(code: string): Promise<string> {
  const verifier = takeSignInSecret();
  if (!verifier) return "/login?error=oauth_state";
  try {
    const r = await fetch(`${API}/auth/app-session`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, verifier }),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.user) return `/login?error=${j?.error || "oauth_failed"}`;
    localStorage.setItem("weered_user", JSON.stringify(j.user));
    return j.isNew ? "/onboarding?new=1" : takeAfterAuth("/home");
  } catch {
    return "/login?error=oauth_failed";
  }
}

export default function BackToAppPage() {
  const [link, setLink] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const back = readReturn(window.location.hash);
    // Out of the address and the history as soon as it's read.
    window.history.replaceState(null, "", window.location.pathname);
    if (inApp()) {
      // A fresh load each time, so everything on the page is theirs.
      if (!back) window.location.replace("/login");
      else if ("code" in back) void finish(back.code).then((to) => window.location.replace(to));
      else
        window.location.replace(
          `/login?error=${back.error}${back.appeal ? `#appeal=${back.appeal}` : ""}`,
        );
      return;
    }
    if (!back) return setFailed(true);
    setFailed("error" in back);
    const to = openAppLink(back);
    setLink(to);
    window.location.href = to;
  }, []);

  return (
    <div
      style={{
        minHeight: "var(--weered-page-h, 100vh)",
        background: "#080810",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 18,
        padding: 24,
        textAlign: "center",
        color: "rgba(243,244,246,.92)",
      }}
    >
      <div role="status" style={{ fontSize: 16, fontWeight: 700 }}>
        {!link && !failed
          ? "Signing you in..."
          : failed
            ? "That sign-in didn't finish."
            : "You're signed in."}
      </div>
      {link && (
        <a
          href={link}
          style={{
            padding: "13px 28px",
            borderRadius: 10,
            background: "#5800E5",
            color: "#fff",
            fontSize: 16,
            fontWeight: 700,
            textDecoration: "none",
          }}
        >
          Back to the Weered app
        </a>
      )}
      {!link && failed && (
        <div style={{ fontSize: 14, opacity: 0.7 }}>Open the Weered app and try again.</div>
      )}
    </div>
  );
}
