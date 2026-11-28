"use client";

// A floating card in the lobby builder: no rails (James 2026-11-28: "Not even
// rails"), so every tool is a card you can drag by its title and close. Where
// it was left is remembered for the session, per tool.
import React, { useEffect, useRef, useState } from "react";

type Pos = { x: number; y: number };
const spot = new Map<string, Pos>();

export default function FloatPanel({
  id,
  title,
  icon,
  accent,
  width = 340,
  start,
  onClose,
  children,
  z = 3,
  onFront,
  sheet,
}: {
  /** Phones: a sheet above the dock, full width, not dragged. */
  sheet?: boolean;
  id: string;
  title: string;
  icon?: string;
  accent: string;
  width?: number;
  /** Where it opens the first time (pixels from the top left). */
  start: Pos;
  onClose: () => void;
  children: React.ReactNode;
  z?: number;
  onFront?: () => void;
}) {
  const [pos, setPos] = useState<Pos>(() => spot.get(id) || start);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  // Kept on screen when the window shrinks.
  useEffect(() => {
    const fit = () =>
      setPos((p) => ({
        x: Math.max(
          8,
          Math.min(p.x, window.innerWidth - Math.min(width, window.innerWidth - 16) - 8),
        ),
        y: Math.max(8, Math.min(p.y, window.innerHeight - 80)),
      }));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [width]);

  const down = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    onFront?.();
  };
  const move = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const next = {
      x: Math.max(8, Math.min(e.clientX - drag.current.dx, window.innerWidth - 120)),
      y: Math.max(8, Math.min(e.clientY - drag.current.dy, window.innerHeight - 60)),
    };
    setPos(next);
    spot.set(id, next);
  };
  const up = () => (drag.current = null);

  return (
    <div
      ref={box}
      role="dialog"
      aria-label={title}
      onPointerDown={onFront}
      className="wb-float"
      style={{
        position: "absolute",
        ...(sheet
          ? { left: 8, right: 8, bottom: 92, maxHeight: "58vh" }
          : {
              left: pos.x,
              top: pos.y,
              width: `min(${width}px, calc(100vw - 16px))`,
              maxHeight: "calc(100vh - 120px)",
            }),
        display: "flex",
        flexDirection: "column",
        zIndex: z,
        borderRadius: 18,
        background: "rgba(12,12,20,.84)",
        backdropFilter: "blur(18px) saturate(160%)",
        border: `1px solid ${accent}55`,
        boxShadow: `0 30px 80px rgba(0,0,0,.6), 0 0 0 1px rgba(255,255,255,.04) inset, 0 0 40px ${accent}22`,
        color: "rgba(243,244,246,.94)",
        animation: "wbPop .22s cubic-bezier(.2,1.4,.4,1) both",
      }}
    >
      <div
        onPointerDown={sheet ? undefined : down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "10px 10px 10px 14px",
          cursor: sheet ? "default" : "grab",
          touchAction: sheet ? "auto" : "none",
          borderBottom: "1px solid rgba(255,255,255,.07)",
          userSelect: "none",
        }}
      >
        {icon && <span style={{ fontSize: 15 }}>{icon}</span>}
        <span style={{ fontWeight: 900, fontSize: 13, letterSpacing: ".04em", flex: 1 }}>
          {title}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${title}`}
          style={{
            width: 26,
            height: 26,
            borderRadius: 999,
            border: "1px solid rgba(255,255,255,.12)",
            background: "rgba(255,255,255,.05)",
            color: "inherit",
            cursor: "pointer",
            fontSize: 12,
          }}
        >
          ✕
        </button>
      </div>
      <div style={{ overflow: "auto", padding: "4px 14px 16px", minHeight: 0 }}>{children}</div>
    </div>
  );
}
