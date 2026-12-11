"use client";

// A floor owner's people (James 2026-12-05: "only the owner of a floor can
// approve an advisor/employee setting their floor as their affiliation ... The
// domain or approval. Only approved users get access to the fathom
// subscription"). The firm's email domains let a verified address straight in;
// anyone else waits here for the owner. Fathom is switched on person by person.
// API: routes/floorAffiliation.ts.

import Portal from "./Portal";
import React, { useCallback, useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

type Person = {
  id: string;
  name: string;
  avatar: string | null;
  title: string;
  email: string;
  status: "approved" | "requested";
  via: "domain" | "owner";
  at: string;
  fathom: boolean;
};

async function call(path: string, init?: RequestInit) {
  const r = await fetch(`${API}${path}`, {
    credentials: "include",
    cache: "no-store",
    ...init,
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
  });
  return r.json().catch(() => ({}));
}

export default function FirmPeople({
  lobbyId,
  floorName,
  fathomOn,
  onClose,
}: {
  lobbyId: string;
  floorName: string;
  /** Fathom is on for this floor at all (a tenants entry can turn it off). */
  fathomOn: boolean;
  onClose: () => void;
}) {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [domains, setDomains] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  const take = (j: any) => {
    if (!j?.ok) return;
    if (Array.isArray(j.people)) setPeople(j.people);
    if (Array.isArray(j.domains)) setDomains(j.domains.join(", "));
  };
  const load = useCallback(async () => {
    const j = await call(`/floors/${encodeURIComponent(lobbyId)}/people`);
    if (j?.ok && !j.owner) return setErr("Only the floor's owner manages its people.");
    take(j);
  }, [lobbyId]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const saveDomains = async () => {
    setBusy("domains");
    setSaved("");
    const j = await call(`/floors/${encodeURIComponent(lobbyId)}/people/domains`, {
      method: "POST",
      body: JSON.stringify({ domains }),
    });
    setBusy("");
    take(j);
    if (!j?.ok) return setSaved("Couldn't save.");
    // Why a domain was left out (the server's checks, routes/floorAffiliation.ts).
    const out = [
      j.refused?.length ? `${j.refused.join(", ")}: webmail or not a domain` : "",
      j.taken?.length ? `${j.taken.join(", ")}: another firm's floor has it` : "",
      j.unproven?.length
        ? `${j.unproven.join(", ")}: not on your own address, so ask us to add it`
        : "",
    ].filter(Boolean);
    setSaved(
      out.length
        ? `Saved. Left out ${out.join("; ")}.`
        : "Saved. Verified addresses on these join on their own.",
    );
  };
  const act = async (uid: string, action: string) => {
    if (
      action === "remove" &&
      !window.confirm("Remove them from your firm? Their card stops showing it.")
    )
      return;
    setBusy(uid);
    take(
      await call(`/floors/${encodeURIComponent(lobbyId)}/people/${encodeURIComponent(uid)}`, {
        method: "POST",
        body: JSON.stringify({ action }),
      }),
    );
    setBusy("");
  };

  const waiting = (people || []).filter((p) => p.status === "requested");
  const team = (people || []).filter((p) => p.status === "approved");

  return (
    <Portal>
      <div
        className="ofc-gp-veil"
        role="dialog"
        aria-modal="true"
        aria-label="Your people"
        onClick={onClose}
      >
        <style>{CSS}</style>
        <div className="ofc-fp" onClick={(e) => e.stopPropagation()}>
          <button className="ofc-fp-x" aria-label="Close" onClick={onClose}>
            ×
          </button>
          <div className="ofc-fp-kicker">{floorName}</div>
          <h2>Your people</h2>
          <p className="ofc-fp-p">
            Who shows {floorName} on their card. Only you can confirm someone. Being here never
            opens Fathom: you switch that on for each person, and they still need their own Fathom
            login.
          </p>
          {err ? (
            <p className="ofc-fp-err">{err}</p>
          ) : (
            <>
              <div className="ofc-fp-h">Your firm&apos;s email domains</div>
              <div className="ofc-fp-row">
                <input
                  className="ofc-fp-in"
                  value={domains}
                  placeholder="yourfirm.ca, yourfirm.com"
                  onChange={(e) => setDomains(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && void saveDomains()}
                />
                <button
                  className="ofc-fp-main"
                  disabled={busy === "domains"}
                  onClick={() => void saveDomains()}
                >
                  Save
                </button>
              </div>
              <p className="ofc-fp-note">
                {saved ||
                  "Someone signed in with a verified address on one of these joins straight away. Gmail and other personal addresses ask you first."}
              </p>

              <div className="ofc-fp-h">
                Asking to join <span>{waiting.length}</span>
              </div>
              {people === null ? (
                <p className="ofc-fp-note">Reading…</p>
              ) : waiting.length === 0 ? (
                <p className="ofc-fp-note">Nobody waiting.</p>
              ) : (
                <ul className="ofc-fp-list">
                  {waiting.map((p) => (
                    <li key={p.id}>
                      <Face p={p} />
                      <div className="ofc-fp-who">
                        <b>{p.name}</b>
                        <span>
                          {[p.title, p.email || "no verified email"].filter(Boolean).join(" · ")}
                        </span>
                      </div>
                      <button
                        className="ofc-fp-main"
                        disabled={busy === p.id}
                        onClick={() => void act(p.id, "approve")}
                      >
                        Confirm
                      </button>
                      <button disabled={busy === p.id} onClick={() => void act(p.id, "remove")}>
                        Decline
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="ofc-fp-h">
                Your firm <span>{team.length}</span>
              </div>
              {people !== null && team.length === 0 ? (
                <p className="ofc-fp-note">Nobody confirmed yet.</p>
              ) : (
                <ul className="ofc-fp-list">
                  {team.map((p) => (
                    <li key={p.id}>
                      <Face p={p} />
                      <div className="ofc-fp-who">
                        <b>{p.name}</b>
                        <span>
                          {[
                            p.title,
                            p.via === "domain"
                              ? `joined by ${p.email.split("@")[1] || "domain"}`
                              : "confirmed by you",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </div>
                      {fathomOn && (
                        <label
                          className="ofc-fp-fathom"
                          title="Lets them open Fathom cases in your rooms (with their own Fathom login)"
                        >
                          <input
                            type="checkbox"
                            checked={p.fathom}
                            disabled={busy === p.id}
                            onChange={(e) =>
                              void act(p.id, e.target.checked ? "fathom_on" : "fathom_off")
                            }
                          />
                          Fathom
                        </label>
                      )}
                      <button disabled={busy === p.id} onClick={() => void act(p.id, "remove")}>
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
    </Portal>
  );
}

function Face({ p }: { p: Person }) {
  const pic = p.avatar && /^(https:\/\/|\/(?!\/))/.test(p.avatar) ? p.avatar : "";
  return pic ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="ofc-fp-face" src={pic} alt="" />
  ) : (
    <span className="ofc-fp-face">{p.name.charAt(0).toUpperCase()}</span>
  );
}

const CSS = `
.ofc-gp-veil{position:fixed;inset:0;z-index:9100;background:rgba(4,12,24,.62);backdrop-filter:blur(3px);display:flex;align-items:flex-start;justify-content:center;padding:60px 14px 16px}
.ofc-fp{position:relative;width:min(680px,100%);max-height:calc(100vh - 90px);overflow:auto;box-sizing:border-box;padding:20px 20px 18px;border-radius:14px;color:#EEF3F9;
  background:linear-gradient(180deg,#132c4d,#0e2340);border:1px solid rgba(239,159,39,.3);box-shadow:0 24px 60px rgba(0,0,0,.55)}
.ofc-fp h2{margin:2px 0 8px;font-size:22px}
.ofc-fp-x{position:absolute;top:10px;right:12px;background:none;border:none;color:rgba(170,186,206,.9);font-size:20px;cursor:pointer}
.ofc-fp-kicker{font-size:10.5px;letter-spacing:.16em;text-transform:uppercase;color:#F6C36A;font-weight:700}
.ofc-fp-p{margin:0 0 6px;font-size:13.5px;line-height:1.5;color:rgba(214,226,240,.88)}
.ofc-fp-note{margin:6px 0 0;font-size:12.5px;line-height:1.45;color:rgba(170,186,206,.9)}
.ofc-fp-err{color:#F2A49C;font-size:13px}
.ofc-fp-h{margin:16px 0 6px;font-size:10.5px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:rgba(170,186,206,.9);display:flex;align-items:center;gap:6px}
.ofc-fp-h span{padding:0 7px;border-radius:999px;background:rgba(255,255,255,.08);letter-spacing:0}
.ofc-fp-row{display:flex;gap:6px}
.ofc-fp-in{flex:1;appearance:none;background:rgba(0,0,0,.28);border:1px solid rgba(255,255,255,.16);color:#EEF3F9;border-radius:8px;padding:8px 10px;font:inherit;font-size:13.5px}
.ofc-fp button{appearance:none;cursor:pointer;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.05);color:#EEF3F9;border-radius:8px;padding:6px 11px;font:inherit;font-size:12.5px;font-weight:700}
.ofc-fp button.ofc-fp-main{border-color:#EF9F27;background:#EF9F27;color:#14121F}
.ofc-fp button:disabled{opacity:.55}
.ofc-fp-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.ofc-fp-list li{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:8px;background:rgba(255,255,255,.04)}
.ofc-fp-face{width:32px;height:32px;border-radius:50%;object-fit:cover;flex-shrink:0;background:rgba(239,159,39,.2);display:inline-flex;align-items:center;justify-content:center;font-weight:800}
.ofc-fp-who{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;font-size:13.5px}
.ofc-fp-who span{font-size:12px;color:rgba(170,186,206,.85);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ofc-fp-fathom{display:inline-flex;align-items:center;gap:5px;font-size:12.5px;font-weight:700;cursor:pointer}
.ofc-fp-fathom input{accent-color:#EF9F27}
`;
