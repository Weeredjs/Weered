"use client";

import { useEffect, useState } from "react";
import { isOwnPicture, pictureHost } from "./chat/chatShared";

const BIG_HOSTS =
  /(^|\.)(ytimg\.com|youtube\.com|twimg\.com|redd\.it|redditmedia\.com|jtvnw\.net|steamstatic\.com|wikimedia\.org|githubassets\.com|discordapp\.(com|net)|scdn\.co|vimeocdn\.com|cbc\.ca)$/i;
const API = process.env.NEXT_PUBLIC_API_BASE || "http://127.0.0.1:4000";

/** The page's own picture. Straight away from here or a big site's own host;
 *  from anywhere else when the reader asks, as a picture in the message is
 *  (chatShared.tsx isOwnPicture): whoever posted the link could run that server
 *  and would learn who read the message (hardening 2026-12-22). */
function PreviewPicture({ src, title }: { src: string; title: string }) {
  const [asked, setAsked] = useState(false);
  if (!asked && !isOwnPicture(src) && !BIG_HOSTS.test(pictureHost(src)))
    return (
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setAsked(true);
        }}
        style={{
          margin: "8px 10px 0",
          padding: "5px 9px",
          borderRadius: 8,
          border: "1px solid rgba(255,255,255,.14)",
          background: "rgba(255,255,255,.05)",
          color: "rgba(243,244,246,.8)",
          fontSize: 11,
          fontFamily: "inherit",
          cursor: "pointer",
        }}
      >
        Show picture from {pictureHost(src)}
      </button>
    );
  return (
    <img
      src={src}
      alt={title || "Link preview"}
      referrerPolicy="no-referrer"
      style={{ width: "100%", height: 140, objectFit: "cover", display: "block" }}
      onError={(e) => (e.currentTarget.style.display = "none")}
    />
  );
}

export default function LinkPreviewCard({ url }: { url: string }) {
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    let cancelled = false;
    fetch(`${API}/unfurl?url=${encodeURIComponent(url)}`)
      .then((r) => r.json())
      .then((j) => {
        if (!cancelled && j.ok && (j.title || j.description)) setData(j);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [url]);

  if (!data) return null;

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      style={{ textDecoration: "none", display: "block", marginTop: 6 }}
    >
      <div
        style={{
          borderRadius: 8,
          border: "1px solid rgba(255,255,255,.08)",
          background: "rgba(255,255,255,.03)",
          overflow: "hidden",
          maxWidth: 320,
          transition: "border-color .15s",
        }}
        onMouseEnter={(e) => (e.currentTarget.style.borderColor = "rgba(124,58,237,.3)")}
        onMouseLeave={(e) => (e.currentTarget.style.borderColor = "rgba(255,255,255,.08)")}
      >
        {data.image && <PreviewPicture src={String(data.image)} title={String(data.title || "")} />}
        <div style={{ padding: "8px 10px" }}>
          {data.siteName && (
            <div
              style={{
                fontSize: 9,
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: ".5px",
                color: "rgba(124,58,237,.6)",
                marginBottom: 3,
              }}
            >
              {data.siteName}
            </div>
          )}
          {data.title && (
            <div
              style={
                {
                  fontSize: 12,
                  fontWeight: 600,
                  color: "rgba(243,244,246,.9)",
                  lineHeight: 1.3,
                  marginBottom: 3,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  display: "-webkit-box",
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: "vertical",
                } as any
              }
            >
              {data.title}
            </div>
          )}
          {data.description && (
            <div
              style={
                {
                  fontSize: 11,
                  color: "rgba(148,163,184,.6)",
                  lineHeight: 1.4,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  display: "-webkit-box",
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: "vertical",
                } as any
              }
            >
              {data.description}
            </div>
          )}
        </div>
      </div>
    </a>
  );
}
