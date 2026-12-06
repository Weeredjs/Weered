"use client";

// Doing up your own office (James 2026-12-06: "because it is YOUR office you
// can jazz it up a bit"; 11-30: "decorating like it is their god damn cubicle
// full of beanie babies"). A wall, a colour, something moving, and a shelf of
// little things everyone who walks in sees. Saved with the office (api
// lib/myOffice.ts cleanLook); the colour is the room's own accent.

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import LobbyAmbient from "../LobbyAmbient";
import type { EffectId } from "@/lib/lobbyLayout";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";
export const LOOK_SAVED = "office:look-saved";

export type OfficeLook = {
  wall: string;
  tint: string;
  fx: string;
  amount: number;
  shelf: string[];
};
const EMPTY: OfficeLook = { wall: "none", tint: "", fx: "none", amount: 0.9, shelf: [] };

/** Our own walls: drawn, never a picture from somewhere else. */
export const WALLS: { id: string; name: string; css: string }[] = [
  { id: "none", name: "The sky", css: "transparent" },
  { id: "navy", name: "Navy", css: "linear-gradient(160deg,#0a1d35,#14305a 60%,#0a1d35)" },
  { id: "dusk", name: "Dusk", css: "linear-gradient(170deg,#1b1035,#47235e 55%,#c8664f)" },
  { id: "forest", name: "Forest", css: "linear-gradient(165deg,#0d2418,#1f4a33 60%,#0b1a12)" },
  { id: "sunrise", name: "Sunrise", css: "linear-gradient(170deg,#24153a,#a8456b 55%,#f0a861)" },
  { id: "slate", name: "Slate", css: "linear-gradient(160deg,#1d232b,#3a4350)" },
  { id: "plum", name: "Plum", css: "radial-gradient(120% 90% at 20% 10%,#5b2a6e,#1a0f24 70%)" },
  {
    id: "graph",
    name: "Graph paper",
    css: "linear-gradient(rgba(255,255,255,.06) 1px,transparent 1px) 0 0/28px 28px,linear-gradient(90deg,rgba(255,255,255,.06) 1px,transparent 1px) 0 0/28px 28px,#0f2138",
  },
  {
    id: "linen",
    name: "Linen",
    css: "repeating-linear-gradient(45deg,#d9d1c1 0 2px,#cfc6b4 2px 4px)",
  },
  {
    id: "corkboard",
    name: "Corkboard",
    css: "radial-gradient(rgba(0,0,0,.2) 1px,transparent 1.6px) 0 0/9px 9px,radial-gradient(rgba(255,255,255,.1) 1px,transparent 1.6px) 4px 5px/11px 11px,#a47648",
  },
];
const TINTS = [
  "",
  "#ef9f27",
  "#c6a15b",
  "#3b82f6",
  "#22c55e",
  "#ec4899",
  "#a855f7",
  "#ef4444",
  "#14b8a6",
];
const FX: { id: string; name: string }[] = [
  { id: "none", name: "Still" },
  { id: "stars", name: "Stars" },
  { id: "snow", name: "Snow" },
  { id: "fireflies", name: "Fireflies" },
  { id: "embers", name: "Embers" },
  { id: "rain", name: "Rain" },
  { id: "petals", name: "Petals" },
  { id: "bubbles", name: "Bubbles" },
  { id: "symbol", name: "Your shelf, floating" },
];
const AMOUNT = [
  { v: 0.5, name: "A little" },
  { v: 0.9, name: "Some" },
  { v: 1.4, name: "A lot" },
];
/** A shelf to start from; any emoji can be typed in. */
const SHELF_PICKS = [
  "🧸",
  "🪴",
  "☕",
  "🌵",
  "📚",
  "🏆",
  "🐱",
  "🐶",
  "🦆",
  "🌻",
  "🍩",
  "🎧",
  "🕯️",
  "🖼️",
  "🦄",
  "🐢",
  "🍀",
  "🏒",
  "🎣",
  "🚤",
  "🍁",
  "🦞",
  "⛵",
  "🧁",
];
const SHELF_MAX = 8;

/** The office's look, for anyone in it; it reloads when its owner saves. */
export function useOfficeLook(roomId: string, on: boolean): OfficeLook | null {
  const [look, setLook] = useState<OfficeLook | null>(null);
  useEffect(() => {
    if (!on) return;
    let off = false;
    const load = () =>
      fetch(`${API}/office/look/${encodeURIComponent(roomId)}`, { cache: "no-store" })
        .then((r) => r.json())
        .then((j) => !off && setLook(j?.look ? { ...EMPTY, ...j.look } : null))
        .catch(() => {});
    void load();
    // The owner saved, or someone else did and it's been a while.
    const t = setInterval(load, 60_000);
    window.addEventListener(LOOK_SAVED, load);
    return () => {
      off = true;
      clearInterval(t);
      window.removeEventListener(LOOK_SAVED, load);
    };
  }, [roomId, on]);
  return look;
}

/** The wall and what moves in front of it, behind the whole page. */
export function OfficeWall({ look }: { look: OfficeLook | null }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || !look) return null;
  const wall = WALLS.find((x) => x.id === look.wall);
  const moving = look.fx !== "none" && (look.fx !== "symbol" || look.shelf.length > 0);
  if ((!wall || wall.id === "none") && !moving) return null;
  return createPortal(
    <div className="ofc-office-wall" aria-hidden>
      <style>{`.ofc-office-wall{position:fixed;inset:0;z-index:-1;pointer-events:none;overflow:hidden}`}</style>
      {wall && wall.id !== "none" && (
        <div style={{ position: "absolute", inset: 0, background: wall.css }} />
      )}
      {moving && (
        <LobbyAmbient
          effect={look.fx as EffectId}
          accent={look.tint || "#ef9f27"}
          intensity={look.amount * 2.2}
          symbol={look.shelf[0] || "✦"}
          forced
        />
      )}
    </div>,
    document.body,
  );
}

/** The shelf: what's on it, in the office's bar, for everyone. */
export function OfficeShelf({ look }: { look: OfficeLook | null }) {
  if (!look?.shelf.length) return null;
  return (
    <span className="ofc-office-shelf" aria-label="On the shelf">
      {look.shelf.map((x, i) => (
        <span key={`${x}${i}`}>{x}</span>
      ))}
    </span>
  );
}

/** The owner's panel. */
export default function OfficeDecor({
  roomId,
  current,
  onClose,
}: {
  roomId: string;
  current: OfficeLook | null;
  onClose: () => void;
}) {
  const [look, setLook] = useState<OfficeLook>(current || EMPTY);
  const [own, setOwn] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const set = (p: Partial<OfficeLook>) => setLook((l) => ({ ...l, ...p }));
  const toggle = (x: string) =>
    set({
      shelf: look.shelf.includes(x)
        ? look.shelf.filter((y) => y !== x)
        : look.shelf.length >= SHELF_MAX
          ? look.shelf
          : [...look.shelf, x],
    });

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const save = async () => {
    setBusy(true);
    setNote("");
    const r = await fetch(`${API}/office/mine`, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ look }),
    }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return setNote("That didn't save. Try again.");
    window.dispatchEvent(new CustomEvent(LOOK_SAVED, { detail: roomId }));
    onClose();
  };

  return (
    <div className="ofc-decor" role="dialog" aria-label="Decorate your office">
      <style>{CSS}</style>
      {/* What it'll look like, while choosing. */}
      <OfficeWall look={look} />
      <header>
        <b>Decorate your office</b>
        <button type="button" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </header>
      <div className="ofc-decor-body">
        <h4>Wall</h4>
        <div className="ofc-decor-walls">
          {WALLS.map((wl) => (
            <button
              key={wl.id}
              type="button"
              title={wl.name}
              aria-pressed={look.wall === wl.id}
              className={look.wall === wl.id ? "is-on" : ""}
              onClick={() => set({ wall: wl.id })}
            >
              <i
                style={{
                  background: wl.id === "none" ? "linear-gradient(160deg,#6c8fb5,#c9d6e3)" : wl.css,
                }}
              />
              <span>{wl.name}</span>
            </button>
          ))}
        </div>

        <h4>Colour</h4>
        <div className="ofc-decor-tints">
          {TINTS.map((t) => (
            <button
              key={t || "none"}
              type="button"
              title={t || "The floor's own"}
              aria-pressed={look.tint === t}
              className={look.tint === t ? "is-on" : ""}
              style={{ background: t || "conic-gradient(#ef9f27,#3b82f6,#22c55e,#ef9f27)" }}
              onClick={() => set({ tint: t })}
            />
          ))}
          <input
            type="color"
            aria-label="Your own colour"
            value={look.tint || "#ef9f27"}
            onChange={(e) => set({ tint: e.target.value })}
          />
        </div>

        <h4>Something moving</h4>
        <div className="ofc-decor-chips">
          {FX.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={look.fx === f.id}
              className={look.fx === f.id ? "is-on" : ""}
              onClick={() => set({ fx: f.id })}
            >
              {f.name}
            </button>
          ))}
        </div>
        {look.fx !== "none" && (
          <div className="ofc-decor-chips" style={{ marginTop: 6 }}>
            {AMOUNT.map((a) => (
              <button
                key={a.v}
                type="button"
                aria-pressed={look.amount === a.v}
                className={look.amount === a.v ? "is-on" : ""}
                onClick={() => set({ amount: a.v })}
              >
                {a.name}
              </button>
            ))}
          </div>
        )}

        <h4>
          Your shelf{" "}
          <span>
            {look.shelf.length} of {SHELF_MAX}
          </span>
        </h4>
        <p className="ofc-decor-note">Everyone who walks in sees it, beside your name.</p>
        <div className="ofc-decor-shelf">
          {SHELF_PICKS.map((x) => (
            <button
              key={x}
              type="button"
              aria-pressed={look.shelf.includes(x)}
              className={look.shelf.includes(x) ? "is-on" : ""}
              onClick={() => toggle(x)}
            >
              {x}
            </button>
          ))}
        </div>
        <div className="ofc-decor-own">
          <input
            value={own}
            maxLength={16}
            placeholder="Or type any emoji"
            onChange={(e) => setOwn(e.target.value)}
          />
          <button
            type="button"
            disabled={!own.trim() || look.shelf.length >= SHELF_MAX}
            onClick={() => {
              toggle(own.trim());
              setOwn("");
            }}
          >
            Add
          </button>
        </div>
        {look.shelf.length > 0 && (
          <div className="ofc-decor-mine">
            {look.shelf.map((x, i) => (
              <button key={`${x}${i}`} type="button" title="Take it off" onClick={() => toggle(x)}>
                {x}
              </button>
            ))}
          </div>
        )}
      </div>
      <footer>
        {note && <span className="ofc-decor-err">{note}</span>}
        <button type="button" onClick={() => setLook(EMPTY)}>
          Clear it all
        </button>
        <button type="button" className="is-main" disabled={busy} onClick={() => void save()}>
          {busy ? "Saving…" : "Save"}
        </button>
      </footer>
    </div>
  );
}

const CSS = `
.ofc-decor{position:fixed;top:96px;right:16px;bottom:16px;z-index:9050;width:min(380px,calc(100vw - 24px));display:flex;flex-direction:column;border-radius:14px;color:#EEF3F9;
  background:linear-gradient(180deg,#132c4d,#0e2340);border:1px solid rgba(239,159,39,.4);box-shadow:0 24px 60px rgba(0,0,0,.55);overflow:hidden}
.ofc-decor header{display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid rgba(255,255,255,.08)}
.ofc-decor header b{font-size:16px}
.ofc-decor header button{appearance:none;background:none;border:none;color:rgba(170,186,206,.95);font-size:20px;cursor:pointer}
.ofc-decor-body{flex:1;overflow-y:auto;padding:4px 14px 14px;scrollbar-width:thin}
.ofc-decor h4{margin:14px 0 7px;font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;color:rgba(170,186,206,.9);display:flex;gap:8px}
.ofc-decor h4 span{letter-spacing:0;text-transform:none;opacity:.8}
.ofc-decor-note{margin:-3px 0 7px;font-size:12px;color:rgba(170,186,206,.85)}
.ofc-decor-walls{display:grid;grid-template-columns:repeat(5,1fr);gap:6px}
.ofc-decor-walls button{appearance:none;cursor:pointer;background:none;border:1px solid transparent;border-radius:9px;padding:3px;color:inherit;font:inherit;display:flex;flex-direction:column;gap:3px;align-items:center}
.ofc-decor-walls button i{display:block;width:100%;aspect-ratio:1.3;border-radius:6px;border:1px solid rgba(255,255,255,.15)}
.ofc-decor-walls button span{font-size:10.5px;opacity:.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.ofc-decor-walls button.is-on{border-color:#EF9F27}
.ofc-decor-tints{display:flex;gap:7px;flex-wrap:wrap;align-items:center}
.ofc-decor-tints button{appearance:none;cursor:pointer;width:26px;height:26px;border-radius:50%;border:2px solid rgba(255,255,255,.2)}
.ofc-decor-tints button.is-on{border-color:#fff;box-shadow:0 0 0 2px #EF9F27}
.ofc-decor-tints input{width:30px;height:28px;padding:0;border:none;background:none;cursor:pointer}
.ofc-decor-chips{display:flex;flex-wrap:wrap;gap:5px}
.ofc-decor-chips button,.ofc-decor-own button,.ofc-decor footer button{appearance:none;cursor:pointer;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.05);color:#EEF3F9;border-radius:999px;padding:5px 11px;font:inherit;font-size:12.5px;font-weight:600}
.ofc-decor-chips button.is-on{border-color:#EF9F27;background:rgba(239,159,39,.18);color:#F6C36A}
.ofc-decor-shelf{display:grid;grid-template-columns:repeat(8,1fr);gap:4px}
.ofc-decor-shelf button{appearance:none;cursor:pointer;font-size:20px;line-height:1;padding:6px 0;border-radius:8px;border:1px solid transparent;background:rgba(255,255,255,.04)}
.ofc-decor-shelf button.is-on{border-color:#EF9F27;background:rgba(239,159,39,.18)}
.ofc-decor-own{display:flex;gap:6px;margin-top:8px}
.ofc-decor-own input{flex:1;appearance:none;background:rgba(0,0,0,.28);border:1px solid rgba(255,255,255,.16);color:#EEF3F9;border-radius:8px;padding:6px 10px;font:inherit;font-size:13px}
.ofc-decor-own button:disabled,.ofc-decor footer button:disabled{opacity:.55}
.ofc-decor-mine{display:flex;gap:4px;margin-top:8px;padding:6px 8px;border-radius:10px;background:rgba(0,0,0,.25)}
.ofc-decor-mine button{appearance:none;cursor:pointer;background:none;border:none;font-size:22px;line-height:1;padding:2px}
.ofc-decor footer{display:flex;align-items:center;justify-content:flex-end;gap:8px;padding:10px 14px;border-top:1px solid rgba(255,255,255,.08)}
.ofc-decor footer button.is-main{border-color:#EF9F27;background:#EF9F27;color:#14121F;font-weight:800}
.ofc-decor-err{margin-right:auto;font-size:12px;color:#F2A49C}
`;
