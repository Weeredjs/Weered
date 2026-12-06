"use client";

// Fathom, for someone on Reply All without it (James 2026-12-06: "leave all
// the fathom links everywhere. But when they click fathom desk, it should go to
// a contact form overlay"). Two ways on: link a Fathom login they already have,
// or a note that goes to James (api routes/fathomAsk.ts).

import Portal from "./Portal";
import React, { useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

export default function FathomAsk({ onClose }: { onClose: () => void }) {
  const [firm, setFirm] = useState("");
  const [renewals, setRenewals] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [sent, setSent] = useState(false);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  const here =
    typeof window !== "undefined" ? window.location.pathname + window.location.search : "/";

  const send = async () => {
    if (busy) return;
    if (!firm.trim() || message.trim().length < 5)
      return setErr("Your firm, and a line about what you're after.");
    setBusy(true);
    setErr("");
    const r = await fetch(`${API}/office/fathom/ask`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        firm: firm.trim(),
        renewals: renewals.trim(),
        message: message.trim(),
      }),
    }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (r?.ok && j?.ok) return setSent(true);
    setErr(
      r?.status === 429
        ? "That's a few already. Try again in an hour."
        : j?.message || "That didn't send. Try again in a minute.",
    );
  };

  return (
    <Portal>
      <div
        className="ofc-gp-veil"
        role="dialog"
        aria-modal="true"
        aria-label="Fathom"
        onClick={onClose}
      >
        <style>{CSS}</style>
        <div className="ofc-fa" onClick={(e) => e.stopPropagation()}>
          <button className="ofc-fa-x" aria-label="Close" onClick={onClose}>
            ×
          </button>
          <div className="ofc-fa-head">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/replyall/fathom.png" alt="" width={28} height={28} />
            <div>
              <b>Fathom</b>
              <span>Renewals in real time</span>
            </div>
          </div>
          {sent ? (
            <>
              <h2>Sent to James</h2>
              <p>He&apos;ll write back to the email on your account, usually the same day.</p>
              <button type="button" className="is-main" onClick={onClose}>
                Done
              </button>
            </>
          ) : (
            <>
              <p>
                Fathom reads a group&apos;s renewal, checks the carrier&apos;s math, and builds the
                client deck. In a Reply All room it brings a case to the table, for your team or
                your client.
              </p>
              <a className="ofc-fa-link" href={`/api/fathom/link?next=${encodeURIComponent(here)}`}>
                Already on Fathom? Link your desk →
              </a>
              <div className="ofc-fa-or">Not yet? Tell James about your firm</div>
              <label htmlFor="fa-firm">Your firm</label>
              <input
                id="fa-firm"
                value={firm}
                maxLength={100}
                onChange={(e) => setFirm(e.target.value)}
              />
              <label htmlFor="fa-ren">Renewals a year (roughly, if you like)</label>
              <input
                id="fa-ren"
                value={renewals}
                maxLength={40}
                placeholder="40"
                onChange={(e) => setRenewals(e.target.value)}
              />
              <label htmlFor="fa-msg">What you&apos;re after</label>
              <textarea
                id="fa-msg"
                value={message}
                maxLength={2000}
                placeholder="A demo on one of our renewals, pricing, a call…"
                onChange={(e) => setMessage(e.target.value)}
              />
              {err && <p className="ofc-fa-err">{err}</p>}
              <button type="button" className="is-main" disabled={busy} onClick={() => void send()}>
                {busy ? "Sending…" : "Send to James"}
              </button>
            </>
          )}
        </div>
      </div>
    </Portal>
  );
}

const CSS = `
.ofc-gp-veil{position:fixed;inset:0;z-index:9100;background:rgba(4,12,24,.62);backdrop-filter:blur(3px);display:flex;align-items:flex-start;justify-content:center;padding:60px 14px 16px}
.ofc-fa{position:relative;width:min(480px,100%);box-sizing:border-box;padding:20px;border-radius:14px;color:#EEF3F9;background:linear-gradient(180deg,#132c4d,#0e2340);border:1px solid rgba(239,159,39,.35);box-shadow:0 24px 60px rgba(0,0,0,.55);display:flex;flex-direction:column;gap:8px;max-height:calc(100vh - 80px);overflow:auto}
.ofc-fa-x{position:absolute;top:10px;right:12px;background:none;border:none;color:rgba(170,186,206,.9);font-size:20px;cursor:pointer}
.ofc-fa-head{display:flex;align-items:center;gap:10px}
.ofc-fa-head img{border-radius:6px}
.ofc-fa-head div{display:flex;flex-direction:column}
.ofc-fa-head b{font-size:17px}
.ofc-fa-head span{font-size:12px;color:#F6C36A}
.ofc-fa h2{margin:6px 0 0;font-size:20px}
.ofc-fa p{margin:0;font-size:13.5px;line-height:1.5;color:rgba(214,226,240,.9)}
.ofc-fa-link{align-self:flex-start;margin-top:4px;color:#F6C36A;font-weight:700;font-size:13.5px;text-decoration:none}
.ofc-fa-or{margin:10px 0 2px;font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;color:rgba(170,186,206,.9);font-weight:700}
.ofc-fa label{font-size:12px;color:rgba(170,186,206,.95);margin-top:4px}
.ofc-fa input,.ofc-fa textarea{appearance:none;background:rgba(0,0,0,.28);border:1px solid rgba(255,255,255,.16);color:#EEF3F9;border-radius:8px;padding:8px 10px;font:inherit;font-size:13.5px}
.ofc-fa textarea{min-height:90px;resize:vertical}
.ofc-fa button.is-main{align-self:flex-start;margin-top:8px;appearance:none;cursor:pointer;border:1px solid #EF9F27;background:#EF9F27;color:#14121F;border-radius:8px;padding:8px 16px;font:inherit;font-size:14px;font-weight:800}
.ofc-fa button.is-main:disabled{opacity:.6}
.ofc-fa-err{color:#F2A49C!important}
`;
