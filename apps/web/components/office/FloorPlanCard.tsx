"use client";

// What a firm pays for its floor, and the way out of it (James 2026-12-15): a
// price people can pay by themselves wants an exit they can take by themselves.
// It was "write to us". The owner's alone (api routes/officeFloorBuy.ts). A
// cancelled floor stays open to the end of what's been paid for, and can be
// kept again until then.
import { useEffect, useState } from "react";
import Portal from "./Portal";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

type Plan = {
  plan: "founding" | "month" | "year";
  freeUntil?: string | null;
  renewsAt?: string | null;
  endsAt?: string | null;
};

const day = (iso?: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString("en-CA", { year: "numeric", month: "long", day: "numeric" })
    : "";

export default function FloorPlanCard({
  lobbyId,
  floorName,
  onClose,
}: {
  lobbyId: string;
  floorName: string;
  onClose: () => void;
}) {
  const [p, setP] = useState<Plan | null>(null);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const url = `${API}/office/floors/${encodeURIComponent(lobbyId)}/plan`;

  useEffect(() => {
    let off = false;
    fetch(url, { credentials: "include", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (off) return;
        if (j?.ok) setP(j);
        else setNote(j?.message || "That didn't load. Try again in a minute.");
      })
      .catch(() => !off && setNote("That didn't load. Try again in a minute."));
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => {
      off = true;
      window.removeEventListener("keydown", esc);
    };
  }, [url, onClose]);

  const change = async (cancel: boolean) => {
    if (busy) return;
    setBusy(true);
    setNote("");
    const j = await fetch(url, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cancel }),
    })
      .then((r) => r.json())
      .catch(() => null);
    setBusy(false);
    setSure(false);
    if (j?.ok) setP(j);
    else setNote(j?.message || "That didn't go through. Nothing has changed. Try again.");
  };

  const price = p?.plan === "year" ? "$1,000 a year" : "$100 a month";
  return (
    <Portal>
      <div
        className="ofc-gp-veil"
        role="dialog"
        aria-modal="true"
        aria-label="Your floor's plan"
        onClick={onClose}
      >
        <style>{CSS}</style>
        <div className="ofc-fp2" onClick={(e) => e.stopPropagation()}>
          <button type="button" className="ofc-fp2-x" aria-label="Close" onClick={onClose}>
            ×
          </button>
          <h2>Your floor&apos;s plan</h2>
          {!p ? (
            <p role="status">{note || "Reading your plan…"}</p>
          ) : p.plan === "founding" ? (
            <>
              <p>
                <b>{floorName}</b> is a founding floor: free
                {p.freeUntil ? ` until ${day(p.freeUntil)}` : " for its first year"}, then $1,000 a
                year if you keep it.
              </p>
              <p>
                We have no card for it, so nothing is charged by itself and there&apos;s nothing to
                cancel.
              </p>
            </>
          ) : p.endsAt ? (
            <>
              <p>
                <b>{floorName}</b> is cancelled. It stays open until <b>{day(p.endsAt)}</b>, and you
                won&apos;t be charged again.
              </p>
              <div className="ofc-fp2-acts">
                <button
                  type="button"
                  className="is-main"
                  disabled={busy}
                  onClick={() => void change(false)}
                >
                  {busy ? "One moment…" : "Keep my floor"}
                </button>
              </div>
            </>
          ) : (
            <>
              <p>
                <b>{floorName}</b> is {price}, in Canadian dollars
                {p.renewsAt ? <>. The next payment is on {day(p.renewsAt)}.</> : "."}
              </p>
              {sure ? (
                <>
                  <p>
                    Cancel it? It stays open
                    {p.renewsAt
                      ? ` until ${day(p.renewsAt)}`
                      : " to the end of what you've paid for"}
                    , then leaves the building. You can change your mind until then.
                  </p>
                  <div className="ofc-fp2-acts">
                    <button type="button" disabled={busy} onClick={() => void change(true)}>
                      {busy ? "One moment…" : "Yes, cancel"}
                    </button>
                    <button type="button" className="is-main" onClick={() => setSure(false)}>
                      Keep it
                    </button>
                  </div>
                </>
              ) : (
                <div className="ofc-fp2-acts">
                  <button type="button" onClick={() => setSure(true)}>
                    Cancel this floor
                  </button>
                </div>
              )}
            </>
          )}
          {p && note && (
            <p className="ofc-fp2-err" role="alert">
              {note}
            </p>
          )}
        </div>
      </div>
    </Portal>
  );
}

const CSS = `
.ofc-gp-veil{position:fixed;inset:0;z-index:9100;background:rgba(4,12,24,.62);backdrop-filter:blur(3px);display:flex;align-items:flex-start;justify-content:center;padding:60px 14px 16px}
.ofc-fp2{position:relative;width:min(460px,100%);max-height:100%;overflow:auto;box-sizing:border-box;padding:20px;border-radius:14px;color:#EEF3F9;background:linear-gradient(180deg,#132c4d,#0e2340);border:1px solid rgba(239,159,39,.35);box-shadow:0 24px 60px rgba(0,0,0,.55);display:flex;flex-direction:column;gap:10px}
.ofc-fp2 h2{margin:0;font-size:20px}
.ofc-fp2 p{margin:0;font-size:14.5px;line-height:1.5;color:rgba(214,226,240,.92)}
.ofc-fp2-x{position:absolute;top:10px;right:12px;background:none;border:none;color:rgba(170,186,206,.9);font-size:22px;line-height:1;cursor:pointer}
.ofc-fp2-acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:4px}
.ofc-fp2-acts button{appearance:none;cursor:pointer;min-height:38px;padding:0 16px;border-radius:8px;font:inherit;font-size:14px;font-weight:700;color:#EEF3F9;background:transparent;border:1px solid rgba(255,255,255,.22)}
.ofc-fp2-acts button.is-main{color:#14121F;background:#EF9F27;border-color:#EF9F27}
.ofc-fp2-acts button:disabled{opacity:.6}
.ofc-fp2-err{color:#F2A49C!important}
`;
