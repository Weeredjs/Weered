"use client";

// Design mode for the viewer's own Weered: the sidebars and Home, the way a
// lobby has Design mode. A working draft (layout + look) with undo and redo,
// painted live on the real shell, then saved to the account or thrown away.
// One store, so the left rail, the right panel, Home and the design panels
// all draw the same draft.

import { useSyncExternalStore } from "react";
import {
  SHELL_MAX_CHARS,
  railFromShell,
  sanitizeShell,
  shellFromPrefs,
  stockShell,
  type ShellLayout,
} from "./shellLayout";
import {
  PREFS_EVENT,
  PREFS_KEY,
  isDensity,
  isHexColour,
  isSiteTheme,
  paintUiPrefs,
  readUiPrefs,
  saveUiPrefsToAccount,
  NEBULA_FONT_IDS,
  PALETTE_IDS,
  type Density,
  type NebulaFont,
  type Palette,
  type RailButtons,
  type ShellBackdrop,
  type ShellFx,
  type ShellLines,
  type ShellShape,
  type ShellTexture,
  type AccountSave,
  type SiteThemeId,
  type UiPrefs,
} from "./uiPrefs";
import { officeShellFromPrefs, onOfficeHost } from "./officeShell";
import { OFFICE_LOOK, officeLookSave, paintOfficeLook } from "./officeLook";

/** The layout the prefs hold for the host this is: on the office's own host a
 *  member's sidebars are their own thing (lib/officeShell.ts), kept apart
 *  from their Weered. */
const layoutFromPrefs = (p: UiPrefs): ShellLayout =>
  onOfficeHost() ? officeShellFromPrefs(p) : shellFromPrefs(p);

export type ShellLook = {
  theme: SiteThemeId;
  palette: Palette;
  accent: string;
  /** Your colour's second colour ("" for none): a two-colour gradient. */
  accent2: string;
  /** Section bars under Nebula (99-nebula-bars.css). */
  bars: "off" | "solid" | "slant";
  /** The bars' colour ("" follows the colourway). */
  barColor: string;
  font: NebulaFont;
  stars: boolean;
  /** The sky drifts; off unless chosen (lib/uiPrefs.ts skyMotion). */
  skyMotion: boolean;
  /** The frame around each column; off floats the modules (uiPrefs frames). */
  frames: boolean;
  density: Density;
  shape: ShellShape;
  /** The side buttons' shape (styles/99-nebula-buttons.css). */
  buttons: RailButtons;
  lines: ShellLines;
  texture: ShellTexture;
  backdrop: ShellBackdrop;
  fx: ShellFx;
  fxIntensity: number;
  fxSymbol: string;
  /** Your uploaded picture ("" for none) and whether it floats instead of fxSymbol. */
  fxImage: string;
  fxPicture: boolean;
  fxFront: boolean;
  /** At the office only: its base colour (lib/officeLook.ts). */
  base?: string;
};

/** Only a picture the symbol upload wrote (api routes/uploads.ts). */
export const isSymbolPicture = (v: unknown): v is string =>
  typeof v === "string" && /^https?:\/\/[^/]+\/symbols\/[A-Za-z0-9_]+-\d+\.webp$/.test(v);

const SHAPES: ShellShape[] = ["round", "soft", "square", "cut"];
const BUTTONS: RailButtons[] = ["tile", "chevron", "cut", "pill"];
const TEXTURES: ShellTexture[] = ["glass", "grid", "lines", "dots", "solid"];
const BACKDROPS: ShellBackdrop[] = ["sky", "grid", "plain"];
export const SHELL_FX: ShellFx[] = [
  "none",
  "snow",
  "blizzard",
  "embers",
  "rain",
  "petals",
  "bubbles",
  "fireflies",
  "matrix",
  "symbol",
];
export type ShellSnap = { layout: ShellLayout; look: ShellLook };

export type ShellDesignState = {
  designing: boolean;
  draft: ShellSnap | null;
  /** What was saved when this session started; Discard goes back to it. */
  base: ShellSnap | null;
  selected: string | null;
  saving: "idle" | "saving" | "saved" | "error";
  canUndo: boolean;
  canRedo: boolean;
  /** The saved layout: what the shell draws outside Design mode. */
  saved: ShellLayout;
  /** The saved look (null before the browser has read it). */
  savedLook: ShellLook | null;
  /** A layout shown for a moment and never saved: the start prompt draws
   *  each choice behind itself as it's pointed at. */
  preview: ShellLayout | null;
};

/** The unsaved draft, per account in this browser, so a second account on
 *  the same machine never picks up someone else's. */
function draftKey(): string {
  let id = "";
  try {
    id = String(JSON.parse(localStorage.getItem("weered_user") || "null")?.id || "");
  } catch {}
  return `weered:${onOfficeHost() ? "office-" : ""}shell-draft:v1:${id}`;
}
let past: ShellSnap[] = [];
let future: ShellSnap[] = [];
const INITIAL: ShellDesignState = {
  designing: false,
  draft: null,
  base: null,
  selected: null,
  saving: "idle",
  canUndo: false,
  canRedo: false,
  saved: stockShell(),
  savedLook: null,
  preview: null,
};
let state: ShellDesignState = INITIAL;
const listeners = new Set<() => void>();

function set(patch: Partial<ShellDesignState>) {
  state = { ...state, ...patch, canUndo: past.length > 0, canRedo: future.length > 0 };
  listeners.forEach((l) => l());
}

let started = false;
function ensureStarted() {
  if (started || typeof window === "undefined") return;
  started = true;
  const refresh = () => {
    const prefs = readUiPrefs();
    const saved = layoutFromPrefs(prefs);
    const savedLook = lookFromPrefs(prefs);
    // At the office the saved look is what the office wears, outside Design
    // mode; its colours only when the member saved some.
    if (onOfficeHost() && !state.designing) paintOfficeLook(savedLook, !!prefs.officeLook?.base);
    if (
      JSON.stringify(saved) !== JSON.stringify(state.saved) ||
      JSON.stringify(savedLook) !== JSON.stringify(state.savedLook)
    )
      set({ saved, savedLook });
  };
  refresh();
  window.addEventListener(PREFS_EVENT, refresh);
  window.addEventListener("storage", (e) => {
    if (!e.key || e.key === PREFS_KEY) refresh();
  });
}

function subscribe(cb: () => void) {
  ensureStarted();
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** The whole Design mode state. The server render (and hydration) sees the
 *  stock layout; the viewer's own arrives right after. */
export function useShellDesign(): ShellDesignState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => INITIAL,
  );
}

/** The layout the shell draws right now: the draft while designing, else
 *  the saved one. */
export function useShellLayout(): ShellLayout {
  const s = useShellDesign();
  return s.preview ?? (s.designing && s.draft ? s.draft.layout : s.saved);
}

/** Show a layout without saving it, or stop (null). */
export function previewShellLayout(layout: ShellLayout | null) {
  ensureStarted();
  set({ preview: layout });
}

/** The look right now: the draft's while designing, else the saved one. */
export function useShellLook(): ShellLook | null {
  const s = useShellDesign();
  return s.designing && s.draft ? s.draft.look : s.savedLook;
}

export function lookFromPrefs(p: UiPrefs): ShellLook {
  // At the office: the member's office look, over how the office is drawn.
  if (onOfficeHost()) return cleanLook(p.officeLook, OFFICE_LOOK);
  let theme: SiteThemeId = "nebula";
  if (p.theme && isSiteTheme(p.theme)) theme = p.theme;
  else {
    const attr = document.documentElement.getAttribute("data-weered-theme");
    if (isSiteTheme(attr)) theme = attr;
  }
  return {
    theme,
    palette: p.palette || "custom",
    accent: isHexColour(p.accent) ? p.accent : "#8b5cf6",
    accent2: isHexColour(p.accent2) ? p.accent2 : "",
    bars: p.bars === "solid" || p.bars === "slant" ? p.bars : "off",
    barColor: isHexColour(p.barColor) ? p.barColor : "",
    font: p.font || "default",
    stars: p.stars !== false,
    skyMotion: p.skyMotion === true,
    frames: p.frames !== false,
    shape: p.shape || "soft",
    buttons: p.buttons && BUTTONS.includes(p.buttons) ? p.buttons : "tile",
    lines: p.lines || "soft",
    texture: p.texture || "glass",
    backdrop: p.backdrop || "sky",
    fx: p.fx || "none",
    fxIntensity: typeof p.fxIntensity === "number" ? p.fxIntensity : 1,
    fxSymbol: p.fxSymbol || "✦",
    fxImage: isSymbolPicture(p.fxImage) ? p.fxImage : "",
    fxPicture: p.fxPicture === true,
    fxFront: p.fxFront === true,
    // Settings → Display keeps density in its own store; what's on the page
    // is the truth when the prefs don't say.
    density: isDensity(p.density)
      ? p.density
      : (() => {
          const a = document.documentElement.getAttribute("data-weered-density");
          return isDensity(a) ? a : "comfortable";
        })(),
  };
}

function cleanLook(raw: any, base: ShellLook): ShellLook {
  const r = raw && typeof raw === "object" ? raw : {};
  return {
    theme: isSiteTheme(r.theme) ? r.theme : base.theme,
    palette:
      r.palette === "custom" || (PALETTE_IDS as string[]).includes(r.palette)
        ? r.palette
        : base.palette,
    accent: isHexColour(r.accent) ? r.accent : base.accent,
    accent2: r.accent2 === "" || isHexColour(r.accent2) ? r.accent2 : base.accent2,
    bars: r.bars === "off" || r.bars === "solid" || r.bars === "slant" ? r.bars : base.bars,
    barColor: r.barColor === "" || isHexColour(r.barColor) ? r.barColor : base.barColor,
    font: (NEBULA_FONT_IDS as string[]).includes(r.font) ? r.font : base.font,
    stars: typeof r.stars === "boolean" ? r.stars : base.stars,
    skyMotion: typeof r.skyMotion === "boolean" ? r.skyMotion : base.skyMotion,
    frames: typeof r.frames === "boolean" ? r.frames : base.frames,
    density: isDensity(r.density) ? r.density : base.density,
    shape: SHAPES.includes(r.shape) ? r.shape : base.shape,
    buttons: BUTTONS.includes(r.buttons) ? r.buttons : base.buttons,
    lines: r.lines === "hard" || r.lines === "soft" ? r.lines : base.lines,
    texture: TEXTURES.includes(r.texture) ? r.texture : base.texture,
    backdrop: BACKDROPS.includes(r.backdrop) ? r.backdrop : base.backdrop,
    fx: SHELL_FX.includes(r.fx) ? r.fx : base.fx,
    fxIntensity:
      typeof r.fxIntensity === "number" && Number.isFinite(r.fxIntensity)
        ? Math.max(0.2, Math.min(1.5, r.fxIntensity))
        : base.fxIntensity,
    fxFront: typeof r.fxFront === "boolean" ? r.fxFront : base.fxFront,
    ...(base.base !== undefined || typeof r.base === "string"
      ? { base: typeof r.base === "string" && /^#[0-9a-f]{6}$/i.test(r.base) ? r.base : base.base }
      : {}),
    fxSymbol:
      typeof r.fxSymbol === "string" && r.fxSymbol.trim() ? r.fxSymbol.slice(0, 24) : base.fxSymbol,
    fxImage: r.fxImage === "" || isSymbolPicture(r.fxImage) ? r.fxImage : base.fxImage,
    fxPicture: typeof r.fxPicture === "boolean" ? r.fxPicture : base.fxPicture,
  };
}

/** At the office a look paints the office (lib/officeLook.ts); elsewhere, Weered. */
const paintLook = (l: ShellLook) => {
  if (onOfficeHost()) paintOfficeLook(l, true);
  else paintUiPrefs({ ...l });
};

/** The tab the designer opens on: Customize on Reply All opens it on Look
 *  (James 2026-12-05). Read once by components/shell/ShellDesigner.tsx. */
let openOn: "sections" | "layouts" | "look" | "" = "";
export function takeDesignTab(): "sections" | "layouts" | "look" | "" {
  const t = openOn;
  openOn = "";
  return t;
}

export function startDesign(tab?: "sections" | "layouts" | "look") {
  if (typeof window === "undefined") return;
  if (tab) openOn = tab;
  if (state.designing) return;
  ensureStarted();
  const prefs = readUiPrefs();
  const base: ShellSnap = { layout: layoutFromPrefs(prefs), look: lookFromPrefs(prefs) };
  // Resume a draft left unsaved in this browser, if it was made from what is
  // saved now. A draft from before a later save (setup, another device,
  // Settings) would quietly undo it, so it goes.
  let draft = base;
  try {
    const raw = localStorage.getItem(draftKey());
    const j = raw ? JSON.parse(raw) : null;
    const layout = j && j.basedOn === JSON.stringify(base) ? sanitizeShell(j.layout) : null;
    if (layout) draft = { layout, look: cleanLook(j.look, base.look) };
    else if (raw) localStorage.removeItem(draftKey());
  } catch {}
  past = [];
  future = [];
  document.documentElement.setAttribute("data-weered-shell-design", "1");
  set({ designing: true, base, draft, selected: null, saving: "idle" });
  paintLook(draft.look);
}

/** Leave Design mode. Unsaved work stays as a draft in this browser; the
 *  look goes back to what is saved. */
export function stopDesign() {
  if (!state.designing) return;
  document.documentElement.removeAttribute("data-weered-shell-design");
  if (state.base) paintLook(state.base.look);
  set({ designing: false, selected: null });
}

function persistDraft(d: ShellSnap) {
  try {
    localStorage.setItem(draftKey(), JSON.stringify({ ...d, basedOn: JSON.stringify(state.base) }));
  } catch {}
}

function commit(next: ShellSnap, persist = true) {
  if (!state.draft || JSON.stringify(next.look) !== JSON.stringify(state.draft.look))
    paintLook(next.look);
  if (persist) persistDraft(next);
  set({ draft: next, saving: state.saving === "saving" ? "saving" : "idle" });
}

let lastMerge: { key: string; at: number } | null = null;

/** Change the draft. Changes sharing a `merge` key within a second and a
 *  half (a colour picker being dragged, a field being typed in) make one
 *  undo step. */
export function editDraft(fn: (s: ShellSnap) => ShellSnap, merge?: string) {
  const cur = state.draft;
  if (!cur) return;
  const next = fn(cur);
  if (next === cur) return;
  const now = Date.now();
  const joined = !!merge && lastMerge?.key === merge && now - lastMerge.at < 1500;
  lastMerge = merge ? { key: merge, at: now } : null;
  if (!joined) {
    past.push(cur);
    if (past.length > 80) past.shift();
  }
  future = [];
  commit(next);
}

export const editLayout = (fn: (l: ShellLayout) => ShellLayout, merge?: string) =>
  editDraft((s) => {
    const layout = fn(s.layout);
    return layout === s.layout ? s : { ...s, layout };
  }, merge);

export const editLook = (patch: Partial<ShellLook>, merge?: string) =>
  editDraft((s) => ({ ...s, look: { ...s.look, ...patch } }), merge);

export function undo() {
  const prev = past.pop();
  if (!prev || !state.draft) return;
  lastMerge = null;
  future.push(state.draft);
  commit(prev);
}

export function redo() {
  const next = future.pop();
  if (!next || !state.draft) return;
  lastMerge = null;
  past.push(state.draft);
  commit(next);
}

export function selectItem(key: string | null) {
  if (state.selected !== key) set({ selected: key });
}

export function isDirty(s: ShellDesignState = state): boolean {
  return !!(s.designing && s.draft && s.base && JSON.stringify(s.draft) !== JSON.stringify(s.base));
}

/** Save the draft to the account. "ok" once the account has it. */
export async function saveDesign(): Promise<AccountSave> {
  const raw = state.draft;
  if (!raw) return "failed";
  // Settings are kept as typed while designing; what's saved is cleaned
  // (a half-written link goes), and the draft becomes exactly that.
  const d: ShellSnap = { ...raw, layout: sanitizeShell(raw.layout) ?? raw.layout };
  if (JSON.stringify(d.layout).length > SHELL_MAX_CHARS) {
    set({ saving: "error" });
    return "too_large";
  }
  set({ saving: "saving" });
  // At the office the sidebars and the look are saved under their own names:
  // the Weered layout and look on the account are left exactly as they are.
  const res = await saveUiPrefsToAccount(
    onOfficeHost() ? { officeShell: d.layout, officeLook: officeLookSave(d.look) } : weeredSave(d),
  );
  if (res !== "ok") {
    set({ saving: "error" });
    return res;
  }
  if (state.draft === raw) {
    try {
      localStorage.removeItem(draftKey());
    } catch {}
    set({ base: d, draft: d, saved: d.layout, saving: "saved" });
  } else {
    // Edited while the save was on its way: what was saved is the new base,
    // and the newer edits stay as the draft.
    set({ base: d, saved: d.layout, saving: "idle" });
    if (state.draft) persistDraft(state.draft);
  }
  return "ok";
}

/** What a Weered save writes: the layout and the whole look. */
function weeredSave(d: ShellSnap): UiPrefs {
  return {
    shell: d.layout,
    rail: railFromShell(d.layout),
    theme: d.look.theme,
    palette: d.look.palette,
    accent: d.look.accent,
    // Cleared ones go as "none": the account merges, so a missing key would keep the old one.
    accent2: d.look.accent2 || "none",
    bars: d.look.bars,
    barColor: d.look.barColor || "none",
    font: d.look.font,
    stars: d.look.stars,
    skyMotion: d.look.skyMotion,
    frames: d.look.frames,
    density: d.look.density,
    shape: d.look.shape,
    buttons: d.look.buttons,
    lines: d.look.lines,
    texture: d.look.texture,
    backdrop: d.look.backdrop,
    fx: d.look.fx,
    fxIntensity: d.look.fxIntensity,
    fxSymbol: d.look.fxSymbol,
    // A forgotten picture goes as "none": the account merges, so a missing key keeps it.
    fxImage: d.look.fxImage || "none",
    fxPicture: d.look.fxPicture,
    fxFront: d.look.fxFront,
  };
}

/** At the office: a member's pick from the bar's Look menu, kept with the
 *  rest of their office look on the account (null is the office's own). */
export function saveOfficeColours(look: { base: string; accent: string } | null) {
  const cur = lookFromPrefs(readUiPrefs());
  return saveUiPrefsToAccount({
    officeLook: officeLookSave({
      ...cur,
      base: look?.base ?? OFFICE_LOOK.base,
      accent: look?.accent ?? OFFICE_LOOK.accent,
    }),
  });
}

export function discardDesign() {
  if (!state.base) return;
  past = [];
  future = [];
  try {
    localStorage.removeItem(draftKey());
  } catch {}
  commit(state.base, false);
  set({ selected: null });
}
