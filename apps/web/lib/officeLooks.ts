// The office's looks (James 2026-11-30: "Add back customize layout (drip)...
// Same with inside the lobbies or floors for brokerage"). The office is drawn
// in two families of colour, its ink (the navies) and its accent (the golds).
// Every one of them is a CSS variable (--o-<hex>, named for its default), so a
// look is a set of new values for those variables on <html>:
//   - a visitor's own look, kept in their browser;
//   - a firm's floor: its base colour and its accent, set by the floor's owner
//     and seen by everyone on that floor.
// A base colour gives the ink its hue and richness; how light or dark each
// surface is stays as designed, so the page reads the same in any colour.

export const OFFICE_INK = [
  "030A16",
  "040C18",
  "06101F",
  "06142A",
  "0A1D35",
  "0C2140",
  "0D213D",
  "0E2340",
  "0F2440",
  "0F2748",
  "10233F",
  "122A4A",
  "132C4D",
  "142C4E",
  "152F52",
  "15315A",
  "163156",
  "16335B",
  "16345C",
  "173254",
  "173357",
  "17365F",
  "1B3A61",
  "1B3A62",
  "1B3C69",
  "1B3E6B",
  "1D3252",
  "1E3A5F",
  "22446F",
  "2C4E7C",
  "30435F",
] as const;
export const OFFICE_ACCENT = ["A8853F", "C6A15B", "D9B878", "E6C98C"] as const;

/** The variables at their defaults, for the head of the office stylesheet. */
export const OFFICE_VARS_CSS = `:root{--o-030a16:#030A16;--o-040c18:#040C18;--o-06101f:#06101F;--o-06142a:#06142A;--o-0a1d35:#0A1D35;--o-0c2140:#0C2140;--o-0d213d:#0D213D;--o-0e2340:#0E2340;--o-0f2440:#0F2440;--o-0f2748:#0F2748;--o-10233f:#10233F;--o-122a4a:#122A4A;--o-132c4d:#132C4D;--o-142c4e:#142C4E;--o-152f52:#152F52;--o-15315a:#15315A;--o-163156:#163156;--o-16335b:#16335B;--o-16345c:#16345C;--o-173254:#173254;--o-173357:#173357;--o-17365f:#17365F;--o-1b3a61:#1B3A61;--o-1b3a62:#1B3A62;--o-1b3c69:#1B3C69;--o-1b3e6b:#1B3E6B;--o-1d3252:#1D3252;--o-1e3a5f:#1E3A5F;--o-22446f:#22446F;--o-2c4e7c:#2C4E7C;--o-30435f:#30435F;--o-a8853f:#A8853F;--o-c6a15b:#C6A15B;--o-d9b878:#D9B878;--o-e6c98c:#E6C98C;}`;

export type OfficeLook = { id: string; name: string; base: string; accent: string };

/** Ready-made looks. The first is the office as it was drawn. */
export const OFFICE_LOOKS: OfficeLook[] = [
  { id: "harbour", name: "Harbour", base: "#0A1D35", accent: "#C6A15B" },
  { id: "slate", name: "Slate", base: "#1A2027", accent: "#C9B27A" },
  { id: "evergreen", name: "Evergreen", base: "#0C2A22", accent: "#D2B36A" },
  { id: "oxblood", name: "Oxblood", base: "#2B0D16", accent: "#D6B36E" },
  { id: "plum", name: "Plum", base: "#1F1233", accent: "#D4B483" },
  { id: "midnight", name: "Midnight", base: "#0A0C14", accent: "#BFCDE0" },
];

const HEX = /^#[0-9a-f]{6}$/i;
export const isHex = (v: unknown): v is string => typeof v === "string" && HEX.test(v);

type Hsl = [number, number, number];

function toHsl(hex: string): Hsl {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h =
    max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function toHex([h, s, l]: Hsl): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const c = (v: number) =>
    Math.round(Math.max(0, Math.min(1, v)) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${c(f(0))}${c(f(8))}${c(f(4))}`.toUpperCase();
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const REF = toHsl("#0A1D35");

/** An ink colour as it is under a base colour: the base's hue and richness,
 *  the ink's own depth (a darker base deepens it a little, never flattens it). */
export function inkUnder(ink: string, base: string): string {
  const [h, s, l] = toHsl(base);
  const [, si, li] = toHsl(ink.startsWith("#") ? ink : `#${ink}`);
  const rich = REF[1] > 0 ? s / REF[1] : 1;
  const depth = clamp(l / REF[2], 0.62, 1.2);
  return toHex([h, clamp(si * rich, 0, 1), clamp(li * depth, 0, 1)]);
}

function mix(hex: string, with_: string, share: number): string {
  const a = parseInt(hex.slice(1), 16);
  const b = parseInt(with_.slice(1), 16);
  const ch = (shift: number) =>
    Math.round(((a >> shift) & 255) * (1 - share) + ((b >> shift) & 255) * share)
      .toString(16)
      .padStart(2, "0");
  return `#${ch(16)}${ch(8)}${ch(0)}`.toUpperCase();
}

/** An accent is read as words on the ink, so one too dark to read is lifted
 *  until it can be (its hue and richness kept). */
export function readable(accent: string): string {
  const [h, s, l] = toHsl(accent);
  return l >= 0.56 ? accent.toUpperCase() : toHex([h, Math.min(s, 0.8), 0.6]);
}

/** The four accents from one: a shade under it and two tints over it. */
export function accentsFrom(accent: string): Record<(typeof OFFICE_ACCENT)[number], string> {
  const a = readable(accent);
  return {
    A8853F: mix(a, "#000000", 0.16),
    C6A15B: a,
    D9B878: mix(a, "#FFFFFF", 0.26),
    E6C98C: mix(a, "#FFFFFF", 0.46),
  };
}

/** The variables a look sets. Nothing for the default base or accent. */
export function lookVars(look: {
  base?: string | null;
  accent?: string | null;
}): Record<string, string> {
  const out: Record<string, string> = {};
  if (isHex(look.base) && look.base.toUpperCase() !== "#0A1D35")
    for (const ink of OFFICE_INK) out[`--o-${ink.toLowerCase()}`] = inkUnder(ink, look.base);
  if (isHex(look.accent) && look.accent.toUpperCase() !== "#C6A15B")
    for (const [k, v] of Object.entries(accentsFrom(look.accent)))
      out[`--o-${k.toLowerCase()}`] = v;
  return out;
}

const ALL = [...OFFICE_INK, ...OFFICE_ACCENT].map((h) => `--o-${h.toLowerCase()}`);

/** Put a look on the page (or take it off, with nothing given). */
export function applyLook(look: { base?: string | null; accent?: string | null } | null): void {
  try {
    const style = document.documentElement.style;
    const vars = look ? lookVars(look) : {};
    for (const name of ALL) {
      if (vars[name]) style.setProperty(name, vars[name]);
      else style.removeProperty(name);
    }
  } catch {}
}

const KEY = "office:look";

/** The visitor's own look, as they left it in this browser. */
export function myLook(): { base: string; accent: string } | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    return v && isHex(v.base) && isHex(v.accent) ? { base: v.base, accent: v.accent } : null;
  } catch {
    return null;
  }
}

export function keepMyLook(look: { base: string; accent: string } | null): void {
  try {
    if (look) localStorage.setItem(KEY, JSON.stringify(look));
    else localStorage.removeItem(KEY);
  } catch {}
}
