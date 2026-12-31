// Line icons for Reply All's own pages (app/net), drawn here: no icon set and
// no picture from anyone else. Features, About and Pricing share them.
import React from "react";

export type Icon =
  | "broker"
  | "shield"
  | "check"
  | "commons"
  | "rooms"
  | "floor"
  | "office"
  | "wire"
  | "pass"
  | "math"
  | "forum"
  | "card"
  | "look"
  | "weather"
  | "people";

/** Line icons, drawn here (no icon set, no picture from anyone else). */
export default function Glyph({ i, className = "" }: { i: Icon; className?: string }) {
  const d: Record<Icon, React.ReactNode> = {
    commons: <path d="M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6" />,
    rooms: (
      <>
        <rect x="3" y="6" width="13" height="12" rx="2" />
        <path d="M16 10l5-3v10l-5-3" />
      </>
    ),
    floor: (
      <>
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M8 7h3M13 7h3M8 11h3M13 11h3M10 21v-4h4v4" />
      </>
    ),
    office: (
      <>
        <path d="M4 20V6a2 2 0 012-2h12a2 2 0 012 2v14" />
        <path d="M3 20h18M14 12h.01" />
      </>
    ),
    wire: <path d="M4 18c3-6 5-6 8 0s5 6 8 0M4 10c3-6 5-6 8 0s5 6 8 0" />,
    pass: (
      <>
        <rect x="3" y="6" width="18" height="12" rx="2" />
        <path d="M8 6v12M12 10h5M12 14h3" />
      </>
    ),
    math: (
      <>
        <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
      </>
    ),
    forum: <path d="M4 5h16v10H9l-5 4zM8 9h8M8 12h5" />,
    card: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <circle cx="9" cy="11" r="2.5" />
        <path d="M6 16c1-2 5-2 6 0M15 10h3M15 13h3" />
      </>
    ),
    look: (
      <>
        <circle cx="12" cy="12" r="8" />
        <path d="M12 4a8 8 0 000 16c1 0 1.5-1 1-2s0-2 1.5-2H17a3 3 0 003-3" />
        <circle cx="8.5" cy="10" r="1" />
        <circle cx="12" cy="7.5" r="1" />
      </>
    ),
    weather: (
      <path d="M7 17h10a4 4 0 00.5-8A6 6 0 006 10a3.5 3.5 0 001 7zM8 20l-1 2M12 20l-1 2M16 20l-1 2" />
    ),
    broker: (
      <>
        <rect x="3" y="7" width="18" height="13" rx="2" />
        <path d="M9 7V5a2 2 0 012-2h2a2 2 0 012 2v2M3 12h18" />
      </>
    ),
    shield: <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />,
    check: <path d="M5 12l4 4 10-10" />,
    people: (
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3 20c1-4 11-4 12 0M16 5a3 3 0 010 6M18 15c2 1 3 3 3 5" />
      </>
    ),
  };
  return (
    <svg
      className={`ft-ico${className ? ` ${className}` : ""}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {d[i]}
    </svg>
  );
}
