// A member's own look on the office's own host (James 2026-12-01: "The Drip
// designer. Load the entire thing ... here it is reskinned with all the
// tools"). The same look Weered's "Change your drip" makes (lib/shellDesign.ts
// ShellLook), kept on the account apart from their Weered look
// (uiPrefs.officeLook), and painted onto the office's own settings:
//
//   colours        the office's base and accent (lib/officeLooks.ts): the
//                  colourways at the office are its own looks
//   corners, type  data-office-shape, data-office-font (components/office/shapeCss.ts)
//   bars           data-office-bars (off | solid | slant) and --o-bar
//   behind         data-office-backdrop: sky is the window onto the weather
//                  (components/office/WeatherWindow.tsx), or grid, or plain
//   the rest       stars, drifting clouds, frames, side buttons, lines,
//                  texture, size: data-office-* (components/office/lookCss.ts)
//   effects        drawn by components/shell/ShellAmbient.tsx
import type { ShellLook } from "./shellDesign";
import { OFFICE_LOOKS, isHex, keepMyLook } from "./officeLooks";

/** The office as it is drawn before anyone changes anything. */
export const OFFICE_LOOK: ShellLook = {
  theme: "nebula",
  palette: "custom",
  accent: OFFICE_LOOKS[0].accent,
  accent2: "",
  base: OFFICE_LOOKS[0].base,
  bars: "solid",
  barColor: "",
  font: "default",
  stars: true,
  skyMotion: true,
  frames: true,
  density: "comfortable",
  shape: "soft",
  buttons: "tile",
  lines: "soft",
  texture: "glass",
  backdrop: "sky",
  fx: "none",
  fxIntensity: 1,
  fxSymbol: "✦",
  fxImage: "",
  fxPicture: false,
  fxFront: false,
};

/** The page hears this when a member's office look is painted. */
export const OFFICE_LOOK_EVENT = "office:member-look";

/** What an office look saves to the account. */
export function officeLookSave(l: ShellLook): Record<string, unknown> {
  return {
    palette: "custom",
    accent: l.accent,
    base: l.base && isHex(l.base) ? l.base : OFFICE_LOOK.base,
    bars: l.bars,
    barColor: l.barColor || "none",
    font: l.font,
    stars: l.stars,
    skyMotion: l.skyMotion,
    frames: l.frames,
    density: l.density,
    shape: l.shape,
    buttons: l.buttons,
    lines: l.lines,
    texture: l.texture,
    backdrop: l.backdrop,
    fx: l.fx,
    fxIntensity: l.fxIntensity,
    fxSymbol: l.fxSymbol,
    fxImage: l.fxImage || "none",
    fxPicture: l.fxPicture,
    fxFront: l.fxFront,
  };
}

let lastColours = "";

/** Paint a look onto the office. Only non-default choices are written. Its
 *  colours only when `colours`: a visitor's own pick from the Look menu stands
 *  until a member's saved look, or their designing, says otherwise. */
export function paintOfficeLook(l: ShellLook, colours: boolean) {
  if (typeof document === "undefined") return;
  const d = document.documentElement;
  const attr = (name: string, v: string | false | undefined, dflt?: string) => {
    if (v && v !== dflt) d.setAttribute(name, v);
    else d.removeAttribute(name);
  };
  attr("data-office-shape", l.shape, "soft");
  attr("data-office-font", l.font, "default");
  attr("data-office-bars", l.bars, "solid");
  attr("data-office-buttons", l.buttons, "tile");
  attr("data-office-lines", l.lines, "soft");
  attr("data-office-texture", l.texture, "glass");
  attr("data-office-backdrop", l.backdrop, "sky");
  attr("data-office-stars", !l.stars && "off");
  attr("data-office-sky-still", !l.skyMotion && "1");
  attr("data-office-frames", !l.frames && "off");
  if (l.density) d.setAttribute("data-weered-density", l.density);
  if (isHex(l.barColor)) d.style.setProperty("--o-bar", l.barColor);
  else d.style.removeProperty("--o-bar");
  // Colours go through the office's own looks, so a firm's floor still wears
  // the firm's whatever the member chose.
  const base = l.base && isHex(l.base) ? l.base : OFFICE_LOOK.base!;
  const accent = isHex(l.accent) ? l.accent : OFFICE_LOOK.accent;
  const key = `${base}${accent}`.toUpperCase();
  if (colours && key !== lastColours) {
    lastColours = key;
    const stock = key === `${OFFICE_LOOK.base}${OFFICE_LOOK.accent}`.toUpperCase();
    keepMyLook(stock ? null : { base, accent });
    window.dispatchEvent(new CustomEvent("office:look"));
  }
  window.dispatchEvent(new CustomEvent(OFFICE_LOOK_EVENT));
}
