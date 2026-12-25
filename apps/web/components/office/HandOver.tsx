"use client";

// Handing a founding floor to its firm (api routes/floorClaims.ts; James
// 2026-12-06: a claim link, "but have a switch as well"). Staff only: the
// button shows when the API says the viewer may make links for this floor.

import { DeskItem } from "./DeskMenu";
import Portal from "./Portal";
import React, { useCallback, useEffect, useState } from "react";
import { onVeil, useEscape } from "@/lib/a11y";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

type Link = {
  token: string;
  url: string;
  note: string;
  at: string;
  expiresAt: string;
  usedAt: string | null;
  state: string;
};
type View = { open: boolean; links: Link[] };

const STATE: Record<string, string> = {
  ready: "Works now",
  used: "Claimed",
  expired: "Expired",
  revoked: "Revoked",
  closed: "Switch is off",
};

async function call(path: string, method = "GET", body?: unknown) {
  const r = await fetch(`${API}${path}`, {
    method,
    credentials: "include",
    cache: "no-store",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => null);
  return r?.ok ? ((await r.json().catch(() => null)) as (View & { ok: boolean }) | null) : null;
}

export default function HandOver({
  lobbyId,
  floorName,
  item = false,
}: {
  lobbyId: string;
  floorName: string;
  /** A tile in the front desk's menu (DeskMenu.tsx). */
  item?: boolean;
}) {
  const base = `/floors/${encodeURIComponent(lobbyId)}/claims`;
  const [view, setView] = useState<View | null>(null);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState("");
  const load = useCallback(() => {
    void call(base).then((j) => j?.ok && setView({ open: j.open, links: j.links }));
  }, [base]);
  useEffect(load, [load]);
  useEscape(open, () => setOpen(false));
  if (!view) return null;

  const take = (j: (View & { ok: boolean }) | null) =>
    j?.ok && setView({ open: j.open, links: j.links });
  return (
    <>
      {item ? (
        <DeskItem
          icon="key"
          label="Hand over"
          hint="Claim links for the firm"
          onClick={() => setOpen(true)}
        />
      ) : (
        <button type="button" className="office-frontdesk-btn" onClick={() => setOpen(true)}>
          Hand over
        </button>
      )}
      {open && (
        <Portal>
          <div className="ofc-gp-veil" role="presentation" onClick={onVeil(() => setOpen(false))}>
            <style>{CSS}</style>
            <div className="ofc-ho" role="dialog" aria-modal="true" aria-label="Hand over">
              <button className="ofc-ho-x" aria-label="Close" onClick={() => setOpen(false)}>
                ×
              </button>
              <div className="ofc-ho-kicker">{floorName} · staff</div>
              <h2>Hand over this floor</h2>
              <p>
                A claim link makes whoever opens it, signed in, the floor&apos;s owner. You stay on
                as an admin. Each link works once and lasts 21 days. The floor is then free for its
                first year.
              </p>
              <label className="ofc-ho-switch">
                <input
                  type="checkbox"
                  checked={view.open}
                  disabled={busy}
                  onChange={async (e) => {
                    setBusy(true);
                    take(await call(`${base}/switch`, "POST", { on: e.target.checked }));
                    setBusy(false);
                  }}
                />
                <span>
                  <b>{view.open ? "Claim links work" : "Claim links are off"}</b>
                  {view.open
                    ? "Turn this off while you don't know who the floor's owner should be."
                    : "No link to this floor works until you turn this back on."}
                </span>
              </label>
              <div className="ofc-ho-row">
                <input
                  value={note}
                  maxLength={80}
                  placeholder="Who it's for (Matt Aubrey)"
                  onChange={(e) => setNote(e.target.value)}
                />
                <button
                  type="button"
                  className="is-main"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    take(await call(base, "POST", { note }));
                    setNote("");
                    setBusy(false);
                  }}
                >
                  Make a claim link
                </button>
              </div>
              <ul className="ofc-ho-list">
                {view.links.length === 0 && <li className="ofc-ho-none">No links yet.</li>}
                {view.links.map((l) => (
                  <li key={l.token} className={l.state === "ready" ? "" : "is-off"}>
                    <div>
                      <b>{l.note || "Claim link"}</b>
                      <span>
                        {STATE[l.state] || l.state} · made {new Date(l.at).toLocaleDateString()}
                        {l.state === "ready"
                          ? ` · until ${new Date(l.expiresAt).toLocaleDateString()}`
                          : ""}
                      </span>
                    </div>
                    {l.state === "ready" || l.state === "closed" ? (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            void navigator.clipboard?.writeText(l.url).then(() => {
                              setCopied(l.token);
                              setTimeout(() => setCopied(""), 1500);
                            })
                          }
                        >
                          {copied === l.token ? "Copied" : "Copy link"}
                        </button>
                        <button
                          type="button"
                          onClick={async () =>
                            take(await call(`${base}/${encodeURIComponent(l.token)}`, "DELETE"))
                          }
                        >
                          Revoke
                        </button>
                      </>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Portal>
      )}
    </>
  );
}

const CSS = `
.ofc-gp-veil{position:fixed;inset:0;z-index:9100;background:rgba(4,12,24,.62);backdrop-filter:blur(3px);display:flex;align-items:flex-start;justify-content:center;padding:60px 14px 16px}
.ofc-ho{position:relative;width:min(600px,100%);box-sizing:border-box;padding:20px;border-radius:14px;color:#EEF3F9;background:linear-gradient(180deg,#132c4d,#0e2340);border:1px solid rgba(239,159,39,.3);box-shadow:0 24px 60px rgba(0,0,0,.55);display:flex;flex-direction:column;gap:10px;max-height:100%;overflow:auto}
.ofc-ho h2{margin:0;font-size:22px}
.ofc-ho p{margin:0;font-size:13.5px;line-height:1.5;color:rgba(214,226,240,.88)}
.ofc-ho-x{position:absolute;top:10px;right:12px;background:none;border:none;color:rgba(170,186,206,.9);font-size:20px;cursor:pointer}
.ofc-ho-kicker{font-size:10.5px;letter-spacing:.16em;text-transform:uppercase;color:#F6C36A;font-weight:700}
.ofc-ho-switch{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,.04);cursor:pointer}
.ofc-ho-switch input{margin-top:3px;accent-color:#EF9F27;width:16px;height:16px}
.ofc-ho-switch span{display:flex;flex-direction:column;gap:2px;font-size:12.5px;color:rgba(170,186,206,.9)}
.ofc-ho-switch b{font-size:13.5px;color:#EEF3F9}
.ofc-ho-row{display:flex;gap:6px}
.ofc-ho-row input{flex:1;appearance:none;background:rgba(0,0,0,.28);border:1px solid rgba(255,255,255,.16);color:#EEF3F9;border-radius:8px;padding:8px 10px;font:inherit;font-size:13px}
.ofc-ho button{appearance:none;cursor:pointer;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.05);color:#EEF3F9;border-radius:8px;padding:6px 11px;font:inherit;font-size:12.5px;font-weight:700}
.ofc-ho button.is-main{border-color:#EF9F27;background:#EF9F27;color:#14121F}
.ofc-ho button:disabled{opacity:.55}
.ofc-ho-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.ofc-ho-list li{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:8px;background:rgba(255,255,255,.04)}
.ofc-ho-list li > div{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;font-size:13.5px}
.ofc-ho-list li span{font-size:12px;color:rgba(170,186,206,.85)}
.ofc-ho-list li.is-off{opacity:.6}
.ofc-ho-none{font-size:12.5px;color:rgba(170,186,206,.85)}
`;
