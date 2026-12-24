"use client";

// Explore's communities: a search box, one chip per kind, and a tile each. It
// was a bare list of names (James 2026-12-24: "That page needs updating. At
// least on mobile"). The server sends every tile, so search engines and a slow
// phone read the whole page without waiting for this script.
import { useState } from "react";
import Link from "next/link";
import {
  EXPLORE_KINDS,
  matchesPlace,
  type ExploreKind,
  type ExplorePlace,
} from "@/lib/explorePlaces";
import { hideBroken, sizedImage } from "@/lib/sizedImage";

/** Its logo; its first letter when it has none, or the picture won't load. */
function Mark({ p }: { p: ExplorePlace }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="exp-tile-mark" aria-hidden="true">
      {p.logo && !broken ? (
        <img src={sizedImage(p.logo, 96)} alt="" loading="lazy" onError={() => setBroken(true)} />
      ) : (
        p.name.slice(0, 1).toUpperCase()
      )}
    </span>
  );
}

function Tile({ p }: { p: ExplorePlace }) {
  return (
    <Link
      href={p.href}
      prefetch={false}
      className="exp-tile"
      style={{ ["--exp-a" as any]: p.accent }}
    >
      {p.banner && (
        <img
          className="exp-tile-banner"
          src={sizedImage(p.banner, 384)}
          alt=""
          loading="lazy"
          decoding="async"
          onError={hideBroken}
        />
      )}
      <span className="exp-tile-foot">
        <Mark p={p} />
        <span className="exp-tile-words">
          <span className="exp-tile-name">{p.name}</span>
          {p.here > 0 && <span className="exp-here">{p.here} here now</span>}
        </span>
      </span>
      {p.lead && <span className="exp-tile-lead">{p.lead}</span>}
    </Link>
  );
}

export default function ExplorePlaces({ places }: { places: ExplorePlace[] }) {
  const [typed, setTyped] = useState("");
  const [kind, setKind] = useState<ExploreKind | "all">("all");
  const found = places.filter((p) => (kind === "all" || p.kind === kind) && matchesPlace(p, typed));
  const chips = [{ id: "all" as const, label: "All" }, ...EXPLORE_KINDS];

  return (
    <section aria-label="Communities">
      <div className="exp-tools">
        <input
          type="search"
          className="exp-search"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Search communities"
          aria-label="Search communities"
          enterKeyHint="search"
        />
        <div className="exp-chips" role="group" aria-label="Show">
          {chips.map((c) => (
            <button
              key={c.id}
              type="button"
              className="exp-chip"
              aria-pressed={kind === c.id}
              onClick={() => setKind(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>
      {EXPLORE_KINDS.map((k) => {
        const mine = found.filter((p) => p.kind === k.id);
        if (!mine.length) return null;
        return (
          <div key={k.id} className="exp-group">
            <h2 className="exp-h2">{k.label}</h2>
            <div className="exp-grid">
              {mine.map((p) => (
                <Tile key={p.id} p={p} />
              ))}
            </div>
          </div>
        );
      })}
      {!found.length && (
        <p className="exp-none" role="status">
          Nothing by that name yet.{" "}
          <Link href="/login?mode=register&next=%2Flobby%2Fcreate">Build it</Link> and it&apos;s
          yours.
        </p>
      )}
    </section>
  );
}
