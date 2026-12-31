import { describe, it, expect } from "vitest";
import {
  COLS,
  collides,
  insertAt,
  moveTo,
  placeAll,
  placeFlow,
  resizeTo,
  sortReading,
  tidy,
  type Placed,
} from "../lib/blockGrid";
import { newBlock, sanitizeLayout, type Block } from "../lib/lobbyLayout";

const b = (id: string, x: number, y: number, w: number, h: number): Placed => ({
  id,
  type: "rules",
  size: "m",
  props: {},
  x,
  y,
  w,
  h,
});
const noOverlaps = (list: Placed[]) => {
  for (const a of list) for (const c of list) expect(collides(a, c)).toBe(false);
};

describe("the builder's grid", () => {
  it("places an old layout the way the flowing canvas drew it", () => {
    const blocks: Block[] = [
      { id: "a", type: "welcome", size: "full", props: {} },
      { id: "b", type: "rooms", size: "m", props: {} },
      { id: "c", type: "events", size: "m", props: {} },
      { id: "d", type: "stats", size: "s", props: {} },
    ];
    const p = placeFlow(blocks);
    expect(p.map((x) => [x.x, x.y, x.w])).toEqual([
      [0, 0, 12],
      [0, 6, 6],
      [6, 6, 6],
      [0, 14, 4],
    ]);
    noOverlaps(p);
  });

  it("whatever a moved block lands on is pushed down, and gaps stay", () => {
    const start = [b("a", 0, 0, 6, 4), b("b", 6, 0, 6, 4), b("c", 0, 10, 12, 4)];
    const moved = moveTo(start, "b", 0, 2);
    noOverlaps(moved);
    const byId = Object.fromEntries(moved.map((x) => [x.id, x]));
    expect(byId.b).toMatchObject({ x: 0, y: 2 });
    expect(byId.a.y).toBeGreaterThanOrEqual(6);
    expect(byId.c.y).toBeGreaterThanOrEqual(byId.a.y + 4);
  });

  it("keeps a block inside the grid", () => {
    const moved = moveTo([b("a", 0, 0, 6, 4)], "a", 11, -3);
    expect(moved[0]).toMatchObject({ x: COLS - 6, y: 0 });
  });

  it("resizing pushes what it now covers", () => {
    const r = resizeTo([b("a", 0, 0, 6, 4), b("b", 6, 0, 6, 4)], "a", 12, 4);
    noOverlaps(r);
    expect(r.find((x) => x.id === "b")!.y).toBe(4);
  });

  it("never resizes below a block's minimum or past the right edge", () => {
    const r = resizeTo([b("a", 8, 0, 4, 4)], "a", 99, 1);
    expect(r[0].w).toBe(4);
    expect(r[0].h).toBe(3);
  });

  it("tidy closes the gaps", () => {
    const t = tidy([b("a", 0, 5, 6, 4), b("b", 0, 20, 6, 4)]);
    expect(t.map((x) => x.y)).toEqual([0, 4]);
  });

  it("a new block drops under everything unless given a cell", () => {
    const list = insertAt([b("a", 0, 0, 12, 4)], newBlock("rules"));
    expect(list[1].y).toBe(4);
    const at = insertAt([b("a", 0, 0, 12, 4)], newBlock("rules"), 0, 0);
    noOverlaps(at);
    expect(at.find((x) => x.id === "a")!.y).toBeGreaterThan(0);
  });

  it("reads saved places back, and settles overlaps in a saved layout", () => {
    const p = placeAll([b("a", 0, 0, 6, 4), b("b", 0, 1, 6, 4)]);
    noOverlaps(p);
    expect(sortReading(p).map((x) => x.id)).toEqual(["a", "b"]);
  });

  it("keeps places and palette colours through sanitizing", () => {
    const l = sanitizeLayout({
      blocks: [
        { id: "a", type: "rules", size: "m", x: 2, y: 3, w: 5, h: 6 },
        { id: "b", type: "rules", size: "m", x: 2 },
      ],
      theme: { accent: "#ff0000", accent2: "#00ff00", base: "#101010", base2: "x" },
    })!;
    expect(l.blocks[0]).toMatchObject({ x: 2, y: 3, w: 5, h: 6 });
    expect("x" in l.blocks[1]).toBe(false);
    expect(l.theme).toMatchObject({ accent2: "#00ff00", base: "#101010" });
  });
});
