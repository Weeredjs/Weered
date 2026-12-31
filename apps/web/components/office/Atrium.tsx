"use client";

// The landing floor's board: what the Commons shows between its rooms and its
// chat. The day's news, with the insurers' sign-in pages, the renewal tools and
// the building a button each under it; or the building or all four at once, for
// whoever picks that (lib/officeLayout.ts). On a screen too narrow for three
// columns those boards open one panel at a time from a row of doors over the
// rooms; the news stays on the page.

import React, { useCallback, useEffect, useState } from "react";
import NewsFeed from "./feed/NewsFeed";
import WireBoard from "./WireBoard";
import BuildingView from "./BuildingView";
import CarrierDesk from "./CarrierDesk";
import RenewalTools from "./RenewalTools";
import Sheet from "../Sheet";
import { LAYOUT_CHANGED, myLayout } from "@/lib/officeLayout";

export type BoardPanel = "wire" | "building" | "desk" | "tools";

function useMyLayout(): string {
  const [layout, setLayout] = useState(myLayout);
  useEffect(() => {
    const read = () => setLayout(myLayout());
    window.addEventListener(LAYOUT_CHANGED, read);
    return () => window.removeEventListener(LAYOUT_CHANGED, read);
  }, []);
  return layout;
}

export function Board() {
  if (useMyLayout() === "feed")
    return (
      <div className="ofc-front">
        <NewsFeed />
        <BoardDoors className="ofc-front-doors" but="wire" />
      </div>
    );
  return (
    <div className="ofc-board">
      <BuildingView className="ofc-area-building" />
      <WireBoard className="ofc-area-wire" />
      <CarrierDesk className="ofc-area-desk" />
      <RenewalTools className="ofc-area-tools" />
      <BoardDoors className="ofc-area-doors" but="building" />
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

/** The board as a row of doors: over the rooms on screens too narrow to show
 *  it whole, and under the news or the building for the panels that one
 *  stands in for. */
export function BoardDoors({ className = "", but }: { className?: string; but?: BoardPanel }) {
  const [open, setOpen] = useState<BoardPanel | null>(null);
  const close = useCallback(() => setOpen(null), []);

  return (
    <>
      <div className={`ofc-doors ${className}`}>
        {DOORS.filter((d) => d.id !== but).map((d) => (
          <button
            key={d.id}
            type="button"
            className="ofc-door"
            data-door={d.id}
            onClick={() => setOpen(d.id)}
          >
            {ICON[d.id]}
            {d.label}
          </button>
        ))}
      </div>
      {open && (
        <Sheet
          label={DOORS.find((d) => d.id === open)?.label || ""}
          className={open === "wire" ? "is-news" : open === "building" ? "is-building" : ""}
          onClose={close}
        >
          {open === "wire" && <NewsFeed />}
          {open === "building" && <BuildingView whole />}
          {open === "desk" && <CarrierDesk />}
          {open === "tools" && <RenewalTools />}
        </Sheet>
      )}
    </>
  );
}
