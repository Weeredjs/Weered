"use client";

// A floor owner's setup checklist and "Invite your team" (James 2026-12-05:
// "Someone buys a floor and they get a tutorial to set it up or a guide. They
// go from there"). Five steps, ticked off from what the floor already holds
// (api lib/floorOnboarding.ts); each opens the place where it's done. Gone once
// all five are. The labels and hints are Daily Ops' drafts (v2, 2026-12-05).

import Portal from "./Portal";
import React, { useCallback, useEffect, useState } from "react";
import { OPEN_FLOOR_DESIGN } from "./FloorDesign";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

type Step = {
  key: "look" | "rooms" | "team" | "guest" | "meeting";
  label: string;
  done: boolean;
  /** Done by us before they claimed the floor (api preparedOf). */
  prepared?: boolean;
};

const HINTS: Record<Step["key"], string> = {
  look: "Upload your logo and pick your colours. Your floor wears your brand.",
  rooms: "Name the rooms your work needs: renewals, training, clients.",
  team: "Send the link, or add your email domain so teammates join at once.",
  guest: "For a client or a single meeting. No account needed, and it expires.",
  meeting: "Pick a room and a time. Invites go out by email.",
};

export function useSetup(lobbyId: string, on: boolean) {
  const [steps, setSteps] = useState<Step[] | null>(null);
  const load = useCallback(() => {
    if (!on) return;
    fetch(`${API}/floors/${encodeURIComponent(lobbyId)}/setup`, {
      credentials: "include",
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j?.ok && Array.isArray(j.steps) && setSteps(j.steps))
      .catch(() => {});
  }, [lobbyId, on]);
  useEffect(load, [load]);
  // Back from a step (a dialog closed, the tab came back): read it again.
  useEffect(() => {
    if (!on) return;
    const again = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", again);
    window.addEventListener("focus", load);
    return () => {
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("focus", load);
    };
  }, [on, load]);
  return { steps, reload: load };
}

export default function FloorSetup({
  lobbyId,
  steps,
  onTeam,
  onGuest,
  onTour,
  onMate,
}: {
  lobbyId: string;
  steps: Step[];
  onTeam: () => void;
  onGuest: () => void;
  /** Start the guided tour again (FloorTour.tsx). */
  onTour?: () => void;
  /** Open Mate (OfficeMate.tsx). */
  onMate?: () => void;
}) {
  const left = steps.filter((s) => !s.done).length;
  const [open, setOpen] = useState(true);
  if (!left) return null;
  const go = (k: Step["key"]) => {
    if (k === "look" || k === "rooms") window.dispatchEvent(new CustomEvent(OPEN_FLOOR_DESIGN));
    else if (k === "team") onTeam();
    else if (k === "guest") onGuest();
    else window.location.assign(`/lobby/${encodeURIComponent(lobbyId)}/book`);
  };
  return (
    <div className="ofc-setup">
      <style>{CSS}</style>
      <button
        type="button"
        className="ofc-setup-head"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <b>Set up your floor</b>
        <span>
          {5 - left} of 5 done {open ? "▴" : "▾"}
        </span>
      </button>
      <div className="ofc-setup-bar">
        <i style={{ width: `${((5 - left) / 5) * 100}%` }} />
      </div>
      {open && (onTour || onMate) && (
        <div className="ofc-setup-help">
          {onTour && (
            <button type="button" onClick={onTour}>
              Take the tour
            </button>
          )}
          {onMate && (
            <button type="button" onClick={onMate}>
              Ask Mate
            </button>
          )}
        </div>
      )}
      {open && steps.some((s) => s.prepared) && (
        // A founding floor: we built its look and rooms before they claimed it
        // (Daily Ops for James 12-06: not two struck-out items they never did).
        <p className="ofc-setup-prepared">
          We set up your logo, colours and rooms. Change anything with Design.
        </p>
      )}
      {open && (
        <ol className="ofc-setup-list">
          {steps.map((s) => (
            <li
              key={s.key}
              className={s.prepared ? "is-done is-prepared" : s.done ? "is-done" : ""}
            >
              <span className="ofc-setup-tick" aria-hidden>
                {s.done ? "✓" : ""}
              </span>
              <div>
                <b>{s.label}</b>
                {s.prepared && <span>Done for you</span>}
                {!s.done && <span>{HINTS[s.key]}</span>}
              </div>
              {!s.done && (
                <button type="button" onClick={() => go(s.key)}>
                  Start
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** The link that brings a teammate in: make a free account, land on the floor. */
export function InviteTeam({
  lobbyId,
  floorName,
  onPeople,
  onClose,
}: {
  lobbyId: string;
  floorName: string;
  onPeople: () => void;
  onClose: () => void;
}) {
  const link = `https://replyall.group/login?mode=register&next=${encodeURIComponent(`/lobby/${lobbyId}`)}`;
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <Portal>
      <div
        className="ofc-gp-veil"
        role="dialog"
        aria-modal="true"
        aria-label="Invite your team"
        onClick={onClose}
      >
        <style>{CSS}</style>
        <div className="ofc-it" onClick={(e) => e.stopPropagation()}>
          <button className="ofc-it-x" aria-label="Close" onClick={onClose}>
            ×
          </button>
          <div className="ofc-it-kicker">{floorName}</div>
          <h2>Invite your team</h2>
          <p>
            Send this link to the people you work with. Each makes a free Reply All account and
            lands on your floor.
          </p>
          <div className="ofc-it-row">
            <input readOnly value={link} onFocus={(e) => e.target.select()} />
            <button
              className="is-main"
              onClick={() =>
                void navigator.clipboard?.writeText(link).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1600);
                })
              }
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="ofc-it-note">
            Add your firm&apos;s email domain and anyone signing up with a work address on it joins
            at once. Everyone else asks, and you confirm.
          </p>
          <button
            onClick={() => {
              onClose();
              onPeople();
            }}
          >
            Your people and email domains →
          </button>
        </div>
      </div>
    </Portal>
  );
}

const CSS = `
.ofc-setup{margin-top:10px;padding:10px 12px;border-radius:10px;background:rgba(239,159,39,.07);border:1px solid rgba(239,159,39,.35)}
.ofc-setup-head{appearance:none;width:100%;display:flex;justify-content:space-between;align-items:center;gap:8px;background:none;border:none;padding:0;color:inherit;font:inherit;cursor:pointer}
.ofc-setup-head b{font-size:14px}
.ofc-setup-head span{font-size:12px;color:rgba(214,226,240,.8)}
.ofc-setup-bar{height:4px;margin:8px 0 4px;border-radius:999px;background:rgba(255,255,255,.08);overflow:hidden}
.ofc-setup-bar i{display:block;height:100%;background:#EF9F27;border-radius:999px;transition:width .4s ease}
.ofc-setup-help{display:flex;gap:12px;margin:2px 0 4px}
.ofc-setup-help button{appearance:none;cursor:pointer;background:none;border:none;padding:0;color:#F6C36A;font:inherit;font-size:12px;font-weight:700;text-decoration:underline;text-underline-offset:2px}
.ofc-setup-list{list-style:none;margin:6px 0 0;padding:0;display:flex;flex-direction:column;gap:5px}
.ofc-setup-list li{display:flex;align-items:center;gap:9px;font-size:13px}
.ofc-setup-list li > div{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.ofc-setup-list li > div span{font-size:11.5px;color:rgba(190,204,222,.85)}
.ofc-setup-list li.is-done b{opacity:.6;text-decoration:line-through}
.ofc-setup-list li.is-prepared b{opacity:.85;text-decoration:none}
.ofc-setup-prepared{margin:6px 0 2px;font-size:12px;line-height:1.45;color:#F6C36A}
.ofc-setup-tick{width:18px;height:18px;flex-shrink:0;border-radius:50%;border:1.5px solid rgba(239,159,39,.6);display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;color:#14121F}
.ofc-setup-list li.is-done .ofc-setup-tick{background:#EF9F27;border-color:#EF9F27}
.ofc-setup-list button{appearance:none;cursor:pointer;border:1px solid rgba(239,159,39,.55);background:rgba(239,159,39,.14);color:#F6C36A;border-radius:7px;padding:3px 10px;font:inherit;font-size:12px;font-weight:700}
.ofc-gp-veil{position:fixed;inset:0;z-index:9100;background:rgba(4,12,24,.62);backdrop-filter:blur(3px);display:flex;align-items:flex-start;justify-content:center;padding:60px 14px 16px}
.ofc-it{position:relative;width:min(560px,100%);box-sizing:border-box;padding:20px;border-radius:14px;color:#EEF3F9;background:linear-gradient(180deg,#132c4d,#0e2340);border:1px solid rgba(239,159,39,.3);box-shadow:0 24px 60px rgba(0,0,0,.55);display:flex;flex-direction:column;gap:10px}
.ofc-it h2{margin:0;font-size:22px}
.ofc-it p{margin:0;font-size:13.5px;line-height:1.5;color:rgba(214,226,240,.88)}
.ofc-it .ofc-it-note{font-size:12.5px;color:rgba(170,186,206,.9)}
.ofc-it-x{position:absolute;top:10px;right:12px;background:none!important;border:none!important;color:rgba(170,186,206,.9);font-size:20px;cursor:pointer}
.ofc-it-kicker{font-size:10.5px;letter-spacing:.16em;text-transform:uppercase;color:#F6C36A;font-weight:700}
.ofc-it-row{display:flex;gap:6px}
.ofc-it-row input{flex:1;appearance:none;background:rgba(239,159,39,.08);border:1px solid rgba(239,159,39,.5);color:#fff;border-radius:8px;padding:8px 10px;font:inherit;font-size:12.5px}
.ofc-it button{appearance:none;cursor:pointer;align-self:flex-start;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.05);color:#EEF3F9;border-radius:8px;padding:7px 12px;font:inherit;font-size:13px;font-weight:700}
.ofc-it button.is-main{border-color:#EF9F27;background:#EF9F27;color:#14121F}
`;
