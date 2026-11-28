// Palettes for the lobby builder's Palette card (James 2026-11-28: "Color
// pallets"). A palette is three colours: the accent, a second colour for
// gradients and highlights, and the base the space is painted on. From any
// accent, the classic colour-wheel harmonies; and a shuffle that always lands
// on something that works (a dark base, two colours bright enough to read).
import { hexRgb, hslHex, rgbHsl } from "./uiPrefs";

export type Palette = { name: string; accent: string; accent2: string; base: string };

const isHex = (v: string) => /^#[0-9a-f]{6}$/i.test(v);
const hsl = (hex: string) => rgbHsl(...hexRgb(isHex(hex) ? hex : "#8b5cf6"));
const rot = (h: number, d: number) => (h + d + 360) % 360;

/** A bright, readable version of a hue. */
const bright = (h: number, s: number) => hslHex(h, Math.max(0.55, Math.min(1, s)), 0.6);
/** A deep base tinted toward a hue. */
const deep = (h: number, s: number) => hslHex(h, Math.min(0.6, s * 0.6), 0.06);

/** The colour-wheel harmonies of an accent. */
export function harmonies(accent: string): Palette[] {
  const [h, s] = hsl(accent);
  const a = bright(h, s);
  return [
    { name: "Complement", accent: a, accent2: bright(rot(h, 180), s), base: deep(h, s) },
    { name: "Neighbours", accent: a, accent2: bright(rot(h, 35), s), base: deep(rot(h, -20), s) },
    { name: "Triad", accent: a, accent2: bright(rot(h, 120), s), base: deep(rot(h, 240), s) },
    { name: "Split", accent: a, accent2: bright(rot(h, 150), s), base: deep(rot(h, 210), s) },
    { name: "Mono", accent: a, accent2: hslHex(h, Math.min(1, s), 0.8), base: deep(h, s) },
    { name: "Blackout", accent: a, accent2: hslHex(h, 0.15, 0.85), base: "#07070a" },
  ];
}

/** A random palette that works. `n` picks it, so the same n is the same palette. */
export function shuffled(n: number): Palette {
  const r = (k: number) => {
    const x = Math.sin(n * 9301 + k * 49297) * 233280;
    return x - Math.floor(x);
  };
  const h = Math.floor(r(1) * 360);
  const s = 0.65 + r(2) * 0.35;
  const list = harmonies(hslHex(h, s, 0.6));
  return { ...list[Math.floor(r(3) * (list.length - 1))], name: "Shuffled" };
}

/** Hand-made palettes to start from. */
export const PALETTE_PICKS: Palette[] = [
  { name: "Weered", accent: "#8b5cf6", accent2: "#ec4899", base: "#0b0716" },
  { name: "Synthwave", accent: "#ff2bd6", accent2: "#00e5ff", base: "#12001f" },
  { name: "Toxic", accent: "#a3e635", accent2: "#22d3ee", base: "#05110a" },
  { name: "Ember", accent: "#f97316", accent2: "#facc15", base: "#140805" },
  { name: "Glacier", accent: "#38bdf8", accent2: "#e0f2fe", base: "#04111c" },
  { name: "Blood moon", accent: "#ef4444", accent2: "#fb923c", base: "#140405" },
  { name: "Royal", accent: "#eab308", accent2: "#a78bfa", base: "#0c0820" },
  { name: "Mint", accent: "#34d399", accent2: "#f0abfc", base: "#04120e" },
  { name: "Arctic night", accent: "#60a5fa", accent2: "#c084fc", base: "#050814" },
  { name: "Rust", accent: "#d97706", accent2: "#78716c", base: "#0f0b08" },
];
