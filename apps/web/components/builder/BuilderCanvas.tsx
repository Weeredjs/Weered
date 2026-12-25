"use client";

// The lobby builder's canvas (James 2026-11-28: "drag and drop modules. Just
// move shit around the way you want"). The lobby's Home blocks, live, each in
// its place on the grid (lib/blockGrid.ts). Grab a block to move it, its
// corner to resize it, or drag one in from the Blocks tray; whatever it lands
// on moves down, and the rest slide out of the way. Arrow keys nudge the
// selected block, Shift+arrows resize it, Delete removes it.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  COLS,
  DEFAULT_H,
  GAP_PX,
  ROW_PX,
  insertAt,
  moveTo,
  placeAll,
  resizeTo,
  rowsUsed,
  sortReading,
  type Placed,
} from "../../lib/blockGrid";
import { BLOCK_CATALOG, newBlock, type BlockType, type LobbyLayout } from "../../lib/lobbyLayout";
import { BlockBody, type CanvasProps } from "../lobby-design/LobbyHomeCanvas";
import { onActivate } from "../../lib/a11y";

const API = process.env.NEXT_PUBLIC_API_BASE || "http://127.0.0.1:4000";
const NEW_TYPE = "text/x-weered-new";

type Op = {
  kind: "move" | "size";
  id: string;
  sx: number;
  sy: number;
  orig: Placed;
  base: Placed[];
  moved: boolean;
};

export type BuilderCanvasProps = Omit<
  CanvasProps,
  "layout" | "designing" | "selectedId" | "onSelect" | "onMove" | "onDropNew"
> & {
  layout: LobbyLayout;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Every block with its place: the canvas always hands back the whole set. */
  onPlace: (blocks: Placed[]) => void;
  phone?: boolean;
};

export default function BuilderCanvas(p: BuilderCanvasProps) {
  const { accent } = p;
  const placed = useMemo(() => placeAll(p.layout.blocks), [p.layout.blocks]);
  const [live, setLive] = useState<Placed[] | null>(null);
  const [drift, setDrift] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const [ghost, setGhost] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const op = useRef<Op | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1000);
  const [rooms, setRooms] = useState<any[]>([]);

  useEffect(() => {
    let dead = false;
    fetch(`${API}/lobbies/${encodeURIComponent(p.lobbyId)}/rooms`, { credentials: "include" })
      .then((r) => r.json())
      .then((j) => !dead && setRooms(Array.isArray(j?.rooms) ? j.rooms : []))
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, [p.lobbyId]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const colW = (width - GAP_PX * (COLS - 1)) / COLS;
  const stepX = colW + GAP_PX;
  const stepY = ROW_PX + GAP_PX;
  const box = (b: { x: number; y: number; w: number; h: number }) => ({
    left: b.x * stepX,
    top: b.y * stepY,
    width: b.w * colW + (b.w - 1) * GAP_PX,
    height: b.h * ROW_PX + (b.h - 1) * GAP_PX,
  });

  const shown = live || placed;
  const rows = rowsUsed(shown) + 8;

  // ── Moving and resizing ────────────────────────────────────────────────
  const begin = (e: React.PointerEvent, b: Placed, kind: Op["kind"]) => {
    if (p.phone || e.button !== 0) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    op.current = {
      kind,
      id: b.id,
      sx: e.clientX,
      sy: e.clientY,
      orig: b,
      base: placed,
      moved: false,
    };
  };
  const during = (e: React.PointerEvent) => {
    const o = op.current;
    if (!o) return;
    const dxp = e.clientX - o.sx;
    const dyp = e.clientY - o.sy;
    if (!o.moved && Math.hypot(dxp, dyp) < 5) return;
    o.moved = true;
    const dx = Math.round(dxp / stepX);
    const dy = Math.round(dyp / stepY);
    const next =
      o.kind === "move"
        ? moveTo(o.base, o.id, o.orig.x + dx, o.orig.y + dy)
        : resizeTo(o.base, o.id, o.orig.w + dx, o.orig.h + dy);
    setLive(next);
    const me = next.find((b) => b.id === o.id)!;
    setGhost({ x: me.x, y: me.y, w: me.w, h: me.h });
    if (o.kind === "move") setDrift({ id: o.id, dx: dxp, dy: dyp });
    // Near the bottom of the window, keep going down.
    const sc = wrap.current?.closest(".wb-stage") as HTMLElement | null;
    if (sc) {
      const r = sc.getBoundingClientRect();
      if (e.clientY > r.bottom - 70) sc.scrollTop += 14;
      else if (e.clientY < r.top + 70) sc.scrollTop -= 14;
    }
  };
  const end = () => {
    const o = op.current;
    op.current = null;
    if (o && !o.moved) p.onSelect(o.id);
    else if (live) {
      p.onPlace(live);
      p.onSelect(o!.id);
    }
    setLive(null);
    setGhost(null);
    setDrift(null);
  };

  // ── New blocks from the tray ───────────────────────────────────────────
  const cellAt = (e: React.DragEvent, type: BlockType) => {
    const r = wrap.current!.getBoundingClientRect();
    const w = (newBlock(type).size === "full" ? 12 : newBlock(type).size === "s" ? 4 : 6) as number;
    const x = Math.max(
      0,
      Math.min(COLS - w, Math.floor((e.clientX - r.left) / stepX - w / 2 + 0.5)),
    );
    const y = Math.max(0, Math.floor((e.clientY - r.top) / stepY));
    return { x, y, w, h: DEFAULT_H[type] || 6 };
  };
  const dragType = useRef<BlockType | null>(null);
  useEffect(() => {
    const start = (e: DragEvent) => {
      const t = (e.target as HTMLElement)?.closest?.("[data-block-type]") as HTMLElement | null;
      dragType.current = (t?.dataset.blockType as BlockType) || null;
    };
    const stop = () => {
      dragType.current = null;
      setGhost(null);
    };
    window.addEventListener("dragstart", start);
    window.addEventListener("dragend", stop);
    return () => {
      window.removeEventListener("dragstart", start);
      window.removeEventListener("dragend", stop);
    };
  }, []);

  // ── Keys ───────────────────────────────────────────────────────────────
  const nudge = useCallback(
    (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (!p.selectedId || t?.closest?.("input, textarea, select, [contenteditable]")) return;
      const b = placed.find((x) => x.id === p.selectedId);
      if (!b) return;
      const d: Record<string, [number, number]> = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      };
      if (d[e.key]) {
        e.preventDefault();
        const [dx, dy] = d[e.key];
        p.onPlace(
          e.shiftKey
            ? resizeTo(placed, b.id, b.w + dx, b.h + dy)
            : moveTo(placed, b.id, b.x + dx, b.y + dy),
        );
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        p.onPlace(placed.filter((x) => x.id !== b.id));
        p.onSelect(null);
      } else if (e.key === "Escape") p.onSelect(null);
    },
    [p, placed],
  );
  useEffect(() => {
    window.addEventListener("keydown", nudge);
    return () => window.removeEventListener("keydown", nudge);
  }, [nudge]);

  const canvasProps: CanvasProps = { ...p, designing: false };

  // ── Phone: the stack members see on a phone ────────────────────────────
  if (p.phone) {
    return (
      <div ref={wrap} style={{ display: "grid", gap: 12 }}>
        {!placed.length && (
          <div
            style={{
              textAlign: "center",
              padding: "40px 12px",
              color: "rgba(243,244,246,.6)",
              lineHeight: 1.6,
            }}
          >
            <div style={{ fontSize: 36, marginBottom: 6 }}>✦</div>
            An empty lobby. Open <b>Blocks</b> below to add one, or ask Describe for a start.
          </div>
        )}
        {sortReading(placed).map((b) => (
          <div
            key={b.id}
            role="button"
            tabIndex={0}
            aria-label={`${BLOCK_CATALOG.find((c) => c.type === b.type)?.name || b.type} block`}
            onClick={() => p.onSelect(b.id)}
            onKeyDown={onActivate(() => p.onSelect(b.id))}
            style={{
              ...card(accent, p.selectedId === b.id, false),
              maxHeight: "70vh",
              overflow: "hidden",
            }}
          >
            <div style={{ pointerEvents: "none" }}>
              <BlockBody block={b} rooms={rooms} {...canvasProps} />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      ref={wrap}
      className={`wb-canvas${live || ghost ? " is-dragging" : ""}`}
      role="presentation"
      onPointerMove={during}
      onPointerUp={end}
      onPointerCancel={end}
      onClick={(e) => {
        if (e.target === e.currentTarget) p.onSelect(null);
      }}
      onDragOver={(e) => {
        if (!dragType.current) return;
        e.preventDefault();
        setGhost(cellAt(e, dragType.current));
      }}
      onDragLeave={(e) => {
        if (e.target === e.currentTarget) setGhost(null);
      }}
      onDrop={(e) => {
        const type = (e.dataTransfer.getData(NEW_TYPE) || dragType.current) as BlockType | null;
        if (!type) return;
        e.preventDefault();
        const c = cellAt(e, type);
        const b = newBlock(type);
        p.onPlace(insertAt(placed, b, c.x, c.y));
        p.onSelect(b.id);
        setGhost(null);
        dragType.current = null;
      }}
      style={{
        position: "relative",
        height: rows * stepY,
        minHeight: "60vh",
        userSelect: "none",
        WebkitUserSelect: "none",
        backgroundImage:
          live || ghost
            ? `radial-gradient(circle, ${accent}55 1.2px, transparent 1.6px)`
            : undefined,
        backgroundSize: `${stepX}px ${stepY}px`,
        backgroundPosition: `${colW + GAP_PX / 2}px ${ROW_PX + GAP_PX / 2}px`,
        transition: "background-color .2s",
      }}
    >
      {!shown.length && (
        <div
          style={{
            position: "absolute",
            inset: "12% 10% auto",
            textAlign: "center",
            color: "rgba(243,244,246,.6)",
            fontSize: 15,
            lineHeight: 1.6,
            pointerEvents: "none",
          }}
        >
          <div style={{ fontSize: 40, marginBottom: 8 }}>✦</div>
          An empty lobby. Open <b>Blocks</b> below and drag something in, or ask Describe for a
          start.
        </div>
      )}

      {ghost && (
        <div
          aria-hidden
          style={{
            position: "absolute",
            ...box(ghost),
            borderRadius: 16,
            border: `2px dashed ${accent}`,
            background: `${accent}1f`,
            boxShadow: `0 0 30px ${accent}55, inset 0 0 30px ${accent}33`,
            transition: "all .12s ease-out",
            pointerEvents: "none",
          }}
        />
      )}

      {shown.map((b) => {
        const sel = p.selectedId === b.id;
        const dragging = drift?.id === b.id;
        const pos = dragging ? box(op.current!.orig) : box(b);
        const name = BLOCK_CATALOG.find((c) => c.type === b.type)?.name || b.type;
        return (
          <div
            key={b.id}
            role="button"
            tabIndex={0}
            aria-label={`${name} block${sel ? ", selected" : ""}`}
            onPointerDown={(e) => begin(e, b, "move")}
            onFocus={() => p.onSelect(b.id)}
            className="wb-block"
            style={{
              position: "absolute",
              ...pos,
              transform: dragging
                ? `translate(${drift!.dx}px, ${drift!.dy}px) rotate(.6deg) scale(1.02)`
                : undefined,
              transition: dragging
                ? "none"
                : "left .18s ease, top .18s ease, width .18s ease, height .18s ease",
              zIndex: dragging ? 30 : sel ? 20 : 1,
              cursor: dragging ? "grabbing" : "grab",
              touchAction: "none",
              ...card(accent, sel, dragging),
            }}
          >
            <span
              style={{
                position: "absolute",
                top: 8,
                right: 10,
                zIndex: 5,
                fontSize: 9.5,
                fontWeight: 900,
                letterSpacing: ".1em",
                textTransform: "uppercase",
                padding: "3px 9px",
                borderRadius: 999,
                background: sel ? accent : "rgba(0,0,0,.62)",
                color: sel ? "#0b0b0f" : "rgba(255,255,255,.75)",
                pointerEvents: "none",
                opacity: sel || dragging ? 1 : 0.8,
              }}
              className="wb-tag"
            >
              {name}
            </span>
            <div style={{ pointerEvents: "none", height: "100%", overflow: "hidden" }}>
              <BlockBody block={b} rooms={rooms} {...canvasProps} />
            </div>
            <div
              aria-hidden
              title="Drag to resize"
              onPointerDown={(e) => begin(e, b, "size")}
              className="wb-handle"
              style={{
                position: "absolute",
                right: 4,
                bottom: 4,
                width: 22,
                height: 22,
                borderRadius: 7,
                cursor: "nwse-resize",
                touchAction: "none",
                background: sel ? accent : "rgba(255,255,255,.16)",
                clipPath: "polygon(100% 0, 100% 100%, 0 100%)",
                opacity: sel ? 1 : 0.6,
              }}
            />
          </div>
        );
      })}
    </div>
  );
}

function card(accent: string, sel: boolean, lifted: boolean): React.CSSProperties {
  return {
    borderRadius: 16,
    background: "rgba(10,10,16,.62)",
    backdropFilter: "blur(8px)",
    border: sel ? `2px solid ${accent}` : "1px solid rgba(255,255,255,.1)",
    boxShadow: lifted
      ? `0 30px 70px rgba(0,0,0,.55), 0 0 0 1px ${accent}, 0 0 50px ${accent}66`
      : sel
        ? `0 0 0 5px ${accent}33, 0 0 40px ${accent}44`
        : "0 12px 32px rgba(0,0,0,.3)",
    overflow: "hidden",
    boxSizing: "border-box",
    padding: 0,
    // It's a button to press, but its words are the lobby's own, at their weight.
    fontWeight: "inherit",
    color: "inherit",
  };
}
