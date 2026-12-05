"use client";

// A Fathom case in a room on a Reply All floor (api routes/fathomLink.ts,
// lib/fathomRooms.ts). A floor admin linked to Fathom opens one of their cases:
// the team view (only while everyone here is linked to that workspace; paused
// for all when anyone else walks in) or the client deck (for whoever is here,
// the client too). Each viewer loads Fathom's own page, minted for them, once.
// Nothing shows on Weered's own hosts.
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { isProHost } from "@/lib/officeFloors";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

type Frame = {
  open: boolean;
  caseId?: string;
  client?: string;
  audience?: "team" | "client";
  by?: string;
  paused?: boolean;
};
type Case = {
  caseId: string;
  client: string;
  carrier?: string;
  renewalDate?: string;
  status?: string;
  clientDeck?: boolean;
};
type Me = { linked?: boolean; canHostClients?: boolean };

const post = (path: string, body: unknown) =>
  fetch(`${API}${path}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).then(async (r) => ({ status: r.status, j: await r.json().catch(() => ({})) }));

export default function FathomRoomLayer({ roomId }: { roomId: string }) {
  const [on, setOn] = useState(false);
  const [frame, setFrame] = useState<Frame>({ open: false });
  const [me, setMe] = useState<Me>({});
  const [url, setUrl] = useState("");
  const [viewNote, setViewNote] = useState("");
  const [small, setSmall] = useState(false);
  const [picking, setPicking] = useState(false);
  const [cases, setCases] = useState<Case[] | null>(null);
  const [q, setQ] = useState("");
  const [audience, setAudience] = useState<"team" | "client">("client");
  const [pickNote, setPickNote] = useState("");
  const minted = useRef("");

  useEffect(() => {
    if (!isProHost() || roomId.startsWith("mtg-")) return;
    setOn(true);
    fetch(`${API}/fathom/me`, { credentials: "include", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setMe(j || {}))
      .catch(() => {});
  }, [roomId]);

  // What's open here: asked once we're likely seated, then told live.
  useEffect(() => {
    if (!on) return;
    const ask = () =>
      fetch(`${API}/fathom/room?roomId=${encodeURIComponent(roomId)}`, {
        credentials: "include",
        cache: "no-store",
      })
        .then((r) => r.json())
        .then((j) => j && typeof j.open === "boolean" && setFrame(j))
        .catch(() => {});
    const t1 = window.setTimeout(ask, 1500);
    const t2 = window.setTimeout(ask, 5000);
    const onCase = (e: Event) => {
      const m = (e as CustomEvent).detail;
      if (m?.roomId === roomId) setFrame(m);
    };
    window.addEventListener("weered:fathom:case", onCase);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener("weered:fathom:case", onCase);
    };
  }, [on, roomId]);

  // A fresh single-use view for this viewer, each time the case opens or resumes.
  const mint = useCallback(async () => {
    setUrl("");
    setViewNote("Opening the case…");
    const { status, j } = await post("/fathom/room/view", { roomId }).catch(() => ({
      status: 0,
      j: {} as any,
    }));
    if (status === 200 && j?.url) {
      setUrl(String(j.url));
      setViewNote("");
    } else if (status === 409)
      setViewNote("Paused: someone here doesn't have access to this case.");
    else if (status === 429) setViewNote("Fathom is busy. Try again in a minute.");
    else setViewNote("The case couldn't be opened for you.");
  }, [roomId]);

  useEffect(() => {
    if (!frame.open) {
      minted.current = "";
      setUrl("");
      setSmall(false);
      return;
    }
    if (frame.paused) {
      minted.current = "";
      setUrl("");
      setViewNote(
        "Paused: someone here doesn't have access to this case. It comes back when they leave.",
      );
      return;
    }
    const key = `${frame.caseId}:${frame.audience}`;
    if (minted.current === key) return;
    minted.current = key;
    void mint();
  }, [frame, mint]);

  const openPicker = async () => {
    setPicking(true);
    setPickNote("");
    if (cases) return;
    const r = await fetch(`${API}/fathom/cases`, {
      credentials: "include",
      cache: "no-store",
    }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    if (j?.ok) setCases(j.cases || []);
    else {
      setCases([]);
      setPickNote(
        j?.error === "not_linked"
          ? "Link your Fathom desk first (the left menu)."
          : "Your cases couldn't be loaded.",
      );
    }
  };
  const openCase = async (c: Case) => {
    setPickNote("");
    const { status, j } = await post("/fathom/room/open", { roomId, caseId: c.caseId, audience });
    if (status === 200) {
      setPicking(false);
      if (j?.open) setFrame(j);
    } else setPickNote(j?.message || "That case couldn't be opened here.");
  };
  const closeCase = async () => {
    const { status, j } = await post("/fathom/room/close", { roomId });
    if (status !== 200) setViewNote(j?.message || "Only the host can close it.");
  };

  if (!on) return null;
  const shown = (cases || []).filter(
    (c) => !q || `${c.client} ${c.carrier || ""}`.toLowerCase().includes(q.toLowerCase()),
  );

  return createPortal(
    <>
      <style>{CSS}</style>
      {me.linked && !frame.open && (
        <button
          className="frl-pill"
          onClick={() => void openPicker()}
          title="Open one of your Fathom cases in this room"
        >
          <img src="/brand/replyall/fathom.png" alt="" width={18} height={18} /> Open a Fathom case
        </button>
      )}

      {picking && (
        <div className="frl-scrim" onClick={() => setPicking(false)}>
          <div
            className="frl-pick"
            role="dialog"
            aria-label="Open a Fathom case"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="frl-head">
              <b>Open a Fathom case in this room</b>
              <button className="frl-x" onClick={() => setPicking(false)} aria-label="Close">
                ×
              </button>
            </div>
            <div className="frl-aud">
              <label className={audience === "client" ? "is-on" : ""}>
                <input
                  type="radio"
                  checked={audience === "client"}
                  onChange={() => setAudience("client")}
                />
                <span>
                  <b>Client deck</b>
                  <small>
                    For everyone here, the client too. The deck as the client&apos;s own link shows
                    it.
                  </small>
                </span>
              </label>
              <label className={audience === "team" ? "is-on" : ""}>
                <input
                  type="radio"
                  checked={audience === "team"}
                  onChange={() => setAudience("team")}
                />
                <span>
                  <b>Team view</b>
                  <small>
                    Only while everyone here is linked to your Fathom workspace. Pauses if anyone
                    else walks in.
                  </small>
                </span>
              </label>
            </div>
            <input
              className="frl-q"
              placeholder="Search your cases"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <div className="frl-list">
              {cases === null && <p className="frl-note">Loading your cases…</p>}
              {cases?.length === 0 && !pickNote && (
                <p className="frl-note">No cases on your desk.</p>
              )}
              {shown.map((c) => {
                const blocked = audience === "client" && (!c.clientDeck || !me.canHostClients);
                return (
                  <button
                    key={c.caseId}
                    className="frl-case"
                    disabled={blocked}
                    onClick={() => void openCase(c)}
                  >
                    <b>{c.client}</b>
                    <small>
                      {[
                        c.carrier,
                        c.renewalDate && `renews ${String(c.renewalDate).slice(0, 10)}`,
                        c.status,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                      {audience === "client" && !c.clientDeck ? " · no client deck yet" : ""}
                    </small>
                  </button>
                );
              })}
            </div>
            {pickNote && <p className="frl-note frl-warn">{pickNote}</p>}
          </div>
        </div>
      )}

      {frame.open && small && (
        <button className="frl-pill" onClick={() => setSmall(false)}>
          <img src="/brand/replyall/fathom.png" alt="" width={18} height={18} /> {frame.client} ·
          Show the case
        </button>
      )}

      {frame.open && !small && (
        <div className="frl-stage" role="region" aria-label="Fathom case">
          <div className="frl-head">
            <img src="/brand/replyall/fathom.png" alt="" width={20} height={20} />
            <b>{frame.client}</b>
            <span className="frl-tag">
              {frame.audience === "team" ? "Team view" : "Client deck"}
            </span>
            <span className="frl-by">opened by {frame.by}</span>
            <span style={{ flex: 1 }} />
            {url && (
              <button className="frl-btn" onClick={() => void mint()} title="Load the case again">
                Reload
              </button>
            )}
            <button className="frl-btn" onClick={() => setSmall(true)}>
              Minimize
            </button>
            {me.linked && (
              <button className="frl-btn frl-close" onClick={() => void closeCase()}>
                Close for everyone
              </button>
            )}
          </div>
          {url ? (
            <iframe
              key={url}
              className="frl-frame"
              src={url}
              title={`Fathom: ${frame.client}`}
              referrerPolicy="no-referrer"
              sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-downloads"
            />
          ) : (
            <div className="frl-wait">{viewNote}</div>
          )}
        </div>
      )}
    </>,
    document.body,
  );
}

const CSS = `
.frl-pill{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:70;display:inline-flex;align-items:center;gap:8px;padding:9px 16px;font:inherit;font-size:14px;font-weight:700;cursor:pointer;color:#F6C36A;background:rgba(10,29,53,.96);border:1px solid rgba(239,159,39,.55);border-radius:999px;box-shadow:0 10px 30px rgba(0,0,0,.45)}
.frl-pill img{border-radius:4px}
.frl-scrim{position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;background:rgba(3,10,22,.6)}
.frl-pick{width:min(560px,94vw);max-height:84vh;display:flex;flex-direction:column;gap:10px;padding:16px;border-radius:14px;background:#0C2140;border:1px solid #1E3A5F;color:#EEF3F9;box-shadow:0 20px 50px rgba(0,0,0,.5)}
.frl-head{display:flex;align-items:center;gap:10px}
.frl-head b{font-size:15px}
.frl-x{margin-left:auto;font-size:20px;line-height:1;cursor:pointer;color:rgba(233,238,245,.6);background:none;border:0}
.frl-aud{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.frl-aud label{display:flex;gap:8px;padding:10px;border-radius:10px;cursor:pointer;border:1px solid rgba(255,255,255,.1);background:rgba(6,20,42,.6)}
.frl-aud label.is-on{border-color:rgba(239,159,39,.6);background:rgba(239,159,39,.08)}
.frl-aud input{accent-color:#EF9F27;margin-top:3px}
.frl-aud b{display:block;font-size:14px}
.frl-aud small{display:block;font-size:12px;line-height:1.35;color:rgba(233,238,245,.62)}
.frl-q{padding:9px 10px;font:inherit;font-size:14px;color:#fff;background:rgba(6,20,42,.85);border:1px solid rgba(255,255,255,.14);border-radius:8px;outline:none}
.frl-list{display:flex;flex-direction:column;gap:4px;overflow:auto;min-height:80px}
.frl-case{display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding:9px 10px;text-align:left;font:inherit;cursor:pointer;color:#EEF3F9;background:transparent;border:1px solid transparent;border-radius:8px}
.frl-case:hover:not(:disabled){border-color:rgba(239,159,39,.45);background:rgba(239,159,39,.06)}
.frl-case:disabled{opacity:.45;cursor:not-allowed}
.frl-case b{font-size:14px}
.frl-case small{font-size:12px;color:rgba(233,238,245,.6)}
.frl-note{margin:0;font-size:13px;color:rgba(233,238,245,.65)}
.frl-warn{color:#F6C36A}
.frl-stage{position:fixed;left:50%;top:52%;transform:translate(-50%,-50%);z-index:75;width:min(1280px,94vw);height:min(860px,86vh);display:flex;flex-direction:column;border-radius:14px;overflow:hidden;background:#0A1D35;border:1px solid rgba(239,159,39,.35);box-shadow:0 24px 60px rgba(0,0,0,.55)}
.frl-stage > .frl-head{padding:8px 12px;background:#0C2140;border-bottom:1px solid #1E3A5F;color:#EEF3F9}
.frl-stage > .frl-head img{border-radius:4px}
.frl-tag{padding:2px 8px;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#14121F;background:#EF9F27;border-radius:999px}
.frl-by{font-size:12px;color:rgba(233,238,245,.55)}
.frl-btn{padding:5px 10px;font:inherit;font-size:12.5px;font-weight:700;cursor:pointer;color:#F6C36A;background:transparent;border:1px solid rgba(239,159,39,.45);border-radius:8px}
.frl-close{color:#14121F;background:#EF9F27;border-color:#EF9F27}
.frl-frame{flex:1;width:100%;border:0;background:#fff}
.frl-wait{flex:1;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;font-size:15px;color:rgba(233,238,245,.75)}
@media (max-width:700px){.frl-aud{grid-template-columns:1fr}.frl-by{display:none}}
`;
