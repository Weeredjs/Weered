// The top of a page that stands outside the app (Terms, Privacy, Community
// Guidelines, Contact): the logo, and the way back in words. The logo alone was
// the only way back, and it didn't say so (a member's note, 2026-12-16).
import React from "react";

export default function LegalTop({ size = 64, gap = 20 }: { size?: number; gap?: number }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 16,
        marginBottom: gap,
      }}
    >
      <a href="/" aria-label="Weered home" style={{ display: "inline-block" }}>
        <img
          src="/brand/logo/weered-logo-512.png"
          alt="Weered"
          style={{
            width: size,
            height: size,
            filter: "drop-shadow(0 0 18px rgba(88,0,229,0.3))",
          }}
        />
      </a>
      <a
        href="/"
        style={{
          padding: "10px 16px",
          borderRadius: 999,
          border: "1px solid rgba(167,139,250,.45)",
          background: "rgba(124,58,237,.16)",
          color: "#ddd6fe",
          fontSize: 14,
          fontWeight: 600,
          textDecoration: "none",
          whiteSpace: "nowrap",
        }}
      >
        ← Back to Weered
      </a>
    </div>
  );
}
