"use client";

// The Look tab of "Your office" (Customize) on the office's own host (James 2026-12-01:
// "The Drip designer. Load the entire thing ... here it is reskinned with all
// the tools"). Weered's own controls (./ShellDesignPanels.tsx,
// ./ShellLookControls.tsx), painting the office (lib/officeLook.ts): its looks
// for colourways, a base and an accent of the member's own, section bars,
// Weered's type, the window, clouds and stars, frames, corners, side buttons,
// lines, texture, effects and size. Weered's theme switch and second colour
// are left out: the office is its own theme.
import { chip, label } from "../lobby-design/designerKit";
import { alpha } from "../composer/ui";
import { NEBULA_FONTS, NEBULA_FONT_IDS, paletteColours } from "../../lib/uiPrefs";
import { editLook, type ShellLook } from "../../lib/shellDesign";
import { OFFICE_LOOKS } from "../../lib/officeLooks";
import { OFFICE_LOOK } from "../../lib/officeLook";
import { EffectControls, StructureControls } from "./ShellLookControls";
import { DeviceSwitches, SIZES, SectionBars, Toggle } from "./ShellDesignPanels";

const colourInput: React.CSSProperties = {
  position: "absolute",
  inset: 0,
  opacity: 0,
  cursor: "pointer",
};

export default function OfficeLookTab({ accent, look }: { accent: string; look: ShellLook }) {
  const base = (look.base || OFFICE_LOOK.base!).toUpperCase();
  const mine = look.accent.toUpperCase();
  const c = paletteColours("custom", look.accent, "");
  return (
    <div>
      <div style={label}>Colours</div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 7 }}>
        {OFFICE_LOOKS.map((l) => {
          const on = base === l.base.toUpperCase() && mine === l.accent.toUpperCase();
          return (
            <button
              key={l.id}
              type="button"
              aria-pressed={on}
              onClick={() => editLook({ palette: "custom", base: l.base, accent: l.accent })}
              style={{
                minHeight: 54,
                padding: "8px 9px",
                borderRadius: 10,
                textAlign: "left",
                cursor: "pointer",
                color: "#F1F5FA",
                background: `radial-gradient(120% 120% at 100% 100%, ${alpha(l.accent, 0.35)}, transparent 60%), ${l.base}`,
                border: `1px solid ${on ? l.accent : "rgba(255,255,255,.1)"}`,
                boxShadow: on ? `0 0 0 3px ${alpha(l.accent, 0.3)}` : "none",
              }}
            >
              <i
                style={{
                  display: "block",
                  width: 9,
                  height: 9,
                  borderRadius: 9,
                  marginBottom: 7,
                  background: l.accent,
                }}
              />
              <span style={{ fontWeight: 700, fontSize: 12.5 }}>{l.name}</span>
            </button>
          );
        })}
      </div>
      <div style={{ display: "flex", gap: 6, marginTop: 7 }}>
        {(
          [
            ["Base", look.base || OFFICE_LOOK.base!, (v: string) => editLook({ base: v }, "base")],
            ["Accent", look.accent, (v: string) => editLook({ accent: v }, "accent")],
          ] as const
        ).map(([name, value, set]) => (
          <label
            key={name}
            style={{
              ...chip(false, accent),
              flex: 1,
              position: "relative",
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <i
              style={{
                width: 14,
                height: 14,
                borderRadius: 99,
                background: value,
                boxShadow: "0 0 0 1px rgba(255,255,255,.25)",
              }}
            />
            Your {name.toLowerCase()} ✎
            <input
              type="color"
              value={value}
              onChange={(e) => set(e.target.value)}
              aria-label={`Your ${name.toLowerCase()} colour`}
              style={colourInput}
            />
          </label>
        ))}
      </div>
      <div style={{ fontSize: 11, opacity: 0.5, marginTop: 6, lineHeight: 1.4 }}>
        A firm&apos;s own floor wears its firm&apos;s colours. Yours show everywhere else.
      </div>

      <SectionBars accent={accent} look={look} deep={c.b} />

      <div style={label}>Type</div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
        {NEBULA_FONT_IDS.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => editLook({ font: f })}
            style={{
              ...chip(look.font === f, accent),
              fontFamily: NEBULA_FONTS[f].stack,
              fontSize: 13,
              padding: "8px 4px",
            }}
          >
            {NEBULA_FONTS[f].name}
          </button>
        ))}
      </div>

      <Toggle
        on={look.skyMotion}
        accent={accent}
        onClick={() => editLook({ skyMotion: !look.skyMotion })}
        title="Moving clouds"
        blurb="The window's clouds drift with the wind. Rain and snow fall either way."
      />
      <Toggle
        on={look.stars}
        accent={accent}
        onClick={() => editLook({ stars: !look.stars })}
        title="Stars at night"
        blurb="On a clear night the window shows the stars."
      />
      <Toggle
        on={look.frames}
        accent={accent}
        onClick={() => editLook({ frames: !look.frames })}
        title="Frosted panels"
        blurb="A pane of frosted glass behind each column. Off, everything floats on the window."
      />
      <EffectControls accent={accent} look={look} c={c} />
      <StructureControls accent={accent} look={look} c={c} />

      <div style={{ ...label, marginTop: 12 }}>Size</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
        {SIZES.map((z) => (
          <button
            key={z.id}
            type="button"
            aria-pressed={look.density === z.id}
            title={z.blurb}
            onClick={() => editLook({ density: z.id })}
            style={{ ...chip(look.density === z.id, accent), padding: "7px 4px" }}
          >
            {z.name}
          </button>
        ))}
      </div>
      <DeviceSwitches accent={accent} />
      <div style={{ fontSize: 11, opacity: 0.5, marginTop: 12, lineHeight: 1.45 }}>
        Your look here is your own and comes with you on any device. It never changes how Weered
        looks to you.
      </div>
    </div>
  );
}
