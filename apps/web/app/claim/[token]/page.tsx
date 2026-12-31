"use client";

// Claiming a founding floor (api routes/floorClaims.ts). The link comes from
// Reply All's staff; opening it signed in makes the floor yours.

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { OWNER } from "@/lib/owner";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";
type Info = {
  state: string;
  mine: boolean;
  staffSide?: boolean;
  floor: { id: string; name: string; logoUrl: string | null };
};

const SAY: Record<string, string> = {
  used: "This link has already been used. If the floor is yours, you'll find it under your desk.",
  expired: "This link has expired. Ask the person who sent it for a new one.",
  revoked: "This link was withdrawn. Ask the person who sent it for a new one.",
  closed: "This floor isn't being handed over just now. Ask the person who sent the link.",
};

export default function ClaimPage() {
  const token = String((useParams() as any)?.token || "");
  const [info, setInfo] = useState<Info | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    fetch(`${API}/claim/${encodeURIComponent(token)}`, {
      credentials: "include",
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setInfo(j?.ok ? j : null))
      .catch(() => setInfo(null));
  }, [token]);

  const claim = async () => {
    setBusy(true);
    setErr("");
    const r = await fetch(`${API}/claim/${encodeURIComponent(token)}`, {
      method: "POST",
      credentials: "include",
    }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (r?.ok && j?.floor) return window.location.assign(`/lobby/${encodeURIComponent(j.floor)}`);
    if (j?.error === "sign_in")
      return window.location.assign(
        `/login?mode=register&next=${encodeURIComponent(`/claim/${token}`)}`,
      );
    setErr(SAY[j?.error] || "That didn't go through. Try again in a moment.");
  };

  const logo =
    info?.floor.logoUrl && /^https:\/\//.test(info.floor.logoUrl) ? info.floor.logoUrl : "";
  return (
    <main className="ofc-claim">
      <style>{CSS}</style>
      <div className="ofc-claim-card">
        {info === undefined ? (
          <p>Reading the link…</p>
        ) : info === null ? (
          <>
            <h1>That link doesn&apos;t work</h1>
            <p>Check you have the whole link, or ask the person who sent it for a new one.</p>
          </>
        ) : (
          <>
            {logo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt="" width={72} height={72} />
            )}
            <div className="ofc-claim-kicker">A founding floor on Reply All</div>
            <h1>{info.floor.name}</h1>
            {info.staffSide ? (
              <>
                <p>
                  You already help run this floor, so this link isn&apos;t for you: it&apos;s for
                  the person it was made for. Send it to them, or open the floor to keep working on
                  it.
                </p>
                <a className="ofc-claim-go" href={`/lobby/${encodeURIComponent(info.floor.id)}`}>
                  Open the floor
                </a>
              </>
            ) : info.mine ? (
              <>
                <p>This floor is already yours.</p>
                <a className="ofc-claim-go" href={`/lobby/${encodeURIComponent(info.floor.id)}`}>
                  Go to your floor
                </a>
              </>
            ) : info.state === "ready" ? (
              <>
                <p>
                  We built {info.floor.name}&apos;s floor in your colours, with your rooms. Claim it
                  and it&apos;s yours: you own it, you decide who comes in, and {OWNER} stays on as
                  an admin to help you set up.
                </p>
                <p className="ofc-claim-free">
                  Free for your first year as a founding firm. After that it&apos;s $1,000 a year if
                  you keep it.
                </p>
                <button
                  type="button"
                  className="ofc-claim-go"
                  disabled={busy}
                  onClick={() => void claim()}
                >
                  {busy ? "Claiming…" : `Claim ${info.floor.name}'s floor`}
                </button>
                {err && <p className="ofc-claim-err">{err}</p>}
              </>
            ) : (
              <p>{SAY[info.state] || SAY.closed}</p>
            )}
          </>
        )}
      </div>
    </main>
  );
}

const CSS = `
.ofc-claim{min-height:70vh;display:flex;align-items:center;justify-content:center;padding:40px 16px}
.ofc-claim-card{width:min(520px,100%);padding:28px;border-radius:16px;color:#EEF3F9;background:linear-gradient(180deg,#132c4d,#0e2340);border:1px solid rgba(239,159,39,.35);box-shadow:0 24px 60px rgba(0,0,0,.5);display:flex;flex-direction:column;gap:12px;align-items:flex-start}
.ofc-claim-card img{width:72px;height:72px;object-fit:contain;border-radius:12px;background:rgba(255,255,255,.04)}
.ofc-claim-card h1{margin:0;font-size:28px}
.ofc-claim-card p{margin:0;font-size:14.5px;line-height:1.55;color:rgba(214,226,240,.9)}
.ofc-claim-kicker{font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#F6C36A;font-weight:700}
.ofc-claim-free{color:#F6C36A!important}
.ofc-claim-go{appearance:none;cursor:pointer;text-decoration:none;border:1px solid #EF9F27;background:#EF9F27;color:#14121F;border-radius:10px;padding:11px 18px;font:inherit;font-size:15px;font-weight:800}
.ofc-claim-go:disabled{opacity:.6}
.ofc-claim-err{color:#F2A49C!important}
`;
