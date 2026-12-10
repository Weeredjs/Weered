"use client";

// The insurer desk (James 2026-11-30: "insurer login access"): every group
// insurer's own sign-in pages in one place, for people who are in and out of
// them all day. A link each for advisors, plan administrators and members
// where the insurer has one. Each opens the insurer's own site in a new tab;
// this office sees nothing typed there. A star keeps the ones you use on top
// (kept in this browser only).

import React, { useEffect, useMemo, useState } from "react";
import { findCarriers } from "@/lib/officeCarriers";

const PINS_KEY = "office:desk:pins";
// public/brand/carriers/<id>.png, each the icon the insurer's own site serves
// (fetched 2026-12-10); where each came from is in SOURCES.txt there.
const LOGOS = new Set([
  "bbd",
  "beneva",
  "canada-life",
  "chambers",
  "cooperators",
  "desjardins",
  "empire",
  "equitable",
  "greenshield",
  "ia",
  "manulife",
  "medavie",
  "rbc",
  "sun-life",
]);

function readPins(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(PINS_KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 40) : [];
  } catch {
    return [];
  }
}

const STAR = (
  <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden>
    <polygon
      points="12 2.8 14.8 8.7 21.2 9.5 16.5 13.9 17.7 20.3 12 17.2 6.3 20.3 7.5 13.9 2.8 9.5 9.2 8.7"
      fill="currentColor"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinejoin="round"
    />
  </svg>
);

export default function CarrierDesk({ className = "" }: { className?: string }) {
  const [q, setQ] = useState("");
  const [pins, setPins] = useState<string[]>([]);
  useEffect(() => setPins(readPins()), []);

  const toggle = (id: string) =>
    setPins((p) => {
      const next = p.includes(id) ? p.filter((x) => x !== id) : [...p, id];
      try {
        localStorage.setItem(PINS_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });

  const shown = useMemo(() => findCarriers(q, pins), [q, pins]);

  return (
    <section className={`ofc-card ${className}`} aria-label="Insurer desk">
      <div className="ofc-head">
        <span className="ofc-title">Insurer desk</span>
        <span className="ofc-kicker">Sign-in pages</span>
      </div>
      <div className="ofc-body is-fill">
        <input
          className="ofc-search"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Find an insurer"
          aria-label="Find an insurer"
        />
        <div className="ofc-desk">
          {shown.map((c) => {
            const pinned = pins.includes(c.id);
            return (
              <div key={c.id} className="ofc-carrier">
                {/* The insurer's own site icon, from its own domain (James
                    2026-12-10: "Carrier logos"); its initials if none. */}
                <span className={`ofc-plate${LOGOS.has(c.id) ? " has-logo" : ""}`} aria-hidden>
                  {LOGOS.has(c.id) ? <img src={`/brand/carriers/${c.id}.png`} alt="" /> : c.mark}
                </span>
                <div className="ofc-carrier-main">
                  <a
                    className="ofc-carrier-name"
                    href={c.hub}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`${c.name}: its own sign-in page`}
                  >
                    {c.name}
                  </a>
                  <div className="ofc-carrier-doors">
                    {c.doors.map((d) => (
                      <a
                        key={d.label}
                        className="ofc-carrier-door"
                        href={d.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {d.label}
                      </a>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  className={`ofc-pin${pinned ? " is-on" : ""}`}
                  aria-pressed={pinned}
                  aria-label={pinned ? `Unpin ${c.name}` : `Keep ${c.name} on top`}
                  title={pinned ? "Unpin" : "Keep on top"}
                  onClick={() => toggle(c.id)}
                >
                  {STAR}
                </button>
              </div>
            );
          })}
          {!shown.length && <div className="ofc-empty">No insurer by that name here yet.</div>}
        </div>
      </div>
      <div className="ofc-foot">
        Each link opens the insurer&apos;s own site in a new tab. Nothing you type there passes
        through here.
      </div>
    </section>
  );
}
