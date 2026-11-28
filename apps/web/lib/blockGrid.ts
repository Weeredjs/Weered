// The lobby builder's grid (James 2026-11-28: "drag and drop modules. Just move
// shit around the way you want"). A Home canvas block has a place on a
// 12-column grid of fixed-height rows: x and w in columns, y and h in rows.
// Blocks never overlap: whatever a moved or resized block lands on is pushed
// down, and gaps the owner leaves stay put (Tidy closes them). Phones stack the
// blocks in reading order (top to bottom, left to right).
//
// Layouts from before the builder have no places; placeFlow() gives them the
// same arrangement the old flowing canvas drew, so nothing jumps the first
// time a lobby opens in the builder.
import type { Block, BlockSize, BlockType } from "./lobbyLayout";

export const COLS = 12;
/** One grid row, in pixels. */
export const ROW_PX = 32;
/** The space between blocks, in pixels. */
export const GAP_PX = 14;
export const MAX_ROWS = 400;

export type Placed = Block & { x: number; y: number; w: number; h: number };

const FLOW_SPAN: Record<BlockSize, number> = { s: 4, m: 6, l: 8, full: 12 };

/** How tall a block starts, in rows. */
export const DEFAULT_H: Record<BlockType, number> = {
  welcome: 6,
  rooms: 8,
  events: 8,
  feed: 9,
  game: 11,
  stream: 10,
  video: 8,
  music: 6,
  links: 6,
  image: 7,
  countdown: 4,
  stats: 4,
  requests: 9,
  rules: 6,
  web: 10,
  frontdesk: 6,
  owner: 6,
  custom: 8,
};

export function minW(type: BlockType): number {
  return type === "stats" || type === "countdown" ? 2 : 3;
}
export const MIN_H = 3;

const clampInt = (v: unknown, lo: number, hi: number, dflt: number) => {
  const n = typeof v === "number" && Number.isFinite(v) ? Math.round(v) : dflt;
  return Math.max(lo, Math.min(hi, n));
};

/** Does this block already have a place on the grid? */
export function isPlaced(b: Block): b is Placed {
  const p = b as Partial<Placed>;
  return [p.x, p.y, p.w, p.h].every((v) => typeof v === "number" && Number.isFinite(v));
}

/** A block's place kept inside the grid and above its minimums. */
export function clampPlace<T extends Placed>(b: T): T {
  const w = clampInt(b.w, minW(b.type), COLS, FLOW_SPAN[b.size] || 6);
  return {
    ...b,
    w,
    x: clampInt(b.x, 0, COLS - w, 0),
    y: clampInt(b.y, 0, MAX_ROWS, 0),
    h: clampInt(b.h, MIN_H, 40, DEFAULT_H[b.type] || 6),
  };
}

/** The old flowing arrangement as places: left to right, wrapping rows. */
export function placeFlow(blocks: Block[]): Placed[] {
  const out: Placed[] = [];
  let x = 0;
  let rowY = 0;
  let rowH = 0;
  for (const b of blocks) {
    const w = FLOW_SPAN[b.size] || 6;
    const h = DEFAULT_H[b.type] || 6;
    if (x + w > COLS) {
      rowY += rowH;
      x = 0;
      rowH = 0;
    }
    out.push({ ...b, x, y: rowY, w, h });
    x += w;
    rowH = Math.max(rowH, h);
  }
  return out;
}

/** Every block placed: the saved places when all have one, else the flow. */
export function placeAll(blocks: Block[]): Placed[] {
  if (blocks.length && blocks.every(isPlaced)) return resolve(blocks.map((b) => clampPlace(b)));
  return placeFlow(blocks);
}

export const collides = (a: Placed, b: Placed) =>
  a.id !== b.id && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * No overlaps: anything under `firstId` (or under anything moved because of
 * it) is pushed below it. Blocks are settled top to bottom, so the result
 * doesn't depend on the order they were saved in.
 */
export function resolve(blocks: Placed[], firstId?: string): Placed[] {
  const list = blocks.map((b) => ({ ...b }));
  const first = firstId ? list.find((b) => b.id === firstId) : undefined;
  const rest = list.filter((b) => b !== first).sort((a, b) => a.y - b.y || a.x - b.x);
  const settled: Placed[] = first ? [first] : [];
  for (const b of rest) {
    // Push down until it clears everything already settled.
    let guard = 0;
    for (;;) {
      const hit = settled.find((s) => collides(s, b));
      if (!hit || guard++ > 500) break;
      b.y = hit.y + hit.h;
    }
    settled.push(b);
  }
  // Keep the caller's order (it is the reading order on save, see sortReading).
  const byId = new Map(settled.map((b) => [b.id, b]));
  return list.map((b) => byId.get(b.id)!);
}

/** Close the gaps: every block slides up as far as it can. */
export function tidy(blocks: Placed[]): Placed[] {
  const order = [...blocks].sort((a, b) => a.y - b.y || a.x - b.x);
  const settled: Placed[] = [];
  for (const b0 of order) {
    const b = { ...b0 };
    while (b.y > 0 && !settled.some((s) => collides(s, { ...b, y: b.y - 1 }))) b.y -= 1;
    settled.push(b);
  }
  const byId = new Map(settled.map((b) => [b.id, b]));
  return blocks.map((b) => byId.get(b.id)!);
}

/** Move one block to a cell; whatever it lands on moves down. */
export function moveTo(blocks: Placed[], id: string, x: number, y: number): Placed[] {
  const next = blocks.map((b) => (b.id === id ? clampPlace({ ...b, x, y }) : b));
  return resolve(next, id);
}

/** Resize one block from its top-left corner; whatever it now covers moves down. */
export function resizeTo(blocks: Placed[], id: string, w: number, h: number): Placed[] {
  const next = blocks.map((b) => {
    if (b.id !== id) return b;
    const ww = Math.max(minW(b.type), Math.min(COLS - b.x, Math.round(w)));
    return clampPlace({ ...b, w: ww, h });
  });
  return resolve(next, id);
}

/** Drop a new block at a cell (or under everything when no cell is given). */
export function insertAt(blocks: Placed[], b: Block, x?: number, y?: number): Placed[] {
  const w = FLOW_SPAN[b.size] || 6;
  const h = DEFAULT_H[b.type] || 6;
  const bottom = blocks.reduce((m, o) => Math.max(m, o.y + o.h), 0);
  const placed = clampPlace({ ...b, x: x ?? 0, y: y ?? bottom, w, h } as Placed);
  return resolve([...blocks, placed], placed.id);
}

/** Top to bottom, left to right: how phones stack them, and how they're saved. */
export function sortReading(blocks: Placed[]): Placed[] {
  return [...blocks].sort((a, b) => a.y - b.y || a.x - b.x);
}

/** How many rows the canvas needs. */
export function rowsUsed(blocks: Placed[]): number {
  return blocks.reduce((m, b) => Math.max(m, b.y + b.h), 0);
}
