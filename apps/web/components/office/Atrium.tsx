"use client";

// The landing floor's board (James 2026-11-30: "build the landing area into
// something as similar and engaging as Weered, but for insurance"): what the
// Commons shows between its rooms and its chat. The wire across the top, and
// under it the building as it is right now, the insurers' sign-in pages and
// the renewal tools. On a screen too narrow for three columns the same four
// panels open one at a time from a row of doors by the front desk.

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import WireBoard from "./WireBoard";
import BuildingView from "./BuildingView";
import CarrierDesk from "./CarrierDesk";
import RenewalTools from "./RenewalTools";

export type BoardPanel = "wire" | "building" | "desk" | "tools";

export function Board() {
  return (
    <div className="ofc-board">
      <BuildingView className="ofc-area-building" />
      <WireBoard className="ofc-area-wire" />
      <CarrierDesk className="ofc-area-desk" />
      <RenewalTools className="ofc-area-tools" />
    </div>
  );
}

const ICON: Record<BoardPanel, React.ReactNode> = {
  wire: (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <path d="M4 6h16M4 11h16M4 16h10" />
    </svg>
  ),
  building: (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    >
      <path d="M5 21V5l7-2 7 2v16M3 21h18M9 9h1.5M13.5 9H15M9 13h1.5M13.5 13H15M10.5 21v-4h3v4" />
    </svg>
  ),
  desk: (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <path d="M14 4h5v16h-5M10 12h9M10 12l3.5-3.5M10 12l3.5 3.5M5 4v16" />
    </svg>
  ),
  tools: (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <path d="M4 18a8 8 0 0 1 16 0M12 18l4-6" />
    </svg>
  ),
};

const DOORS: { id: BoardPanel; label: string }[] = [
  { id: "wire", label: "News" },
  { id: "desk", label: "Insurer sign-ins" },
  { id: "tools", label: "Renewal math" },
  { id: "building", label: "The building" },
];

/** The board as a row of doors, for screens too narrow to show it whole. */
export function BoardDoors() {
  const [open, setOpen] = useState<BoardPanel | null>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <div className="ofc-doors">
        {DOORS.map((d) => (
          <button key={d.id} type="button" className="ofc-door" onClick={() => setOpen(d.id)}>
            {ICON[d.id]}
            {d.label}
          </button>
        ))}
      </div>
      {open &&
        createPortal(
          <div
            className="ofc-sheet-back"
            role="dialog"
            aria-modal="true"
            aria-label={DOORS.find((d) => d.id === open)?.label}
            onClick={() => setOpen(null)}
          >
            <div
              className="ofc-sheet"
              style={{ position: "relative" }}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="ofc-sheet-close"
                aria-label="Close"
                onClick={() => setOpen(null)}
              >
                ×
              </button>
              {open === "wire" && <WireBoard />}
              {open === "building" && <BuildingView />}
              {open === "desk" && <CarrierDesk />}
              {open === "tools" && <RenewalTools />}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
