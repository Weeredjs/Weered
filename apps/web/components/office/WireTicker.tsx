"use client";

// The wire as a ticker (James 2026-11-30: "Vibrant, dynamic... News"): the
// trade press headlines moving through the floor's tab row, on every floor of
// the building. Each one opens the publisher's own page. It stops under the
// pointer or the keyboard, and stands still for anyone who asked for less
// motion. Beside it, the count the whole trade is watching: days to January 1.

import React from "react";
import { useMinute, useWire } from "./useOffice";
import { ago, daysToJanuary, loadWire } from "@/lib/officeWire";

/** Seconds a headline takes to cross: long enough to read, never a crawl. */
const SECONDS_EACH = 9;
const MAX = 14;

/** A floor's own wire (its trade's press), read every five minutes. */
function useFloorWire(floor: string) {
  const [wire, setWire] = React.useState<Awaited<ReturnType<typeof loadWire>>>(null);
  React.useEffect(() => {
    let off = false;
    const read = () => void loadWire(floor).then((w) => !off && w && setWire(w));
    read();
    const t = setInterval(read, 5 * 60_000);
    return () => {
      off = true;
      clearInterval(t);
    };
  }, [floor]);
  return wire;
}

export default function WireTicker({ floor = "" }: { floor?: string }) {
  const building = useWire();
  const own = useFloorWire(floor);
  const wire = floor ? own : building;
  const now = useMinute();
  const items = (wire?.items || []).slice(0, MAX);
  if (!items.length) return null;
  const days = daysToJanuary(new Date(now));

  const run = (copy: number) =>
    items.map((i) => (
      <React.Fragment key={`${copy}:${i.url}`}>
        <a
          className="ofc-ticker-item"
          href={i.url}
          target="_blank"
          rel="noopener noreferrer"
          // The second copy only makes the loop seamless: one is enough to tab through.
          tabIndex={copy ? -1 : 0}
          aria-hidden={copy ? true : undefined}
          title={`${i.source}: ${i.title}`}
        >
          <span className="ofc-ticker-src">{i.source}</span>
          <span>{i.title}</span>
          <span className="ofc-ticker-age">{ago(i.date, now)}</span>
        </a>
        <span className="ofc-ticker-sep" aria-hidden />
      </React.Fragment>
    ));

  return (
    <div className="ofc-ticker" role="region" aria-label="The wire: trade press headlines">
      <span className="ofc-ticker-tag">
        <span className="ofc-live" aria-hidden />
        The wire
      </span>
      <div className="ofc-ticker-view">
        <div
          className="ofc-ticker-track"
          style={{ animationDuration: `${items.length * SECONDS_EACH}s` }}
        >
          {run(0)}
          {run(1)}
        </div>
      </div>
      {(wire as any)?.january !== false && (
        <span className="ofc-ticker-clock" title="Most group plans renew on January 1">
          <b>{days}</b> {days === 1 ? "day" : "days"} to January 1
        </span>
      )}
    </div>
  );
}
