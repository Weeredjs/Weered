"use client";

// A floor's front desk (James 2026-11-29): on the office's own host, the top
// of a floor's room list. The floor's concierge (the lobby's own host, Admin →
// Host) welcomes the visitor by name and says what the rooms are for, and the
// building directory is one press away. It says, posts and asks nothing else:
// no model is called and nothing lands in the chat.

import React, { useEffect, useState } from "react";
import { FloorMark, OPEN_DIRECTORY } from "./OfficeDirectory";
import {
  conciergeLine,
  floorKind,
  loadFloors,
  visitorName,
  type OfficeFloor,
} from "@/lib/officeFloors";

export default function FrontDesk({ lobbyId }: { lobbyId: string }) {
  const [floor, setFloor] = useState<OfficeFloor | null>(null);
  const [name, setName] = useState("");

  useEffect(() => {
    setName(visitorName());
    loadFloors().then((all) => setFloor(all.find((f) => f.id === lobbyId) || null));
  }, [lobbyId]);

  if (!floor) return null;
  const line = conciergeLine(floor, name);
  const accent = floor.accentColor || "#C6A15B";

  return (
    <div
      className="office-frontdesk"
      style={{
        flexShrink: 0,
        borderRadius: 12,
        padding: "12px 14px",
        background: `linear-gradient(135deg, ${accent}14, rgba(255,255,255,.02))`,
        border: `1px solid ${accent}40`,
        display: "flex",
        gap: 12,
        alignItems: "flex-start",
      }}
    >
      <FloorMark floor={floor} size={34} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontSize: 10,
            letterSpacing: ".14em",
            textTransform: "uppercase",
            color: "rgba(163,180,202,.8)",
            marginBottom: 3,
          }}
        >
          {floor.concierge
            ? `${floor.concierge.emoji ? `${floor.concierge.emoji} ` : ""}${floor.concierge.name} · front desk`
            : "Front desk"}
        </div>
        {line ? (
          <div className="office-frontdesk-line" style={{ fontSize: 13, lineHeight: 1.45 }}>
            {line}
          </div>
        ) : (
          <div className="office-frontdesk-line" style={{ fontSize: 13, lineHeight: 1.45 }}>
            Welcome{name ? `, ${name}` : ""}. Pick a room and press Join for voice and video.
          </div>
        )}
        {floor.demo && (
          <div style={{ marginTop: 6, fontSize: 11.5, color: "rgba(217,184,120,.9)" }}>
            {floorKind(floor)}: a made-up firm, to show what a partner's own space looks like.
          </div>
        )}
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent(OPEN_DIRECTORY))}
          style={{
            marginTop: 8,
            padding: "5px 11px",
            borderRadius: 7,
            cursor: "pointer",
            border: "1px solid rgba(198,161,91,.5)",
            background: "rgba(198,161,91,.1)",
            color: "#D9B878",
            fontSize: 12,
            fontWeight: 600,
            fontFamily: "inherit",
          }}
        >
          Building directory
        </button>
      </div>
      <style>{`
        @media (max-width: 1100px) {
          .office-frontdesk { padding: 9px 12px !important; }
          .office-frontdesk-line { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
        }
      `}</style>
    </div>
  );
}
