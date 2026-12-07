"use client";

// The room's Browser tab: one web page on the room's screen. Most big sites
// (Google, banks, carriers, LinkedIn) refuse to be shown inside another site,
// and a refused frame is a blank or an error page (James 2026-12-07: "Can any
// sites even show up in the browser?"). So the tab asks first, the same check
// the Webpage block uses (GET /embed/check, private addresses refused, cached a
// day): allowed → the live page; refused → a plain card that says so, with the
// site opened in a tab or shared to the room by screen.
import React, { useEffect, useState } from "react";
import { check, type Check } from "../WebpageEmbed";
import { safeImgSrc, safeUrl } from "@/lib/safeUrl";

// Known to refuse, so nobody waits on the check for them.
const REFUSES = [
  "espn.com",
  "nfl.com",
  "nba.com",
  "twitter.com",
  "x.com",
  "facebook.com",
  "instagram.com",
  "tiktok.com",
  "reddit.com",
  "linkedin.com",
  "nytimes.com",
  "wsj.com",
  "bloomberg.com",
  "google.com",
];

function hostOf(u: string): string {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export default function BrowserFrame({ url, embedUrl }: { url: string; embedUrl: string }) {
  const [res, setRes] = useState<Check | null>(null);
  const host = hostOf(embedUrl);
  const known = REFUSES.some((d) => host === d || host.endsWith(`.${d}`));
  const https = /^https:\/\//i.test(embedUrl);
  useEffect(() => {
    setRes(null);
    if (!https || known) return;
    let alive = true;
    void check(embedUrl).then((r) => alive && setRes(r));
    return () => {
      alive = false;
    };
  }, [embedUrl, https, known]);

  const refused =
    known || !https || (res && (!res.ok || !res.frameable) && !(res.ok && res.embedUrl));
  if (refused)
    return (
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 14,
          background: "rgba(0,0,0,0.3)",
          padding: 32,
          textAlign: "center",
        }}
      >
        <div style={{ fontSize: 15, fontWeight: 700, color: "rgba(226,232,240,0.85)" }}>
          {res && !res.ok ? "This site couldn't be reached" : "This site won't open inside a room"}
        </div>
        <div
          style={{
            fontSize: 12,
            color: "rgba(148,163,184,0.6)",
            maxWidth: 360,
            wordBreak: "break-all",
          }}
        >
          {url}
        </div>
        <button
          onClick={() => window.open(safeUrl(url), "_blank", "noopener")}
          style={{
            marginTop: 6,
            padding: "10px 24px",
            borderRadius: 8,
            background: "color-mix(in srgb, var(--weered-room-accent, #7c3aed) 30%, transparent)",
            border:
              "1px solid color-mix(in srgb, var(--weered-room-accent, #7c3aed) 50%, transparent)",
            color: "color-mix(in srgb, var(--weered-room-accent-2, #a78bfa) 95%, transparent)",
            fontSize: 13,
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          Open it in a new tab
        </button>
        <div style={{ fontSize: 12, color: "rgba(148,163,184,0.55)", maxWidth: 360 }}>
          To show it to everyone here, share your screen.
        </div>
      </div>
    );
  if (!res)
    return (
      <div
        style={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 12,
          color: "rgba(148,163,184,0.6)",
        }}
      >
        Checking the site…
      </div>
    );
  const src = (res.ok && res.embedUrl) || embedUrl;
  return (
    <iframe
      key={src}
      src={safeImgSrc(src) || "about:blank"}
      style={{ flex: 1, border: "none", display: "block", width: "100%", background: "#fff" }}
      sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation"
      title="Browser"
    />
  );
}
