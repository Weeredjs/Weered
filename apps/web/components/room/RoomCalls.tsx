"use client";

// "I'd like a call", in a room on a firm's floor (api routes/floorCalls.ts;
// James 2026-12-15). The floor's owner or an admin offers it in a room, for a
// session with an employer's staff: each guest then has a button to leave a
// name, how to reach them and what it's about. The list is the floor's own
// (office/CallList.tsx): nobody else in the room sees who asked, or that anyone
// has.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useWeered } from "../WeeredProvider";
import { hasAccount } from "@/lib/hasAccount";
import { isGuestSession } from "@/lib/guestSession";
import { isProHost } from "@/lib/officeFloors";
import { useKeepOnScreen } from "@/lib/keepOnScreen";
import { useFloors } from "../office/useOffice";
import CallList, { TOPICS, type Calls } from "../office/CallList";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";
const PILL =
  "inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-[10px] font-semibold tracking-wider uppercase transition-colors";
type Place = { lobbyId: string; room: string; floorName: string };

export default function RoomCalls({ roomId }: { roomId: string }) {
  const w = useWeered() as any;
  const lobbyId = String(w?.currentLobbyId || "");
  const room = String(roomId || "").replace(/^room:/, "");
  const [who, setWho] = useState<"" | "guest" | "member">("");
  useEffect(() => {
    if (isProHost()) setWho(isGuestSession() ? "guest" : hasAccount() ? "member" : "");
  }, []);
  const floor = useFloors()?.find((f) => f.id === lobbyId);
  if (!who || !floor || floor.kind === "commons" || floor.tier === "space") return null;
  const place = { lobbyId, room, floorName: floor.name };
  return who === "guest" ? <Ask {...place} /> : <Host {...place} />;
}

/** A small panel under its button, closed by a press anywhere else. */
function usePanel() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  const panel = useRef<HTMLDivElement | null>(null);
  useKeepOnScreen(panel, open);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", down);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
  return { open, setOpen, box, panel };
}

const send = (url: string, body: object) =>
  fetch(url, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
    .then((r) => r.json())
    .catch(() => null);

function Ask({ lobbyId, room, floorName }: Place) {
  const { open, setOpen, box, panel } = usePanel();
  const [on, setOn] = useState(false);
  const [asked, setAsked] = useState(false);
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState("");
  const [reach, setReach] = useState("");
  const [about, setAbout] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const url = `${API}/floors/${encodeURIComponent(lobbyId)}/calls`;

  useEffect(() => {
    let off = false;
    const look = () =>
      fetch(`${url}/offer?room=${encodeURIComponent(room)}`, {
        credentials: "include",
        cache: "no-store",
      })
        .then((r) => r.json())
        .then((j) => {
          if (off || !j?.ok) return;
          setOn(!!j.on);
          setAsked(!!j.asked);
        })
        .catch(() => {});
    void look();
    const t = window.setInterval(look, 20_000);
    try {
      setName(String(JSON.parse(localStorage.getItem("weered_user") || "{}")?.name || ""));
    } catch {}
    return () => {
      off = true;
      window.clearInterval(t);
    };
  }, [url, room]);

  const ask = async () => {
    if (busy) return;
    setBusy(true);
    setNote("");
    const j = await send(url, { room, name, reach, about });
    setBusy(false);
    if (!j?.ok) return setNote(j?.message || "That didn't send. Try again.");
    setAsked(true);
    setEdit(false);
  };
  const pick = (id: string) =>
    setAbout((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));

  if (!on) return null;
  return (
    <div ref={box} style={{ position: "relative" }}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`${PILL} border-emerald-300/40 bg-emerald-400/10 text-emerald-100 hover:bg-emerald-400/20`}
      >
        <span style={{ fontSize: 11 }}>☎</span>
        {asked ? "They'll call you" : "I'd like a call"}
      </button>
      {open && (
        <div ref={panel} className="rc-panel" role="dialog" aria-label="Ask for a call">
          <style>{CSS}</style>
          {asked && !edit ? (
            <>
              <b>{floorName} has your request.</b>
              <p>They&apos;ll be in touch. Nobody else in this room can see that you asked.</p>
              <div className="rc-acts">
                <button type="button" onClick={() => setEdit(true)}>
                  Change it
                </button>
                <button type="button" className="is-main" onClick={() => setOpen(false)}>
                  Done
                </button>
              </div>
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void ask();
              }}
            >
              <b>Ask {floorName} to call you</b>
              <label>
                Your name
                <input
                  value={name}
                  maxLength={80}
                  autoComplete="name"
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label>
                Phone or email
                <input value={reach} maxLength={120} onChange={(e) => setReach(e.target.value)} />
              </label>
              <fieldset>
                <legend>What it&apos;s about</legend>
                {TOPICS.map(([id, label]) => (
                  <label key={id} className={about.includes(id) ? "is-on" : ""}>
                    <input type="checkbox" checked={about.includes(id)} onChange={() => pick(id)} />
                    {label}
                  </label>
                ))}
              </fieldset>
              {note && (
                <p className="rc-err" role="alert">
                  {note}
                </p>
              )}
              <div className="rc-acts">
                <button type="submit" className="is-main" disabled={busy}>
                  {busy ? "Sending…" : "Ask for a call"}
                </button>
              </div>
              <small>
                Only the people who run this floor see it, never your employer or anyone else here.
                It&apos;s kept for 12 months.{" "}
                <a href="/privacy" target="_blank" rel="noopener">
                  Privacy
                </a>
              </small>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

function Host({ lobbyId, room, floorName }: Place) {
  const { open, setOpen, box, panel } = usePanel();
  const [c, setC] = useState<Calls | null>(null);
  const [busy, setBusy] = useState(false);
  const url = `${API}/floors/${encodeURIComponent(lobbyId)}/calls`;
  const load = useCallback(
    () =>
      fetch(url, { credentials: "include", cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => setC(j?.ok ? j : null))
        .catch(() => {}),
    [url],
  );
  const on = !!c?.offers.includes(room);
  useEffect(() => void load(), [load]);
  // While it's offered here, someone may ask at any moment.
  useEffect(() => {
    if (!on) return;
    const t = window.setInterval(load, 20_000);
    return () => window.clearInterval(t);
  }, [on, load]);
  // Anyone but the floor's owner and admins is told nothing at all.
  if (!c) return null;
  const waiting = c.calls.filter((x) => !x.doneAt).length;
  const turn = async () => {
    if (busy) return;
    setBusy(true);
    const j = await send(`${url}/offer`, { room, on: !on });
    setBusy(false);
    if (j?.ok) setC(j);
  };
  return (
    <div ref={box} style={{ position: "relative" }}>
      <button
        type="button"
        aria-expanded={open}
        title={on ? "Guests here can ask for a call" : "Let guests in this room ask for a call"}
        onClick={() => setOpen((v) => !v)}
        className={`${PILL} ${
          on
            ? "border-emerald-300/40 bg-emerald-400/10 text-emerald-100"
            : "border-white/[0.10] bg-white/[0.02] text-white/45 hover:bg-white/[0.05]"
        }`}
      >
        <span style={{ fontSize: 11 }}>☎</span>
        {/* A count, never a name: this button can be on a shared screen. */}
        Calls{waiting > 0 ? ` · ${waiting}` : on ? "" : " · off"}
      </button>
      {open && (
        <div ref={panel} className="rc-panel is-host" role="dialog" aria-label="Calls asked for">
          <style>{CSS}</style>
          <div className="rc-top">
            <b>Calls asked for</b>
            <button type="button" disabled={busy} onClick={() => void turn()}>
              {on ? "Stop offering it" : "Offer it in this room"}
            </button>
          </div>
          <p>
            {on
              ? "Each guest here has an “I'd like a call” button. Only you and this floor's admins see who uses it. Close this before you share your screen."
              : "Guests in this room get a button to leave a name, how to reach them and what it's about. Only you and this floor's admins see it."}
          </p>
          <CallList lobbyId={lobbyId} floorName={floorName} calls={c} onChange={setC} />
        </div>
      )}
    </div>
  );
}

const CSS = `
.rc-panel{position:absolute;top:calc(100% + 6px);left:0;z-index:90;width:320px;max-width:calc(100vw - 16px);max-height:min(480px,calc(100dvh - 190px));overflow:auto;box-sizing:border-box;padding:12px;border-radius:10px;font-size:13px;line-height:1.45;color:#EEF3F9;background:#0d1f38;border:1px solid rgba(255,255,255,.14);box-shadow:0 18px 40px -16px rgba(0,0,0,.7)}
.rc-panel.is-host{width:360px}
.rc-panel b{font-size:14px}
.rc-panel p{margin:4px 0 8px;color:rgba(214,226,240,.86)}
.rc-panel form{display:flex;flex-direction:column;gap:9px}
.rc-panel form > label{display:flex;flex-direction:column;gap:3px;font-size:12px;font-weight:600;color:rgba(214,226,240,.9)}
html[data-pro-host] .rc-panel form > label input{width:100%;box-sizing:border-box;padding:8px 10px!important;font:inherit;font-size:16px;color:#fff;background:rgba(0,0,0,.28)!important;border:1px solid rgba(255,255,255,.18)!important;border-radius:8px}
.rc-panel fieldset{margin:0;padding:0;border:0;display:grid;grid-template-columns:1fr 1fr;gap:6px}
.rc-panel legend{padding:0 0 4px;font-size:12px;font-weight:600;color:rgba(214,226,240,.9)}
.rc-panel fieldset label{display:flex;align-items:center;gap:7px;padding:7px 9px;font-size:12.5px;cursor:pointer;border-radius:8px;border:1px solid rgba(255,255,255,.14)}
.rc-panel fieldset label.is-on{border-color:#EF9F27;background:rgba(239,159,39,.12)}
.rc-panel fieldset input{accent-color:#EF9F27}
.rc-panel small{font-size:11.5px;color:rgba(170,186,206,.9)}
.rc-panel a{color:#F6C36A}
.rc-panel .rc-err{margin:0;color:#F2A49C}
.rc-acts,.rc-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.rc-acts{justify-content:flex-end}
.rc-acts button,.rc-top button{appearance:none;cursor:pointer;min-height:34px;padding:0 13px;border-radius:8px;font:inherit;font-size:12.5px;font-weight:700;color:#EEF3F9;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.2)}
.rc-acts button.is-main{color:#14121F;background:#EF9F27;border-color:#EF9F27}
.rc-panel button:disabled{opacity:.6}
`;
