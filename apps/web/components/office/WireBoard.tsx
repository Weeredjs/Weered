"use client";

// The news board: what the benefits and insurance trade press is running, on
// the landing floor. A lead story that turns over every few seconds, the latest
// headlines beside it, and a row of desks to narrow it. Each story is the
// publisher's: its headline, its own one-line deck and picture from its feed,
// and a link to its page. Nothing is copied here.

import React, { useEffect, useMemo, useState } from "react";
import { useReducedMotion, useWire } from "./useOffice";
import { useMinute } from "@/lib/sharedStore";
import { agoText, WIRE_DESKS, type WireDesk, type WireItem } from "@/lib/officeWire";

const LEADS = 5;
const LIST = 4;
const TURN_MS = 9000;

function Lead({ items, now }: { items: WireItem[]; now: number }) {
  const reduced = useReducedMotion();
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);
  // A picture that won't load gives way to the plate under it.
  const [broken, setBroken] = useState<Record<string, true>>({});
  const n = items.length;

  const first = items[0]?.url;
  useEffect(() => setAt(0), [n, first]);
  useEffect(() => {
    if (n < 2 || held || reduced) return;
    const t = setTimeout(() => setAt((i) => (i + 1) % n), TURN_MS);
    return () => clearTimeout(t);
  }, [at, n, held, reduced]);

  const lead = items[Math.min(at, n - 1)];
  if (!lead) return null;
  return (
    <div
      className="ofc-lead"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <span className="ofc-lead-plate" aria-hidden />
      {items.map((i, k) =>
        i.image && !broken[i.url] ? (
          <img
            key={i.url}
            className={`ofc-lead-img${k === at ? " is-on" : ""}`}
            src={i.image}
            alt=""
            loading={k === 0 ? "eager" : "lazy"}
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setBroken((b) => ({ ...b, [i.url]: true }))}
          />
        ) : null,
      )}
      <span className="ofc-lead-scrim" aria-hidden />
      {n > 1 && (
        <span className="ofc-lead-pips">
          {items.map((i, k) => (
            <button
              key={i.url}
              type="button"
              className={`ofc-pip${k === at ? " is-on" : ""}`}
              aria-label={`Story ${k + 1} of ${n}`}
              onClick={() => setAt(k)}
            />
          ))}
        </span>
      )}
      <a className="ofc-lead-text" href={lead.url} target="_blank" rel="noopener noreferrer">
        <span className="ofc-lead-src">
          {lead.source}
          <i>{agoText(lead.date, now)}</i>
        </span>
        <span className="ofc-lead-title">{lead.title}</span>
        {lead.snippet && <span className="ofc-lead-deck">{lead.snippet}</span>}
      </a>
    </div>
  );
}

export default function WireBoard({ className = "" }: { className?: string }) {
  const wire = useWire();
  const now = useMinute();
  const [desk, setDesk] = useState<WireDesk | "all">("all");

  const items = useMemo(() => {
    const all = wire?.items || [];
    return desk === "all" ? all : all.filter((i) => i.desk === desk);
  }, [wire, desk]);
  // The lead is the newest stories with a picture; with none, the newest.
  const leads = useMemo(() => {
    const pictured = items.filter((i) => i.image).slice(0, LEADS);
    return pictured.length ? pictured : items.slice(0, 1);
  }, [items]);
  const list = useMemo(() => {
    const lead = new Set(leads.map((i) => i.url));
    return items.filter((i) => !lead.has(i.url)).slice(0, LIST);
  }, [items, leads]);
  const desks = useMemo(() => {
    const has = new Set((wire?.items || []).map((i) => i.desk));
    return WIRE_DESKS.filter((d) => d.id === "all" || has.has(d.id as WireDesk));
  }, [wire]);

  return (
    <section className={`ofc-card ${className}`} aria-label="The wire">
      <div className="ofc-head">
        <span className="ofc-live" aria-hidden />
        <span className="ofc-title">The wire</span>
        <span className="ofc-kicker ofc-wide-only">Benefits and insurance, today</span>
        <div className="ofc-head-right">
          <div className="ofc-chips" role="tablist" aria-label="Desk">
            {desks.map((d) => (
              <button
                key={d.id}
                type="button"
                role="tab"
                aria-selected={desk === d.id}
                className={`ofc-chip${desk === d.id ? " is-on" : ""}`}
                onClick={() => setDesk(d.id)}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      {wire === null ? (
        <div className="ofc-body ofc-empty">Reading the wire…</div>
      ) : !items.length ? (
        <div className="ofc-body ofc-empty">Nothing on this desk right now.</div>
      ) : (
        <div className="ofc-wire">
          <Lead items={leads} now={now} />
          <div className="ofc-list">
            {list.map((i) => (
              <a
                key={i.url}
                className="ofc-story"
                href={i.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span className="ofc-story-meta">
                  {i.source}
                  <i>{agoText(i.date, now)}</i>
                </span>
                <span className="ofc-story-title">{i.title}</span>
              </a>
            ))}
            <div className="ofc-list-note">
              From each publisher&apos;s own feed. Every story opens on the publisher&apos;s page.
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
