"use client";

// Who Fathom is, when someone presses its name on Reply All. It answers under
// the Operator's id (api lib/fathomAgent.ts), so its name opened the Operator's
// Weered profile (a member's note, 2026-12-16). Two sizes: the small card
// beside a name (components/UserHoverCard.tsx) and the full sheet
// (components/overlays/sheets/ProfileSheet.tsx).
import React from "react";
import { createPortal } from "react-dom";
import { isProHost } from "@/lib/officeFloors";

/** This name is Fathom's: the Operator's id, on Reply All. */
export const isFathomName = (userId: unknown) => userId === "operator" && isProHost();

const MUTED = "rgba(226,234,244,.78)";

function Words() {
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <img
          src="/brand/replyall/fathom.png"
          alt=""
          width={44}
          height={44}
          style={{ borderRadius: 12, flexShrink: 0 }}
        />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 800, color: "#EEF3F9" }}>Fathom</div>
          <div style={{ fontSize: 12.5, color: "#F6C36A" }}>The analyst on Reply All. An AI.</div>
        </div>
      </div>
      <p style={{ margin: "12px 0 0", fontSize: 13, lineHeight: 1.5, color: MUTED }}>
        Ask it anything about group benefits: start a message in the chat with <b>@fathom</b>. It
        reads that message and nothing else in the room, and everyone there sees the answer.
      </p>
    </>
  );
}

export function FathomSheet() {
  return (
    <div style={{ padding: 16 }}>
      <Words />
      <p style={{ margin: "12px 0 0", fontSize: 13, lineHeight: 1.5, color: MUTED }}>
        The full Fathom reads group renewals for brokers.{" "}
        <a
          href="https://fathom.scotiablue.com"
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: "#F6C36A" }}
        >
          See Fathom
        </a>
      </p>
    </div>
  );
}

export default function FathomCard({
  position,
  onMouseEnter,
  onMouseLeave,
}: {
  position: { x: number; y: number };
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}) {
  const W = 280;
  // Beside the name, and whole on the screen: a phone has no room beside it.
  const left = Math.max(12, Math.min(position.x, window.innerWidth - W - 12));
  const top = Math.max(12, Math.min(position.y, window.innerHeight - 250));
  return createPortal(
    <div
      role="dialog"
      aria-label="Fathom"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      style={{
        position: "fixed",
        left,
        top,
        width: W,
        padding: 14,
        borderRadius: 14,
        background: "#0E2340",
        border: "1px solid rgba(239,159,39,.45)",
        boxShadow: "0 16px 48px rgba(0,0,0,.6)",
        zIndex: 99999,
      }}
    >
      <Words />
    </div>,
    document.body,
  );
}
