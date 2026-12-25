"use client";

// The building directory (James 2026-11-29): the board in the lobby of a
// building, on the office's own host. Every floor the door leads to (the
// Commons, partner firms' suites), who's on each, and a way to any of them
// with the name the visitor came in with. Opened from the top bar's Directory
// button or a floor's front desk (window event OPEN_DIRECTORY).

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { guestLobbyId } from "@/lib/guestSession";
import {
  founderDoor,
  goToFloor,
  loadFloors,
  onReplyAll,
  tierLabel,
  type OfficeFloor,
} from "@/lib/officeFloors";
import { sizedImage } from "@/lib/sizedImage";
import { onVeil } from "@/lib/a11y";

export const OPEN_DIRECTORY = "office:directory";

const GOLD = "var(--o-c6a15b)";
const GOLD_BRIGHT = "var(--o-d9b878)";
const SERIF = "Georgia,'Iowan Old Style',Cambria,'Times New Roman',serif";

/** A floor's mark: its logo, or its initial on a plate. */
export function FloorMark({ floor, size = 38 }: { floor: OfficeFloor; size?: number }) {
  const accent = floor.accentColor || "#C6A15B";
  const initial = (floor.name.replace(/^the\s+/i, "") || floor.id).charAt(0).toUpperCase();
  return (
    <span
      aria-hidden
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: 8,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        background: floor.logoUrl ? "rgba(255,255,255,.04)" : `${accent}22`,
        border: `1px solid ${accent}66`,
      }}
    >
      {floor.logoUrl ? (
        <img
          src={floor.logoUrl}
          alt=""
          style={{ width: "100%", height: "100%", objectFit: "contain", padding: size / 8 }}
        />
      ) : (
        <span style={{ fontFamily: SERIF, fontSize: size * 0.5, color: accent, lineHeight: 1 }}>
          {initial}
        </span>
      )}
    </span>
  );
}

/** The board's sections (James 2026-12-05: "Full profile squares"). */
const GROUPS: { key: string; title: string; has: (f: OfficeFloor) => boolean }[] = [
  { key: "open", title: "Open floor", has: (f) => f.kind === "commons" },
  { key: "firms", title: "Firms", has: (f) => f.kind !== "commons" && f.tier !== "space" },
  { key: "spaces", title: "Common spaces", has: (f) => f.tier === "space" },
];

/** A floor as a card: its banner, its mark, its name, what it is, who's on it. */
function FloorCard({
  floor: f,
  current,
  busy,
  onGo,
}: {
  floor: OfficeFloor;
  current: boolean;
  busy: string;
  onGo: () => void;
}) {
  const accent = /^#[0-9a-f]{6}$/i.test(f.accentColor || "")
    ? (f.accentColor as string)
    : "#C6A15B";
  const banner =
    f.bannerUrl && /^(https:\/\/|\/(?!\/))/.test(f.bannerUrl) ? sizedImage(f.bannerUrl, 640) : "";
  const logo = f.logoUrl && /^(https:\/\/|\/(?!\/))/.test(f.logoUrl) ? f.logoUrl : "";
  return (
    <button
      type="button"
      className={`ofc-dir-card${current ? " is-here" : ""}`}
      disabled={current || !!busy}
      onClick={onGo}
      style={{ ["--fa" as any]: accent, opacity: busy && busy !== f.id ? 0.55 : 1 }}
    >
      {banner ? (
        <span
          className="ofc-dir-art"
          style={{ backgroundImage: `url("${banner.replace(/["\\]/g, "")}")` }}
        />
      ) : (
        <span className="ofc-dir-art is-plain" aria-hidden>
          {logo ? (
            <img src={logo} alt="" />
          ) : (
            <b>{(f.name.replace(/^the\s+/i, "") || f.id).charAt(0)}</b>
          )}
        </span>
      )}
      <span className="ofc-dir-shade" />
      {f.here > 0 && (
        <span className="ofc-dir-live">
          <i /> {f.here} here
        </span>
      )}
      <span className="ofc-dir-body">
        <span className="ofc-dir-title">
          <FloorMark floor={f} size={40} />
          <span className="ofc-dir-name">{f.name}</span>
        </span>
        {f.description && <span className="ofc-dir-desc">{f.description}</span>}
        <span className="ofc-dir-foot">
          <span className="ofc-dir-chip">
            {tierLabel(f)}
            {f.demo ? " · demo" : ""}
          </span>
          <span className="ofc-dir-go">
            {current ? "You're here" : busy === f.id ? "Going…" : "Go →"}
          </span>
        </span>
      </span>
    </button>
  );
}

export default function OfficeDirectory() {
  const pathname = usePathname() || "";
  const [open, setOpen] = useState(false);
  const [floors, setFloors] = useState<OfficeFloor[] | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    const show = () => {
      setOpen(true);
      setErr("");
      void loadFloors().then(setFloors);
    };
    window.addEventListener(OPEN_DIRECTORY, show);
    return () => window.removeEventListener(OPEN_DIRECTORY, show);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    // The phone's tab bar stays in view under it: its buttons close it first.
    const onNav = () => setOpen(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("weered:sheets:clear", onNav);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("weered:sheets:clear", onNav);
    };
  }, [open]);

  if (!open) return null;
  const here = guestLobbyId(pathname);
  const james = founderDoor();
  const ra = onReplyAll();

  const go = async (f: OfficeFloor) => {
    if (busy) return;
    setBusy(f.id);
    setErr("");
    const problem = await goToFloor(f.id);
    if (problem) {
      setBusy("");
      setErr(problem);
    }
  };

  return (
    <div
      role="presentation"
      className="ofc-dir-veil"
      onClick={onVeil(() => setOpen(false))}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9000,
        background: "rgba(4,12,24,.62)",
        backdropFilter: "blur(3px)",
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        padding: "56px 16px 16px",
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Building directory"
        style={{
          width: "100%",
          maxWidth: 1120,
          maxHeight: "100%",
          overflow: "auto",
          borderRadius: 14,
          background: "linear-gradient(180deg,var(--o-132c4d),var(--o-0e2340))",
          border: "1px solid color-mix(in srgb,var(--o-c6a15b) 35%,transparent)",
          boxShadow: "0 24px 60px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.05)",
          padding: "18px 18px 14px",
          color: "rgba(236,242,250,.95)",
        }}
      >
        <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 4 }}>
          <div
            style={{
              fontSize: 10.5,
              letterSpacing: ".16em",
              textTransform: "uppercase",
              color: "rgba(163,180,202,.8)",
            }}
          >
            Reply All
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close"
            style={{
              marginLeft: "auto",
              background: "none",
              border: "none",
              color: "rgba(163,180,202,.8)",
              fontSize: 18,
              cursor: "pointer",
              lineHeight: 1,
            }}
          >
            ×
          </button>
        </div>
        <div style={{ fontFamily: SERIF, fontSize: 24, marginBottom: 14 }}>Building directory</div>

        {floors === null ? (
          <div className="ofc-dir-wait">Reading the board…</div>
        ) : (
          GROUPS.map((g) => {
            const list = floors.filter(g.has);
            if (!list.length) return null;
            return (
              <section key={g.key} className="ofc-dir-group">
                <h3 className="ofc-dir-h">
                  {g.title}
                  <span>{list.length}</span>
                </h3>
                <div className="ofc-dir-grid">
                  {list.map((f) => (
                    <FloorCard
                      key={f.id}
                      floor={f}
                      current={f.id === here}
                      busy={busy}
                      onGo={() => go(f)}
                    />
                  ))}
                  {g.key === "firms" && james && (
                    <a className="ofc-dir-card is-review" href={james}>
                      <span className="ofc-dir-art" aria-hidden>
                        <svg
                          width="64"
                          height="64"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <circle cx="12" cy="5" r="2.4" />
                          <line x1="12" y1="7.4" x2="12" y2="21" />
                          <line x1="7.5" y1="10.5" x2="16.5" y2="10.5" />
                          <path d="M5 16a7 5 0 0 0 14 0" />
                        </svg>
                      </span>
                      <span className="ofc-dir-shade" />
                      <span className="ofc-dir-body">
                        <span className="ofc-dir-name">James Stirling&apos;s office</span>
                        <span className="ofc-dir-desc">
                          {ra
                            ? "The founder's own office. Walk in if the door's open, or knock."
                            : "The Review Room, at the front door."}
                        </span>
                        <span className="ofc-dir-foot">
                          <span className="ofc-dir-chip">{ra ? "Office" : "Review Room"}</span>
                          <span className="ofc-dir-go">Go →</span>
                        </span>
                      </span>
                    </a>
                  )}
                </div>
              </section>
            );
          })
        )}
        {err && (
          <div style={{ marginTop: 10, fontSize: 12.5, color: "#E9A39E" }} role="alert">
            {err}
          </div>
        )}
      </div>
    </div>
  );
}
