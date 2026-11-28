"use client";

// The builder's Palette card: hand-made palettes, the harmonies of whatever
// accent is on, a shuffle, and three pickers (accent, second colour, base).
// Every change lands on the space at once (SpaceTheme paints it).
import React, { useState } from "react";
import type { LobbyLayout } from "../../lib/lobbyLayout";
import { PALETTE_PICKS, harmonies, shuffled, type Palette } from "../../lib/palettes";

export default function PalettePod({
  layout,
  set,
  accent,
}: {
  layout: LobbyLayout;
  set: (fn: (l: LobbyLayout) => LobbyLayout) => void;
  accent: string;
}) {
  const th = layout.theme;
  const cur = { accent: th.accent || accent, accent2: th.accent2 || "", base: th.base || "" };
  const [spin, setSpin] = useState(1);
  const apply = (pl: Partial<Palette>) => {
    const { name: _name, ...colours } = pl;
    set((l) => ({ ...l, theme: { ...l.theme, ...colours } }));
  };

  return (
    <div style={{ display: "grid", gap: 14, paddingTop: 8 }}>
      <Strip
        p={{ name: "Now", ...cur, accent2: cur.accent2 || cur.accent, base: cur.base || "#0b0b12" }}
        big
      />

      <div style={{ display: "flex", gap: 8 }}>
        <button
          type="button"
          onClick={() => {
            const n = spin + 1;
            setSpin(n);
            apply(shuffled((Date.now() % 100000) + n));
          }}
          style={btn(accent, true)}
        >
          🎲 Shuffle
        </button>
        <button
          type="button"
          onClick={() => apply({ accent2: undefined, base: undefined })}
          style={btn(accent, false)}
          title="Back to colours made from the accent"
        >
          Reset base
        </button>
      </div>

      <div>
        <div style={lbl}>Your colours</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 8 }}>
          <Pick label="Accent" value={cur.accent} onChange={(v) => apply({ accent: v })} />
          <Pick
            label="Second"
            value={cur.accent2 || cur.accent}
            onChange={(v) => apply({ accent2: v })}
          />
          <Pick label="Base" value={cur.base || "#0b0b12"} onChange={(v) => apply({ base: v })} />
        </div>
      </div>

      <div>
        <div style={lbl}>Goes with your accent</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0,1fr))", gap: 8 }}>
          {harmonies(cur.accent).map((h) => (
            <button key={h.name} type="button" onClick={() => apply(h)} style={tile}>
              <Strip p={h} />
            </button>
          ))}
        </div>
      </div>

      <div>
        <div style={lbl}>Palettes</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0,1fr))", gap: 8 }}>
          {PALETTE_PICKS.map((h) => (
            <button key={h.name} type="button" onClick={() => apply(h)} style={tile}>
              <Strip p={h} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function Strip({ p, big }: { p: Palette; big?: boolean }) {
  return (
    <div
      style={{
        position: "relative",
        height: big ? 64 : 44,
        borderRadius: 12,
        overflow: "hidden",
        background: `radial-gradient(120% 140% at 0% 0%, ${p.accent}cc 0%, transparent 55%), radial-gradient(120% 140% at 100% 100%, ${p.accent2}aa 0%, transparent 55%), ${p.base}`,
        border: "1px solid rgba(255,255,255,.1)",
        display: "flex",
        alignItems: "flex-end",
        padding: "0 10px 6px",
        boxSizing: "border-box",
      }}
    >
      <span
        style={{
          fontSize: 11,
          fontWeight: 900,
          letterSpacing: ".06em",
          color: "#fff",
          textShadow: "0 1px 4px #000",
        }}
      >
        {p.name}
      </span>
      <span style={{ marginLeft: "auto", display: "flex", gap: 4 }}>
        {[p.accent, p.accent2, p.base].map((c, i) => (
          <i
            key={i}
            style={{
              width: 12,
              height: 12,
              borderRadius: 99,
              background: c,
              border: "1px solid rgba(255,255,255,.4)",
              display: "block",
            }}
          />
        ))}
      </span>
    </div>
  );
}

function Pick({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const [text, setText] = useState(value);
  React.useEffect(() => setText(value), [value]);
  return (
    <label style={{ display: "grid", gap: 4, fontSize: 11, color: "rgba(243,244,246,.6)" }}>
      {label}
      <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <input
          type="color"
          value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#8b5cf6"}
          onChange={(e) => onChange(e.target.value)}
          style={{
            width: 30,
            height: 30,
            border: "none",
            background: "none",
            padding: 0,
            cursor: "pointer",
          }}
        />
        <input
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (/^#[0-9a-f]{6}$/i.test(e.target.value)) onChange(e.target.value.toLowerCase());
          }}
          maxLength={7}
          spellCheck={false}
          style={{
            width: "100%",
            minWidth: 0,
            padding: "6px 7px",
            borderRadius: 8,
            border: "1px solid rgba(255,255,255,.12)",
            background: "rgba(0,0,0,.35)",
            color: "inherit",
            fontSize: 12,
            fontFamily: "monospace",
          }}
        />
      </span>
    </label>
  );
}

const lbl: React.CSSProperties = {
  fontSize: 10,
  fontWeight: 800,
  letterSpacing: ".12em",
  textTransform: "uppercase",
  color: "rgba(243,244,246,.5)",
  marginBottom: 8,
};
const tile: React.CSSProperties = {
  padding: 0,
  border: "none",
  background: "none",
  cursor: "pointer",
  borderRadius: 12,
};
const btn = (accent: string, on: boolean): React.CSSProperties => ({
  flex: 1,
  padding: "9px 12px",
  borderRadius: 999,
  border: `1px solid ${on ? accent : "rgba(255,255,255,.14)"}`,
  background: on ? `${accent}33` : "rgba(255,255,255,.04)",
  color: "#fff",
  fontWeight: 800,
  fontSize: 12,
  cursor: "pointer",
});
