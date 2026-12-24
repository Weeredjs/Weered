// The viewer's UI preferences: site theme and colour, their own layout, and
// the first-run setup state. Stored in this browser for instant paint (the boot
// script in app/layout.tsx reads it before first paint) and on the account
// (GET/PATCH /profile/me/ui) so the browser and the desktop app agree.
// The API whitelists the same fields: apps/api/src/lib/uiPrefs.ts.
import type { ShellLayout } from "./shellLayout";
import { isGuestSession } from "./guestSession";
import { MY_COLOR_KEY } from "./avatarColor";

/** Every site theme id. The boot script, ThemeRestore, the dock and the
 *  settings sheets all validate against this one list. */
export const SITE_THEME_IDS = [
  "nebula",
  "press",
  "broadcast",
  "ishimura",
  "slate",
  "zinc",
  "stone",
  "gray",
] as const;
export type SiteThemeId = (typeof SITE_THEME_IDS)[number];
export const isSiteTheme = (v: unknown): v is SiteThemeId =>
  typeof v === "string" && (SITE_THEME_IDS as readonly string[]).includes(v);

export type NamedPalette =
  | "violet"
  | "ocean"
  | "ember"
  | "aurora"
  | "graphite"
  | "void"
  | "blizzard";
/** A named colourway, or "custom": one colour the viewer picked (`accent`). */
export type Palette = NamedPalette | "custom";
export type RailSection = "card" | "nav" | "presence" | "favs" | "recent";
/** Nebula's display face: titles, labels and buttons. */
export type NebulaFont = "default" | "condensed" | "serif" | "stencil" | "clean" | "mono";
/** Corners: round (Nebula's own), soft, square (all corners), cut (chamfered). */
export type ShellShape = "round" | "soft" | "square" | "cut";
/** The side buttons (Crew, Friends, DMs, Panel): styles/99-nebula-buttons.css. */
/** Size (Change your drip → Size; James 2026-11-16: "a few settings"). The
 *  shell's columns draw larger or smaller (styles/00-base.css); "comfortable"
 *  is Standard, the name kept so saved looks still read. */
export type Density = "roomy" | "comfortable" | "compact" | "dense";
export const DENSITIES: Density[] = ["roomy", "comfortable", "compact", "dense"];
/** A new account's size (James 2026-12-08: "on the compact setting"). */
export const DEFAULT_DENSITY: Density = "compact";
export const isDensity = (v: unknown): v is Density =>
  typeof v === "string" && (DENSITIES as string[]).includes(v);
export type RailButtons = "tile" | "chevron" | "cut" | "pill";
/** Line weight: soft glow hairlines, or hard crisp edges. */
export type ShellLines = "soft" | "hard";
/** What the cards are made of. */
export type ShellTexture = "glass" | "grid" | "lines" | "dots" | "solid";
/** What's behind the glass. */
export type ShellBackdrop = "sky" | "grid" | "plain";
/** A moving effect behind everything (components/LobbyAmbient.tsx). */
export type ShellFx =
  | "none"
  | "snow"
  | "blizzard"
  | "embers"
  | "rain"
  | "petals"
  | "bubbles"
  | "fireflies"
  | "matrix"
  | "symbol";

export type UiPrefs = {
  theme?: SiteThemeId;
  palette?: Palette;
  stars?: boolean;
  /** Nebula's sky drifts (clouds, aurora, star field, shooting stars). Off
   *  unless chosen: the sky holds still and its bright stars still twinkle. */
  skyMotion?: boolean;
  /** The glass frame around each column (the rails and the centre). Off lets
   *  the modules float on the sky (James 2026-11-15). On unless chosen. */
  frames?: boolean;
  /** Size (Change your drip → Size): the shell drawn larger or smaller.
   *  "comfortable" is Standard (James 2026-11-16: "a few settings"). */
  /** Size, larger or smaller (Density below). */
  density?: Density;
  rail?: { order: RailSection[]; hidden: RailSection[] };
  /** The viewer's own layout (lib/shellLayout.ts); absent = stock. */
  shell?: ShellLayout;
  /** The same member's sidebars on the office's own host (lib/officeShell.ts),
   *  kept apart from `shell` so neither rearranges the other. */
  officeShell?: ShellLayout;
  /** The same member's look on the office's own host (lib/officeLook.ts): the
   *  look fields below and the office's base colour, kept apart so neither
   *  repaints the other. */
  officeLook?: Partial<UiPrefs> & { base?: string };
  /** At the office: the member's own place in the menu (components/office/OfficeNav.tsx). */
  officeHome?: { label: string; floor: string };
  /** The custom colourway's colour, when palette is "custom". */
  accent?: string;
  /** Your colour's second colour, for a two-colour gradient ("none" clears it). */
  accent2?: string;
  /** Section bars under Nebula: none, solid, or Classic's slant (2026-11-02). */
  bars?: "off" | "solid" | "slant";
  /** The bars' own colour ("none" follows the colourway). */
  barColor?: string;
  font?: NebulaFont;
  shape?: ShellShape;
  buttons?: RailButtons;
  lines?: ShellLines;
  texture?: ShellTexture;
  backdrop?: ShellBackdrop;
  fx?: ShellFx;
  fxIntensity?: number;
  fxSymbol?: string;
  /** Your own uploaded picture for the symbol effect (api /profile/symbol/upload),
   *  or "none" once forgotten. */
  fxImage?: string;
  /** The symbol effect floats that picture instead of the characters. */
  fxPicture?: boolean;
  /** The effect floats over the page instead of behind the glass. */
  fxFront?: boolean;
  setup?: "done" | "skipped";
  setupAt?: string;
};

export const PREFS_KEY = "weered:ui-prefs:v1";

/** Everyone's look until they pick their own: the one on the weered account
 *  (James 2026-10-31: "make the default theme the one on the Weered account
 *  currently. It has curved square edges"). Nebula, violet #8b5cf6, soft
 *  corners, glass on the sky, stars, no effect. The sky holds still (James
 *  2026-11-08: "Can we have the background animation off by default. Stars
 *  are fine."). */
export const DEFAULT_LOOK: UiPrefs = {
  theme: "nebula",
  palette: "custom",
  accent: "#8b5cf6",
  font: "default",
  shape: "soft",
  buttons: "tile",
  lines: "soft",
  texture: "glass",
  backdrop: "sky",
  stars: true,
  skyMotion: false,
  frames: true,
  density: DEFAULT_DENSITY,
  fx: "none",
  fxIntensity: 1,
  fxSymbol: "✦",
  fxFront: false,
};
/** The look fields a clean slate resets (layouts and setup state stay). */
export const LOOK_FIELDS = Object.keys(DEFAULT_LOOK) as (keyof UiPrefs)[];
/** Bumped to put every browser back on DEFAULT_LOOK once ("Clean slate",
 *  2026-10-31); the boot script in app/layout.tsx does it before first paint. */
export const LOOK_EPOCH = "2026-10-31";
export const LOOK_EPOCH_KEY = "weered:look-epoch";
export const PREFS_EVENT = "weered:ui-prefs";
const THEME_KEY = "weered_theme_v2";
const SETTINGS_KEY = "weered:settings:v0";
const API = process.env.NEXT_PUBLIC_API_BASE || "http://127.0.0.1:4000";

/** The Nebula colourways. `a` is the accent, `b` the deep accent, `c` the
 *  second glow, `ink` the glass cards sit on, `on` the text on an accent fill;
 *  the stylesheet (styles/95-nebula.css) carries the same values. */
export type PaletteColours = {
  name: string;
  tagline: string;
  a: string;
  b: string;
  c: string;
  hi: string;
  bg: string;
  ink: string;
  on: string;
  /** A light colourway: dark text on white glass (styles/99-nebula-blizzard.css). */
  light?: boolean;
};
export const PALETTES: Record<NamedPalette, PaletteColours> = {
  violet: {
    name: "Violet",
    tagline: "Weered's own. Deep space purple.",
    a: "#8b5cf6",
    b: "#7c3aed",
    c: "#312e81",
    hi: "#c4b5fd",
    bg: "#07060f",
    ink: "#0d0b1c",
    on: "#ffffff",
  },
  ocean: {
    name: "Ocean",
    tagline: "Cold blue, open water.",
    a: "#38bdf8",
    b: "#0284c7",
    c: "#1e3a8a",
    hi: "#bae6fd",
    bg: "#040a12",
    ink: "#080f1c",
    on: "#ffffff",
  },
  ember: {
    name: "Ember",
    tagline: "Warm coals, late nights.",
    a: "#fb923c",
    b: "#ea580c",
    c: "#7f1d1d",
    hi: "#fed7aa",
    bg: "#0d0705",
    ink: "#180d0a",
    on: "#ffffff",
  },
  aurora: {
    name: "Aurora",
    tagline: "Green sky, violet edge.",
    a: "#34d399",
    b: "#059669",
    c: "#4c1d95",
    hi: "#a7f3d0",
    bg: "#040d0b",
    ink: "#081513",
    on: "#ffffff",
  },
  graphite: {
    name: "Graphite",
    tagline: "Mid grey, no colour.",
    a: "#d6dae2",
    b: "#8a909c",
    c: "#606572",
    hi: "#f1f3f6",
    bg: "#2c2e34",
    ink: "#42454e",
    on: "#15161a",
  },
  void: {
    name: "Void",
    tagline: "Near black. Lights low.",
    a: "#e2e4e9",
    b: "#787c86",
    c: "#2c2e36",
    hi: "#f4f5f7",
    bg: "#040405",
    ink: "#111114",
    on: "#0b0b0d",
  },
  blizzard: {
    name: "Blizzard",
    tagline: "White out. Hard lines.",
    a: "#0284c7",
    b: "#0369a1",
    c: "#bfdbfe",
    hi: "#0c4a6e",
    bg: "#e9eff5",
    ink: "#ffffff",
    on: "#ffffff",
    light: true,
  },
};
/** Blizzard (the white one) is offered once its stylesheet is in. */
export const BLIZZARD_READY = true;
export const PALETTE_IDS = (Object.keys(PALETTES) as NamedPalette[]).filter(
  (id) => id !== "blizzard" || BLIZZARD_READY,
);

export const NEBULA_FONTS: Record<NebulaFont, { name: string; stack: string }> = {
  default: { name: "Weered", stack: "var(--font-rajdhani), 'Rajdhani', system-ui, sans-serif" },
  condensed: { name: "Condensed", stack: "var(--font-barlow), 'Barlow Condensed', sans-serif" },
  serif: { name: "Serif", stack: "var(--font-cormorant), Georgia, serif" },
  stencil: { name: "Stencil", stack: "var(--font-saira-stencil), Bahnschrift, sans-serif" },
  clean: { name: "Clean", stack: "'Inter', 'Segoe UI', system-ui, sans-serif" },
  mono: { name: "Terminal", stack: "'Cascadia Code', 'JetBrains Mono', Consolas, monospace" },
};
export const NEBULA_FONT_IDS = Object.keys(NEBULA_FONTS) as NebulaFont[];

export const isHexColour = (v: unknown): v is string =>
  typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);

export function hexRgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function rgbHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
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
export function hslHex(h: number, s: number, l: number): string {
  s = Math.max(0, Math.min(1, s));
  l = Math.max(0, Math.min(1, l));
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return (
    "#" +
    [f(0), f(8), f(4)]
      .map((x) =>
        Math.round(x * 255)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}
export function luminance(hex: string): number {
  const [r, g, b] = hexRgb(hex).map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The text colour that reads on a section bar of this colour. */
export function barTextOn(hex: string): string {
  return luminance(hex) > 0.5 ? "#111114" : "#ffffff";
}

/**
 * The same rule as source text, for the boot script in app/layout.tsx. That
 * script paints the look before any module has loaded, so it can't import this
 * file; it used to set the bar's colour and leave the text to the colourway's
 * own "text on an accent", which on Void and Graphite is near-black. A dark
 * bar of your own choosing then had black titles on every load after the
 * first of a session (James's second account, 2026-11-13).
 * test/bootPaint.test.ts runs this and barTextOn on the same colours.
 */
export const BAR_TEXT_ON_JS =
  "function(h){var n=parseInt(h.slice(1),16),f=function(v){v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)};return 0.2126*f(n>>16&255)+0.7152*f(n>>8&255)+0.0722*f(n&255)>0.5?'#111114':'#ffffff'}";

/** A whole colourway from one colour: deep accent, second glow, light tint,
 *  and a near-black sky tinted with the same hue. A second colour (accent2,
 *  2026-11-02) takes over the deep accent and the second glow, so gradients
 *  and the sky run between the two. */
export function customPalette(accent: string, accent2?: string | null): PaletteColours {
  const [h, s, l] = rgbHsl(...hexRgb(isHexColour(accent) ? accent : "#8b5cf6"));
  const a = hslHex(h, s, Math.min(0.74, Math.max(0.52, l)));
  const two = isHexColour(accent2) ? rgbHsl(...hexRgb(accent2 as string)) : null;
  return {
    name: "Custom",
    tagline: "Your own colour.",
    a,
    b: two
      ? hslHex(two[0], Math.min(1, two[1] * 1.05), Math.max(0.36, Math.min(0.58, two[2])))
      : hslHex(h, Math.min(1, s * 1.05), Math.max(0.3, Math.min(0.62, l) - 0.12)),
    c: two ? hslHex(two[0], two[1] * 0.75, 0.24) : hslHex((h + 330) % 360, s * 0.75, 0.22),
    hi: hslHex(h, Math.min(1, s * 0.9 + 0.1), 0.86),
    bg: hslHex(h, s * 0.45, 0.035),
    ink: hslHex(h, s * 0.4, 0.075),
    on: luminance(a) > 0.5 ? "#111114" : "#ffffff",
  };
}

/** The colours for any colourway, custom included. */
export function paletteColours(
  palette?: Palette | null,
  accent?: string | null,
  accent2?: string | null,
): PaletteColours {
  if (palette === "custom") return customPalette(accent || "", accent2);
  return PALETTES[(palette && palette in PALETTES ? palette : "violet") as NamedPalette];
}

const NB_VARS = [
  "--nb-a",
  "--nb-b",
  "--nb-c",
  "--nb-hi",
  "--nb-bg",
  "--nb-ink",
  "--nb-ink-2",
  "--nb-on",
  "--nb-mute",
];
/** Where the boot script (app/layout.tsx) finds a custom colourway's tokens. */
export const NB_CUSTOM_KEY = "weered:nb-custom";

/** The Nebula tokens for a colourway, written the way the stylesheet writes
 *  them (channels as "r g b"). */
export function nebulaVars(c: PaletteColours): Record<string, string> {
  const ch = (hex: string) => hexRgb(hex).join(" ");
  const [h, s] = rgbHsl(...hexRgb(c.a));
  return {
    "--nb-a": ch(c.a),
    "--nb-b": ch(c.b),
    "--nb-c": ch(c.c),
    "--nb-hi": c.hi,
    "--nb-bg": c.bg,
    "--nb-ink": ch(c.ink),
    "--nb-ink-2": ch(hslHex(h, s * 0.4, 0.05)),
    "--nb-on": c.on,
    "--nb-mute": ch(hslHex(h, 0.25, 0.85)),
  };
}

export function readUiPrefs(): UiPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    const p = raw ? JSON.parse(raw) : null;
    return p && typeof p === "object" ? (p as UiPrefs) : {};
  } catch {
    return {};
  }
}

/** Paint the prefs onto <html> and nothing else: Design mode previews a look
 *  with this before it is saved. The office host keeps its forced theme. */
export function paintUiPrefs(p: UiPrefs) {
  if (typeof document === "undefined") return;
  const d = document.documentElement;
  if (p.theme && !d.hasAttribute("data-pro-host")) d.setAttribute("data-weered-theme", p.theme);
  d.setAttribute("data-weered-palette", p.palette || "violet");
  for (const k of NB_VARS) d.style.removeProperty(k);
  if (p.palette === "custom") {
    const vars = nebulaVars(customPalette(p.accent || "", p.accent2));
    for (const [k, v] of Object.entries(vars)) d.style.setProperty(k, v);
  }
  // Section bars (99-nebula-bars.css): their colour, and readable text on it.
  if (p.bars === "solid" || p.bars === "slant") d.setAttribute("data-weered-bars", p.bars);
  else d.removeAttribute("data-weered-bars");
  if (isHexColour(p.barColor)) {
    d.style.setProperty("--nb-bar", p.barColor as string);
    d.style.setProperty("--nb-bar-on", barTextOn(p.barColor as string));
  } else {
    d.style.removeProperty("--nb-bar");
    d.style.removeProperty("--nb-bar-on");
  }
  if (p.font && p.font !== "default") d.setAttribute("data-weered-font", p.font);
  else d.removeAttribute("data-weered-font");
  // Structure: only the non-default choices are written.
  const attr = (name: string, v: string | undefined, dflt: string) => {
    if (v && v !== dflt) d.setAttribute(name, v);
    else d.removeAttribute(name);
  };
  attr("data-weered-shape", p.shape, "round");
  attr("data-weered-buttons", p.buttons, "tile");
  attr("data-weered-lines", p.lines, "soft");
  attr("data-weered-texture", p.texture, "glass");
  attr("data-weered-backdrop", p.backdrop, "sky");
  if (p.stars === false) d.setAttribute("data-weered-stars", "off");
  else d.removeAttribute("data-weered-stars");
  if (p.skyMotion === true) d.setAttribute("data-weered-sky-motion", "on");
  else d.removeAttribute("data-weered-sky-motion");
  if (p.frames === false) d.setAttribute("data-weered-frames", "off");
  else d.removeAttribute("data-weered-frames");
  // Reply All's size comes from its own look (lib/officeLook.ts paintOfficeLook).
  if (isDensity(p.density) && !d.hasAttribute("data-pro-host"))
    d.setAttribute("data-weered-density", p.density);
}

/** Paint the prefs onto <html> and remember the look where the boot script
 *  and the older settings read it. */
export function applyUiPrefs(p: UiPrefs) {
  if (typeof document === "undefined") return;
  paintUiPrefs(p);
  try {
    if (p.palette === "custom")
      localStorage.setItem(
        NB_CUSTOM_KEY,
        JSON.stringify(nebulaVars(customPalette(p.accent || "", p.accent2))),
      );
    else localStorage.removeItem(NB_CUSTOM_KEY);
  } catch {}
  const pro = document.documentElement.hasAttribute("data-pro-host");
  if (p.theme && !pro) {
    try {
      localStorage.setItem(THEME_KEY, p.theme);
      const raw = localStorage.getItem(SETTINGS_KEY);
      const cur = raw ? JSON.parse(raw) : {};
      localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({ ...cur, theme: p.theme, ...(p.density ? { density: p.density } : {}) }),
      );
    } catch {}
  }
}

export type AccountSave = "ok" | "too_large" | "failed";

function pushToAccount(patch: UiPrefs): Promise<AccountSave> {
  // A guest has no account to save to: their look stays in this browser.
  if (isGuestSession()) return Promise.resolve("ok");
  return fetch(`${API}/profile/me/ui`, {
    credentials: "include",
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prefs: patch }),
  })
    .then((r) => (r.ok ? "ok" : r.status === 413 ? "too_large" : "failed") as AccountSave)
    .catch(() => "failed" as AccountSave);
}

/** Merge a change into the stored prefs, paint it, tell listeners, and save
 *  it to the account unless `local` is set. Returns the merged prefs. */
export function saveUiPrefs(patch: UiPrefs, opts: { local?: boolean } = {}): UiPrefs {
  const next = { ...readUiPrefs(), ...patch };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {}
  applyUiPrefs(next);
  try {
    window.dispatchEvent(new CustomEvent(PREFS_EVENT, { detail: next }));
  } catch {}
  if (!opts.local) void pushToAccount(patch);
  return next;
}

/** Save to the account first and, once it has confirmed, here too: a change
 *  the account refused must not show as saved in this browser only, to be
 *  undone by the next sync. */
export async function saveUiPrefsToAccount(patch: UiPrefs): Promise<AccountSave> {
  const res = await pushToAccount(patch);
  if (res === "ok") saveUiPrefs(patch, { local: true });
  return res;
}

/** Whose prefs these are: the account they were last pulled for. Another
 *  account's look, layout and answered setup must not become a new account's
 *  (2026-11-01: an account made in James's browser skipped the start prompt,
 *  because his own setup state was still here). */
export const PREFS_OWNER_KEY = "weered:ui-prefs:owner";

/** The account signed in to this browser, if any. */
function signedInId(): string | null {
  try {
    return JSON.parse(localStorage.getItem("weered_user") || "null")?.id || null;
  } catch {
    return null;
  }
}

/** True when the prefs here were pulled for the account signed in now. */
export function prefsAreMine(): boolean {
  const me = signedInId();
  try {
    return !!me && localStorage.getItem(PREFS_OWNER_KEY) === me;
  } catch {
    return false;
  }
}

/** The setup state belongs to the account alone: it is never taken from a
 *  browser, which may have answered it for someone else. */
function withoutSetup(p: UiPrefs): UiPrefs {
  const rest = { ...p };
  delete rest.setup;
  delete rest.setupAt;
  return rest;
}

/** Store these as the whole of this browser's prefs, paint them, tell listeners. */
function replaceUiPrefs(next: UiPrefs): UiPrefs {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {}
  applyUiPrefs(next);
  try {
    window.dispatchEvent(new CustomEvent(PREFS_EVENT, { detail: next }));
  } catch {}
  return next;
}

/** Pull the account's prefs and lay them over this browser's. Prefs another
 *  account left here are dropped first: this one starts from Weered's look,
 *  with none of their layout, colour or setup. Returns the result, or null
 *  when signed out or offline. `ifChanged` leaves the page alone when the
 *  account says what is already here. */
export async function pullUiPrefs(opts: { ifChanged?: boolean } = {}): Promise<UiPrefs | null> {
  // A guest has no account prefs: their look stays in this browser, and so
  // does the owner of the prefs here.
  if (isGuestSession()) return null;
  try {
    const r = await fetch(`${API}/profile/me/ui`, { credentials: "include" });
    if (!r.ok) return null;
    const j = await r.json();
    const me = signedInId();
    let owner: string | null = null;
    try {
      owner = localStorage.getItem(PREFS_OWNER_KEY);
    } catch {}
    const foreign = !!owner && !!me && owner !== me;
    const local = foreign ? { ...DEFAULT_LOOK } : withoutSetup(readUiPrefs());
    if (!j?.prefs && !foreign && Object.keys(local).length) {
      // Nothing on the account yet: seed it from this browser's look.
      fetch(`${API}/profile/me/ui`, {
        credentials: "include",
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prefs: local }),
      }).catch(() => {});
    }
    const mine = readUiPrefs();
    const theirs = j?.prefs ? { ...local, ...(j.prefs as UiPrefs) } : local;
    const same =
      opts.ifChanged && !foreign && JSON.stringify({ ...mine, ...theirs }) === JSON.stringify(mine);
    const next = same ? mine : replaceUiPrefs(theirs);
    try {
      if (foreign) localStorage.removeItem(MY_COLOR_KEY);
      if (me) localStorage.setItem(PREFS_OWNER_KEY, me);
    } catch {}
    return next;
  } catch {
    return null;
  }
}
