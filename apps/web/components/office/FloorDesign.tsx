"use client";

// Make a floor your firm's own (James 2026-11-30: "Same with inside the
// lobbies or floors for brokerage. Logos."). What the floor's owner changes
// from the floor itself, on the office's own host: its logo, its two colours
// (the accent and the base the whole floor is drawn in), its name and the
// line under it, what moves behind it (the builder's own effects: stars, snow,
// the firm's logo drifting by), what the front desk says to a visitor, and its
// rooms. It
// opens from the floor's Design button (window event OPEN_FLOOR_DESIGN) and
// saves through the lobby's own routes, so who may change a floor is decided
// where it always was. The colours show on the page as they are picked;
// nothing is kept until Save.

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { OFFICE_LOOKS, applyLook, isHex } from "@/lib/officeLooks";
import type { EffectId } from "@/lib/lobbyLayout";
import LobbyAmbient from "../LobbyAmbient";
import { LOOK_EVENT } from "./BarMenus";
import { onVeil } from "@/lib/a11y";

export const OPEN_FLOOR_DESIGN = "office:floor-design";
/** Asks the floor's page for Weered's whole builder (blocks, tabs, effects). */
export const OPEN_FLOOR_BUILDER = "office:floor-builder";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";
const ACCENTS = [
  "#C6A15B",
  "#E07A3F",
  "#D8775E",
  "#5B8FD9",
  "#7FB8A4",
  "#8FD0AE",
  "#B08BD9",
  "#BFCDE0",
];

/** What can move behind a floor: the builder's effects that suit an office. */
const MOTION: { id: EffectId; name: string }[] = [
  { id: "none", name: "Still" },
  { id: "stars", name: "Stars" },
  { id: "snow", name: "Snow" },
  { id: "fireflies", name: "Fireflies" },
  { id: "embers", name: "Embers" },
  { id: "rain", name: "Rain" },
  { id: "petals", name: "Petals" },
  { id: "bubbles", name: "Bubbles" },
  { id: "symbol", name: "Your logo" },
];
const AMOUNT: { v: number; name: string }[] = [
  { v: 0.5, name: "A little" },
  { v: 0.9, name: "Some" },
  { v: 1.4, name: "A lot" },
];
/** The saved amount, as the nearest of the three. */
const nearest = (n: unknown) =>
  typeof n === "number"
    ? AMOUNT.reduce((a, b) => (Math.abs(b.v - n) < Math.abs(a.v - n) ? b : a), AMOUNT[0]).v
    : 0.9;

type Room = { id: string; name: string; description: string };
type Host = {
  on: boolean;
  name: string;
  emoji: string;
  persona: string;
  welcome: boolean;
  welcomeLines: string[];
  [k: string]: unknown;
};

const call = async (path: string, method = "GET", body?: unknown) => {
  const r = await fetch(`${API}${path}`, {
    method,
    credentials: "include",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => null);
  const j = r ? await r.json().catch(() => null) : null;
  return { ok: !!r?.ok && j?.ok !== false, j: j || {} };
};

export default function FloorDesign({ lobbyId }: { lobbyId: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [accent, setAccent] = useState("#C6A15B");
  const [base, setBase] = useState("#0A1D35");
  const [fx, setFx] = useState<EffectId>("none");
  const [amount, setAmount] = useState(0.9);
  const [layout, setLayout] = useState<Record<string, any> | null>(null);
  const [host, setHost] = useState<Host | null>(null);
  const [line, setLine] = useState("");
  const [rooms, setRooms] = useState<Room[]>([]);
  const [newRoom, setNewRoom] = useState("");
  const was = useRef<{ rooms: Record<string, string> }>({ rooms: {} });
  const file = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_FLOOR_DESIGN, show);
    return () => window.removeEventListener(OPEN_FLOOR_DESIGN, show);
  }, []);

  useEffect(() => {
    if (!open) return;
    let off = false;
    setLoading(true);
    setErr("");
    setNote("");
    void (async () => {
      const [l, h] = await Promise.all([
        call(`/lobbies/${encodeURIComponent(lobbyId)}`),
        call(`/lobbies/${encodeURIComponent(lobbyId)}/admin/host`),
      ]);
      if (off) return;
      const lobby = l.j?.lobby || l.j;
      if (!l.ok || !lobby?.id) {
        setErr("This floor's settings couldn't be read. Try again in a moment.");
        setLoading(false);
        return;
      }
      setName(String(lobby.name || ""));
      setDescription(String(lobby.description || ""));
      setLogoUrl(String(lobby.logoUrl || ""));
      setAccent(isHex(lobby.accentColor) ? lobby.accentColor : "#C6A15B");
      const lay = lobby.layout && typeof lobby.layout === "object" ? lobby.layout : null;
      setLayout(lay);
      const b = lay?.theme?.base ?? lay?.theme?.office?.base;
      setBase(isHex(b) ? b : "#0A1D35");
      const e = lay?.theme?.effect;
      setFx(MOTION.some((m) => m.id === e) ? e : "none");
      setAmount(nearest(lay?.theme?.intensity));
      const hc: Host | null = h.ok && h.j?.host ? h.j.host : null;
      setHost(hc);
      setLine(String(hc?.welcomeLines?.[0] || ""));
      const rs: Room[] = (Array.isArray(lobby.rooms) ? lobby.rooms : [])
        .filter((r: any) => r?.id && r.id !== lobby.id)
        .map((r: any) => ({
          id: String(r.id),
          name: String(r.name || "Room"),
          description: String(r.description || ""),
        }));
      setRooms(rs);
      was.current.rooms = Object.fromEntries(rs.map((r) => [r.id, r.description]));
      setLoading(false);
    })();
    return () => {
      off = true;
    };
  }, [open, lobbyId]);

  // The floor wears the colours as they're picked; closing without saving
  // puts back what the floor has (the page's own look listener does that).
  useEffect(() => {
    if (open && !loading) applyLook({ base, accent });
  }, [open, loading, base, accent]);

  const close = () => {
    setOpen(false);
    window.dispatchEvent(new CustomEvent(LOOK_EVENT));
  };

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && !busy && close();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, busy]);

  const upload = async (f: File | undefined) => {
    if (!f) return;
    setErr("");
    if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type))
      return setErr("A logo is a PNG, JPEG, WebP or GIF.");
    if (f.size > 4 * 1024 * 1024) return setErr("That picture is over 4 MB.");
    setBusy(true);
    try {
      const dataUrl: string = await new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result || ""));
        r.onerror = () => rej(new Error("read"));
        r.readAsDataURL(f);
      });
      const up = await call("/lobbies/upload-image", "POST", { image: dataUrl, kind: "logo" });
      if (up.ok && up.j.url) setLogoUrl(String(up.j.url));
      else setErr(up.j.message || "That picture didn't upload.");
    } catch {
      setErr("That picture didn't upload.");
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  };

  const addRoom = async () => {
    const n = newRoom.trim().slice(0, 64);
    if (!n || busy) return;
    setBusy(true);
    setErr("");
    const made = await call("/rooms", "POST", { name: n, lobbyId });
    setBusy(false);
    if (!made.ok || !made.j.room?.id) return setErr(made.j.message || "That room wasn't made.");
    setRooms((r) => [...r, { id: String(made.j.room.id), name: n, description: "" }]);
    was.current.rooms[String(made.j.room.id)] = "";
    setNewRoom("");
  };

  const save = async () => {
    if (busy) return;
    setBusy(true);
    setErr("");
    setNote("");
    const id = encodeURIComponent(lobbyId);
    const fail = (m: string) => {
      setErr(m);
      setBusy(false);
    };
    const brand = await call(`/lobbies/${id}/admin/branding`, "PATCH", {
      name: name.trim(),
      description,
      accentColor: accent,
      logoUrl: logoUrl || null,
    });
    if (!brand.ok) return fail(brand.j.message || "The name, logo and accent weren't saved.");
    // The base colour lives in the floor's layout, beside everything else there.
    const lay = { ...(layout || { v: 1, tabs: [], blocks: [] }) };
    // In the layout's own palette, where Weered's builder keeps it too, so
    // either tool changes the same thing. The default navy is "none set".
    lay.theme = { ...(lay.theme || {}) };
    delete lay.theme.office;
    if (base.toUpperCase() === "#0A1D35") delete lay.theme.base;
    else lay.theme.base = base;
    // What moves behind the floor, in the builder's own fields.
    if (fx === "none") {
      delete lay.theme.effect;
      delete lay.theme.intensity;
      delete lay.theme.symbolLogo;
    } else {
      lay.theme.effect = fx;
      lay.theme.intensity = amount;
      if (fx === "symbol") lay.theme.symbolLogo = true;
      else delete lay.theme.symbolLogo;
    }
    const des = await call(`/lobbies/${id}/admin/design`, "PATCH", {
      layout: lay,
      base: layout ?? null,
    });
    if (!des.ok) return fail(des.j.message || "The colours and motion weren't saved.");
    setLayout(lay);
    if (host && line.trim() !== String(host.welcomeLines?.[0] || "")) {
      const next = {
        ...host,
        welcomeLines: [line.trim(), ...(host.welcomeLines || []).slice(1)].filter(Boolean),
      };
      const h = await call(`/lobbies/${id}/admin/host`, "PATCH", { host: next });
      if (!h.ok) return fail(h.j.message || "The front desk's line wasn't saved.");
      setHost(next);
    }
    for (const r of rooms) {
      if (r.description === was.current.rooms[r.id]) continue;
      const p = await call(`/rooms/${encodeURIComponent(r.id)}`, "PATCH", {
        description: r.description,
      });
      if (!p.ok) return fail(`"${r.name}" wasn't saved.`);
      was.current.rooms[r.id] = r.description;
    }
    setBusy(false);
    setNote("Saved. Reloading the floor…");
    // The whole floor is drawn from these, so it is loaded fresh.
    setTimeout(() => window.location.reload(), 700);
  };

  if (!open) return null;
  return createPortal(
    <div className="ofc-drawer-back" role="presentation" onClick={onVeil(() => !busy && close())}>
      <aside
        className="ofc-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Make this floor yours"
      >
        <div className="ofc-drawer-head">
          <div>
            <div className="ofc-kicker">Your firm&apos;s floor</div>
            <div className="ofc-title">Make it yours</div>
          </div>
          <button
            type="button"
            className="ofc-sheet-close"
            style={{ position: "static" }}
            aria-label="Close"
            onClick={close}
          >
            ×
          </button>
        </div>

        {loading ? (
          <div className="ofc-empty">Reading the floor…</div>
        ) : (
          <div className="ofc-drawer-body">
            <section>
              <h4>Logo</h4>
              <div className="ofc-logo-row">
                <span className="ofc-logo-plate">
                  {logoUrl ? <img src={logoUrl} alt="" /> : (name || "?").charAt(0).toUpperCase()}
                </span>
                <div>
                  <input
                    ref={file}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    hidden
                    onChange={(e) => upload(e.target.files?.[0])}
                  />
                  <button
                    type="button"
                    className="ofc-btn"
                    disabled={busy}
                    onClick={() => file.current?.click()}
                  >
                    {logoUrl ? "Replace" : "Upload a logo"}
                  </button>
                  {logoUrl && (
                    <button
                      type="button"
                      className="ofc-btn is-plain"
                      disabled={busy}
                      onClick={() => setLogoUrl("")}
                    >
                      Remove
                    </button>
                  )}
                  <div className="ofc-menu-note">
                    Square works best. PNG, JPEG or WebP, up to 4 MB.
                  </div>
                </div>
              </div>
            </section>

            <section>
              <h4>Colours</h4>
              <div className="ofc-field-label">Accent: buttons, lines and labels</div>
              <div className="ofc-dots">
                {ACCENTS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`ofc-dot${accent.toUpperCase() === c ? " is-on" : ""}`}
                    style={{ background: c }}
                    aria-label={`Accent ${c}`}
                    aria-pressed={accent.toUpperCase() === c}
                    onClick={() => setAccent(c)}
                  />
                ))}
                <input
                  type="color"
                  value={accent}
                  aria-label="Your own accent"
                  onChange={(e) => isHex(e.target.value) && setAccent(e.target.value)}
                />
              </div>
              <div className="ofc-field-label" style={{ marginTop: 12 }}>
                Base: what the whole floor is drawn in
              </div>
              <div className="ofc-dots">
                {OFFICE_LOOKS.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    className={`ofc-dot is-base${base.toUpperCase() === l.base ? " is-on" : ""}`}
                    style={{ background: l.base }}
                    title={l.name}
                    aria-label={`Base ${l.name}`}
                    aria-pressed={base.toUpperCase() === l.base}
                    onClick={() => setBase(l.base)}
                  />
                ))}
                <input
                  type="color"
                  value={base}
                  aria-label="Your own base"
                  onChange={(e) => isHex(e.target.value) && setBase(e.target.value)}
                />
              </div>
              <div className="ofc-menu-note">The floor behind this panel is wearing them now.</div>
            </section>

            <section>
              <h4>Motion</h4>
              <div className="ofc-field-label">Something moving quietly behind the floor</div>
              <div className="ofc-fx-chips">
                {MOTION.filter((m) => m.id !== "symbol" || !!logoUrl).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`ofc-chip${fx === m.id ? " is-on" : ""}`}
                    aria-pressed={fx === m.id}
                    onClick={() => setFx(m.id)}
                  >
                    {m.name}
                  </button>
                ))}
              </div>
              {fx !== "none" && (
                <>
                  <div className="ofc-fx-chips" style={{ marginTop: 8 }}>
                    {AMOUNT.map((a) => (
                      <button
                        key={a.v}
                        type="button"
                        className={`ofc-chip${amount === a.v ? " is-on" : ""}`}
                        aria-pressed={amount === a.v}
                        onClick={() => setAmount(a.v)}
                      >
                        {a.name}
                      </button>
                    ))}
                  </div>
                  <div className="ofc-fx-try" aria-hidden>
                    <LobbyAmbient
                      key={`${fx}:${amount}`}
                      effect={fx}
                      accent={accent}
                      intensity={amount * 2.2}
                      image={fx === "symbol" && logoUrl ? logoUrl : undefined}
                      forced
                    />
                  </div>
                  <div className="ofc-menu-note">
                    A sample. The floor wears it once you save. Anyone who has turned motion off on
                    their own computer sees the floor still.
                  </div>
                </>
              )}
            </section>

            <section>
              <h4>Name and line</h4>
              <label className="ofc-field-label" htmlFor="ofc-fd-name">
                Firm name
              </label>
              <input
                id="ofc-fd-name"
                className="ofc-text"
                value={name}
                maxLength={60}
                onChange={(e) => setName(e.target.value)}
              />
              <label className="ofc-field-label" htmlFor="ofc-fd-desc" style={{ marginTop: 10 }}>
                The line under it
              </label>
              <textarea
                id="ofc-fd-desc"
                className="ofc-text"
                rows={2}
                value={description}
                maxLength={400}
                onChange={(e) => setDescription(e.target.value)}
              />
            </section>

            {host && (
              <section>
                <h4>Front desk</h4>
                <label className="ofc-field-label" htmlFor="ofc-fd-line">
                  What it says to a visitor ({"{name}"} is theirs)
                </label>
                <textarea
                  id="ofc-fd-line"
                  className="ofc-text"
                  rows={3}
                  value={line}
                  maxLength={160}
                  onChange={(e) => setLine(e.target.value)}
                />
              </section>
            )}

            <section>
              <h4>Rooms</h4>
              {rooms.map((r) => (
                <div key={r.id} className="ofc-room-row">
                  <b>{r.name}</b>
                  <input
                    className="ofc-text"
                    value={r.description}
                    maxLength={200}
                    placeholder="What this room is for"
                    aria-label={`What ${r.name} is for`}
                    onChange={(e) =>
                      setRooms((all) =>
                        all.map((x) => (x.id === r.id ? { ...x, description: e.target.value } : x)),
                      )
                    }
                  />
                </div>
              ))}
              <div className="ofc-room-row">
                <input
                  className="ofc-text"
                  value={newRoom}
                  maxLength={64}
                  placeholder="A new room's name"
                  aria-label="A new room's name"
                  onChange={(e) => setNewRoom(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && addRoom()}
                />
                <button
                  type="button"
                  className="ofc-btn"
                  disabled={busy || !newRoom.trim()}
                  onClick={addRoom}
                >
                  Add room
                </button>
              </div>
            </section>
          </div>
        )}

        <div className="ofc-drawer-foot">
          {err && (
            <span role="alert" style={{ color: "#E9A39E" }}>
              {err}
            </span>
          )}
          {note && <span>{note}</span>}
          <span style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
            <button
              type="button"
              className="ofc-btn is-plain"
              disabled={busy}
              title="A home page of blocks, tabs and effects, in the full builder"
              onClick={() => {
                close();
                window.dispatchEvent(new CustomEvent(OPEN_FLOOR_BUILDER));
              }}
            >
              Full builder
            </button>
            <button type="button" className="ofc-btn is-plain" disabled={busy} onClick={close}>
              Close
            </button>
            <button
              type="button"
              className="ofc-btn is-main"
              disabled={busy || loading}
              onClick={save}
            >
              {busy ? "Saving…" : "Save"}
            </button>
          </span>
        </div>
      </aside>
    </div>,
    document.body,
  );
}
