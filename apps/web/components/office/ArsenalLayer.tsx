"use client";

// The Arsenal in a room (api lib/arsenal.ts): a member's own shelf of PDFs,
// pictures and spreadsheets, and the room's screen, where one of them goes up
// for everyone here. A PDF shows in the browser's own viewer, a picture as
// itself, a spreadsheet as a table. Only on Reply All's floors.
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { isProHost } from "@/lib/officeFloors";
import { readXlsx } from "@/lib/xlsxRead";
import { parseCsv } from "@/lib/census";
import { useWeered } from "../WeeredProvider";
import { useRoomSlot } from "@/lib/useRoomSlot";

type File = {
  id: string;
  name: string;
  kind: "pdf" | "image" | "sheet" | "csv";
  size: number;
  at: number;
};
type Screen = {
  open: boolean;
  fileId?: string;
  name?: string;
  kind?: File["kind"];
  by?: string;
  byId?: string;
};

// On Reply All's hosts the API is the same origin, under /api, with the
// session's cookie: what an <iframe> or <img> needs. Someone in the same room
// from Weered's own site sees the screen too, from Weered's API.
const apiBase = () =>
  isProHost() ? "/api" : process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";
const ICON: Record<File["kind"], string> = { pdf: "📄", image: "🖼", sheet: "📊", csv: "📊" };

const kb = (n: number) =>
  n > 1024 * 1024 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export default function ArsenalLayer({ roomId }: { roomId: string }) {
  const w = useWeered() as any;
  const me = w?.me?.id && !w?.me?.guest ? String(w.me.id) : "";
  const [on, setOn] = useState(false);
  const [open, setOpen] = useState(false);
  const slot = useRoomSlot("tools");
  const [files, setFiles] = useState<File[] | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [screen, setScreen] = useState<Screen>({ open: false });
  // Whoever runs the room may take anyone's file down.
  const [runs, setRuns] = useState(false);
  const [small, setSmall] = useState(false);
  const [rows, setRows] = useState<string[][] | null>(null);
  const pick = useRef<HTMLInputElement | null>(null);

  // The screen shows for anyone in the room, on either site; the Arsenal
  // itself (the button) is Reply All's.
  const [pro, setPro] = useState(false);
  useEffect(() => {
    setOn(!roomId.startsWith("mtg-"));
    setPro(isProHost());
  }, [roomId]);

  // What's up on the screen: asked once seated, then told live.
  useEffect(() => {
    if (!on) return;
    const ask = () =>
      fetch(`${apiBase()}/arsenal/screen?roomId=${encodeURIComponent(roomId)}`, {
        credentials: "include",
        cache: "no-store",
      })
        .then((r) => r.json())
        .then((j) => {
          if (!j || typeof j.open !== "boolean") return;
          setScreen(j);
          setRuns(!!j.runs);
        })
        .catch(() => {});
    const t1 = window.setTimeout(ask, 1500);
    const t2 = window.setTimeout(ask, 5000);
    const live = (e: Event) => {
      const m = (e as CustomEvent).detail;
      if (m?.roomId === roomId) {
        setScreen(m);
        setSmall(false);
      }
    };
    window.addEventListener("weered:arsenal:screen", live);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener("weered:arsenal:screen", live);
    };
  }, [on, roomId]);

  const src =
    screen.open && screen.fileId
      ? `${apiBase()}/arsenal/file/${screen.fileId}?roomId=${encodeURIComponent(roomId)}`
      : "";

  // A spreadsheet is read here and drawn as a table.
  useEffect(() => {
    setRows(null);
    if (!src || (screen.kind !== "sheet" && screen.kind !== "csv")) return;
    let off = false;
    fetch(src, { credentials: "include" })
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
      .then(async (buf) => {
        const out =
          screen.kind === "sheet" ? await readXlsx(buf) : parseCsv(new TextDecoder().decode(buf));
        if (!off) setRows(out.slice(0, 500));
      })
      .catch(() => !off && setRows([]));
    return () => {
      off = true;
    };
  }, [src, screen.kind]);

  const load = useCallback(() => {
    fetch(`${apiBase()}/arsenal`, { credentials: "include", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setFiles(Array.isArray(j?.files) ? j.files : []))
      .catch(() => setFiles([]));
  }, []);

  const upload = async (f: globalThis.File) => {
    setNote("");
    if (f.size > 15 * 1024 * 1024) return setNote("That file is over 15 MB.");
    setBusy(true);
    try {
      const data = toBase64(await f.arrayBuffer());
      const r = await fetch(`${apiBase()}/arsenal`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: f.name, data }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setNote(j?.message || "That file didn't go in.");
      load();
    } finally {
      setBusy(false);
    }
  };

  const putUp = async (fileId: string | null) => {
    setNote("");
    const r = await fetch(`${apiBase()}/arsenal/screen`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roomId, fileId }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setNote(j?.message || "That didn't go up.");
    else if (fileId) setOpen(false);
  };

  const remove = async (id: string) => {
    await fetch(`${apiBase()}/arsenal/${id}`, { method: "DELETE", credentials: "include" });
    load();
  };

  if (!on) return null;
  const mine = !!me && screen.byId === me;
  // In the room's own toolbar when it has drawn one, not over the rail's call
  // controls.
  const arsenalBtn =
    me && pro ? (
      <button
        className={`ars-pill${slot ? " in-slot" : ""}`}
        onClick={() => {
          setOpen((v) => !v);
          if (!files) load();
        }}
        title="Your Arsenal: put a file on this room's screen"
      >
        🗂 Arsenal
      </button>
    ) : null;

  return createPortal(
    <>
      <style>{CSS}</style>
      {slot ? arsenalBtn && createPortal(arsenalBtn, slot) : arsenalBtn}

      {open && (
        <div className="ars-drawer" role="dialog" aria-label="Your Arsenal">
          <div className="ars-head">
            <b>Your Arsenal</b>
            <button className="ars-x" onClick={() => setOpen(false)} aria-label="Close">
              ×
            </button>
          </div>
          <button className="ars-add" disabled={busy} onClick={() => pick.current?.click()}>
            {busy ? "Adding…" : "+ Add a file"}
          </button>
          <input
            ref={pick}
            type="file"
            hidden
            accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.csv"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void upload(f);
            }}
          />
          <small className="ars-hint">
            PDFs, pictures, Excel and CSV, up to 15 MB. Only you see them until you put one up.
          </small>
          <div className="ars-list">
            {files === null && <p className="ars-hint">Loading…</p>}
            {files?.length === 0 && <p className="ars-hint">Nothing here yet.</p>}
            {files?.map((f) => (
              <div key={f.id} className="ars-file">
                <span className="ars-ic">{ICON[f.kind]}</span>
                <span className="ars-name">
                  {f.name}
                  <small>{kb(f.size)}</small>
                </span>
                <button className="ars-btn is-main" onClick={() => void putUp(f.id)}>
                  Put on screen
                </button>
                <button
                  className="ars-btn"
                  onClick={() => void remove(f.id)}
                  aria-label={`Remove ${f.name}`}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
          {note && <p className="ars-hint ars-warn">{note}</p>}
        </div>
      )}

      {screen.open && small && (
        <button className="ars-pill ars-pill-show" onClick={() => setSmall(false)}>
          {ICON[screen.kind || "pdf"]} {screen.name} · Show
        </button>
      )}

      {screen.open && !small && src && (
        <div className="ars-stage" role="region" aria-label="On screen">
          <div className="ars-head">
            <span>{ICON[screen.kind || "pdf"]}</span>
            <b>{screen.name}</b>
            <span className="ars-by">put up by {screen.by}</span>
            <span style={{ flex: 1 }} />
            <a className="ars-btn" href={src} target="_blank" rel="noopener">
              Open
            </a>
            <button className="ars-btn" onClick={() => setSmall(true)}>
              Minimize
            </button>
            {(mine || runs) && (
              <button className="ars-btn is-main" onClick={() => void putUp(null)}>
                Take it down
              </button>
            )}
          </div>
          {screen.kind === "pdf" && <iframe className="ars-frame" src={src} title={screen.name} />}
          {screen.kind === "image" && (
            <div className="ars-img">
              <img src={src} alt={screen.name || ""} />
            </div>
          )}
          {(screen.kind === "sheet" || screen.kind === "csv") && (
            <div className="ars-sheet">
              {rows === null ? (
                <p className="ars-hint">Opening…</p>
              ) : rows.length === 0 ? (
                <p className="ars-hint">That sheet couldn&apos;t be read.</p>
              ) : (
                <table>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={i}>
                        <th>{i + 1}</th>
                        {r.map((c, j) => (
                          <td key={j}>{c}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      )}
    </>,
    document.body,
  );
}

const CSS = `
.ars-pill{position:fixed;left:18px;bottom:18px;z-index:70;display:inline-flex;align-items:center;gap:7px;padding:9px 15px;font:inherit;font-size:14px;font-weight:700;cursor:pointer;color:#EEF3F9;background:rgba(10,29,53,.96);border:1px solid rgba(255,255,255,.18);border-radius:999px;box-shadow:0 10px 30px rgba(0,0,0,.45)}
.ars-pill.in-slot{position:static;padding:4px 10px;font-size:12px;box-shadow:none}
.ars-pill-show{left:auto;right:18px;color:#F6C36A;border-color:rgba(239,159,39,.55)}
.ars-drawer{position:fixed;left:18px;bottom:70px;z-index:78;width:min(400px,92vw);max-height:70vh;display:flex;flex-direction:column;gap:8px;padding:14px;border-radius:14px;background:#0C2140;border:1px solid #1E3A5F;color:#EEF3F9;box-shadow:0 20px 50px rgba(0,0,0,.5)}
.ars-head{display:flex;align-items:center;gap:9px}
.ars-head b{font-size:15px}
.ars-x{margin-left:auto;font-size:20px;line-height:1;cursor:pointer;color:rgba(233,238,245,.6);background:none;border:0}
.ars-add{padding:9px;font:inherit;font-size:13.5px;font-weight:700;cursor:pointer;color:#14121F;background:#EF9F27;border:0;border-radius:9px}
.ars-add:disabled{opacity:.6}
.ars-hint{margin:0;font-size:12px;color:rgba(233,238,245,.6)}
.ars-warn{color:#F6C36A}
.ars-list{display:flex;flex-direction:column;gap:4px;overflow:auto;min-height:40px}
.ars-file{display:flex;align-items:center;gap:8px;padding:7px 8px;border-radius:9px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.07)}
.ars-ic{font-size:18px}
.ars-name{flex:1;min-width:0;display:flex;flex-direction:column;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ars-name small{font-size:11px;color:rgba(233,238,245,.5)}
.ars-btn{padding:5px 10px;font:inherit;font-size:12px;font-weight:700;cursor:pointer;color:#F6C36A;background:transparent;border:1px solid rgba(239,159,39,.45);border-radius:8px;text-decoration:none;white-space:nowrap}
.ars-btn.is-main{color:#14121F;background:#EF9F27;border-color:#EF9F27}
.ars-stage{position:fixed;left:50%;top:52%;transform:translate(-50%,-50%);z-index:74;width:min(1180px,94vw);height:min(820px,84vh);display:flex;flex-direction:column;border-radius:14px;overflow:hidden;background:#0A1D35;border:1px solid rgba(255,255,255,.18);box-shadow:0 24px 60px rgba(0,0,0,.55)}
.ars-stage > .ars-head{padding:8px 12px;background:#0C2140;border-bottom:1px solid #1E3A5F;color:#EEF3F9}
.ars-by{font-size:12px;color:rgba(233,238,245,.55)}
.ars-frame{flex:1;width:100%;border:0;background:#fff}
.ars-img{flex:1;display:flex;align-items:center;justify-content:center;overflow:auto;background:#06101f}
.ars-img img{max-width:100%;max-height:100%;object-fit:contain}
.ars-sheet{flex:1;overflow:auto;background:#fff;color:#1a1d22}
.ars-sheet table{border-collapse:collapse;font-size:13px}
.ars-sheet th{position:sticky;left:0;background:#f1f3f6;color:#667;font-weight:600;padding:4px 8px;border:1px solid #dde}
.ars-sheet td{padding:4px 8px;border:1px solid #e3e6ec;white-space:nowrap}
.ars-sheet tr:first-child td{font-weight:700;background:#f7f8fa}
@media (max-width:700px){.ars-by{display:none}}
`;
