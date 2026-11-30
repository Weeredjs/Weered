"use client";

// The building directory (James 2026-11-29): the board in the lobby of a
// building, on the office's own host. Every floor the door leads to (the
// Commons, partner firms' suites), who's on each, and a way to any of them
// with the name the visitor came in with. Opened from the top bar's Directory
// button or a floor's front desk (window event OPEN_DIRECTORY).

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { guestLobbyId } from "@/lib/guestSession";
import { goToFloor, loadFloors, tierLabel, type OfficeFloor } from "@/lib/officeFloors";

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
      loadFloors().then(setFloors);
    };
    window.addEventListener(OPEN_DIRECTORY, show);
    return () => window.removeEventListener(OPEN_DIRECTORY, show);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;
  const here = guestLobbyId(pathname);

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
      role="dialog"
      aria-modal="true"
      aria-label="Building directory"
      onClick={() => setOpen(false)}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9000,
        background: "rgba(4,12,24,.62)",
        backdropFilter: "blur(3px)",
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        padding: "72px 16px 16px",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 460,
          maxHeight: "calc(100vh - 100px)",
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
            East Coast Employee Benefits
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
          <div style={{ fontSize: 13, color: "rgba(163,180,202,.8)", padding: "8px 0 14px" }}>
            Reading the board…
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {floors.map((f) => {
              const current = f.id === here;
              return (
                <button
                  key={f.id}
                  type="button"
                  disabled={current || !!busy}
                  onClick={() => go(f)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    width: "100%",
                    textAlign: "left",
                    padding: "10px 12px",
                    borderRadius: 10,
                    cursor: current ? "default" : "pointer",
                    border: `1px solid ${current ? "color-mix(in srgb,var(--o-c6a15b) 55%,transparent)" : "rgba(255,255,255,.08)"}`,
                    background: current
                      ? "color-mix(in srgb,var(--o-c6a15b) 8%,transparent)"
                      : "rgba(255,255,255,.025)",
                    color: "inherit",
                    fontFamily: "inherit",
                    opacity: busy && busy !== f.id ? 0.55 : 1,
                  }}
                >
                  <FloorMark floor={f} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 14.5, fontWeight: 600 }}>
                      {f.name}
                    </span>
                    <span
                      style={{
                        display: "block",
                        fontSize: 12,
                        fontWeight: 400,
                        color: "rgba(163,180,202,.8)",
                      }}
                    >
                      {tierLabel(f)}
                      {f.demo ? " · demo suite" : ""}
                      {f.here > 0 ? ` · ${f.here} here` : ""}
                    </span>
                  </span>
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: current ? "rgba(163,180,202,.8)" : GOLD_BRIGHT,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {current ? "You're here" : busy === f.id ? "Going…" : "Go →"}
                  </span>
                </button>
              );
            })}
            <a
              href="/"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "10px 12px",
                borderRadius: 10,
                border: "1px solid rgba(255,255,255,.08)",
                background: "rgba(255,255,255,.025)",
                color: "inherit",
                textDecoration: "none",
              }}
            >
              <span
                aria-hidden
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 8,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  border: "1px solid color-mix(in srgb,var(--o-c6a15b) 40%,transparent)",
                  color: GOLD,
                }}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="5" r="2.4" />
                  <line x1="12" y1="7.4" x2="12" y2="21" />
                  <line x1="7.5" y1="10.5" x2="16.5" y2="10.5" />
                  <path d="M5 16a7 5 0 0 0 14 0" />
                </svg>
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 14.5, fontWeight: 600 }}>
                  James Stirling's office
                </span>
                <span
                  style={{
                    display: "block",
                    fontSize: 12,
                    fontWeight: 400,
                    color: "rgba(163,180,202,.8)",
                  }}
                >
                  The Review Room, at the front door
                </span>
              </span>
              <span style={{ fontSize: 12, fontWeight: 600, color: GOLD_BRIGHT }}>Go →</span>
            </a>
          </div>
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
