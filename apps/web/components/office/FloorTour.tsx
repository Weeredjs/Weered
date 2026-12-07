"use client";

// The setup tour (James 2026-12-06: "a full tutorial with faded screen overlays
// with prompts and a guide process"; his go: build it before he walks his test
// floor). The screen dims, the control for one checklist step is lit, and a
// prompt says what it's for: Next, Back, Skip tour. Pressing the lit control
// does the step, and ends the tour there; the checklist starts it again.
//
// Targets: the floor's Design button (.weered-lobby-design, the lobby page's
// header) and the front desk's buttons (data-tour="team" | "guest" | "meeting").

import Portal from "./Portal";
import React, { useCallback, useEffect, useLayoutEffect, useState } from "react";

export type TourStep = {
  key: "look" | "rooms" | "team" | "guest" | "meeting";
  label: string;
  done: boolean;
  prepared?: boolean;
};

/** Ask the floor's checklist to start the tour (FrontDesk listens). */
export const OPEN_FLOOR_TOUR = "office:floor-tour";

const TARGET: Record<TourStep["key"], string> = {
  look: ".weered-lobby-design",
  rooms: ".weered-lobby-design",
  team: '[data-tour="team"]',
  guest: '[data-tour="guest"]',
  meeting: '[data-tour="meeting"]',
};

// The checklist's approved hints (Daily Ops v2), then where the lit control is.
const SAY: Record<TourStep["key"], [string, string]> = {
  look: [
    "Upload your logo and pick your colours. Your floor wears your brand.",
    "It's all under Design, lit up here.",
  ],
  rooms: [
    "Name the rooms your work needs: renewals, training, clients.",
    "Rooms are in the same Design panel, below your logo.",
  ],
  team: [
    "Send the link, or add your email domain so teammates join at once.",
    "Invite your team gives you the link.",
  ],
  guest: [
    "For a client or a single meeting. No account needed, and it expires.",
    "Guest passes makes one in a few seconds.",
  ],
  meeting: ["Pick a room and a time. Invites go out by email.", "Your calendar is here."],
};

const seenKey = (id: string) => `ra-floor-tour:${id}`;

/** Whether this floor's tour has been seen on this browser. */
export function tourSeen(lobbyId: string): boolean {
  try {
    return localStorage.getItem(seenKey(lobbyId)) === "1";
  } catch {
    return true;
  }
}

export default function FloorTour({
  lobbyId,
  steps: all,
  onClose,
  onMate,
}: {
  lobbyId: string;
  steps: TourStep[];
  onClose: () => void;
  /** Open Mate beside the tour. */
  onMate?: () => void;
}) {
  // A founding floor someone claimed: one stop for what we built ("change it
  // anytime"), then their own steps (Daily Ops for James 12-06).
  const claimed = all.some((s) => s.prepared);
  const steps = claimed ? all.filter((s) => s.key !== "rooms") : all;
  const first = claimed
    ? 0
    : Math.max(
        0,
        steps.findIndex((s) => !s.done),
      );
  const [i, setI] = useState(first);
  const [hole, setHole] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const step = steps[i];

  const done = useCallback(() => {
    try {
      localStorage.setItem(seenKey(lobbyId), "1");
    } catch {}
    onClose();
  }, [lobbyId, onClose]);

  // Find the lit control, bring it into view, and follow it as the page moves.
  useLayoutEffect(() => {
    if (!step) return;
    const el = document.querySelector(TARGET[step.key]) as HTMLElement | null;
    if (!el) return setHole(null);
    el.scrollIntoView({ block: "center", inline: "nearest" });
    const measure = () => {
      const r = el.getBoundingClientRect();
      setHole(
        r.width && r.height
          ? { x: r.left - 6, y: r.top - 6, w: r.width + 12, h: r.height + 12 }
          : null,
      );
    };
    measure();
    const t = setTimeout(measure, 250);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    // Pressing the lit control does the step: the tour steps aside.
    const press = () => done();
    el.addEventListener("click", press);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
      el.removeEventListener("click", press);
    };
  }, [step, done]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") done();
      else if (e.key === "ArrowRight") setI((n) => Math.min(steps.length - 1, n + 1));
      else if (e.key === "ArrowLeft") setI((n) => Math.max(0, n - 1));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [done, steps.length]);

  if (!step) return null;
  const last = i === steps.length - 1;
  const vw = typeof window !== "undefined" ? window.innerWidth : 1200;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const W = Math.min(340, vw - 24);
  // The prompt sits under the lit control, or over it if there's no room below.
  const card: React.CSSProperties = hole
    ? {
        left: Math.max(12, Math.min(vw - W - 12, hole.x + hole.w / 2 - W / 2)),
        ...(hole.y + hole.h + 220 < vh
          ? { top: hole.y + hole.h + 12 }
          : { top: Math.max(12, hole.y - 12 - 210) }),
      }
    : { left: (vw - W) / 2, top: Math.max(24, vh / 2 - 120) };

  const shade = "rgba(4,12,24,.72)";
  return (
    <Portal>
      <div
        className="ofc-tour"
        role="dialog"
        aria-modal="true"
        aria-label="Set up your floor: tour"
      >
        <style>{CSS}</style>
        {hole ? (
          <>
            {/* Four panes around the lit control, so it can still be pressed. */}
            <div
              className="ofc-tour-pane"
              style={{ left: 0, top: 0, right: 0, height: Math.max(0, hole.y), background: shade }}
            />
            <div
              className="ofc-tour-pane"
              style={{ left: 0, top: hole.y + hole.h, right: 0, bottom: 0, background: shade }}
            />
            <div
              className="ofc-tour-pane"
              style={{
                left: 0,
                top: hole.y,
                width: Math.max(0, hole.x),
                height: hole.h,
                background: shade,
              }}
            />
            <div
              className="ofc-tour-pane"
              style={{
                left: hole.x + hole.w,
                top: hole.y,
                right: 0,
                height: hole.h,
                background: shade,
              }}
            />
            <div
              className="ofc-tour-ring"
              style={{ left: hole.x, top: hole.y, width: hole.w, height: hole.h }}
            />
          </>
        ) : (
          <div className="ofc-tour-pane" style={{ inset: 0, background: shade }} />
        )}
        <div className="ofc-tour-card" style={{ ...card, width: W }}>
          <div className="ofc-tour-kicker">
            Step {i + 1} of {steps.length}
            {step.done && !step.prepared && <span className="ofc-tour-done">✓ done</span>}
          </div>
          <h3>{step.prepared ? "Your floor, ready" : step.label}</h3>
          <p>
            {step.prepared
              ? "We set up your logo, colours and rooms. Change any of it with Design, anytime."
              : SAY[step.key][0]}
          </p>
          <p className="ofc-tour-where">
            {hole ? SAY[step.key][1] : "Find it on your front desk."}
          </p>
          <div className="ofc-tour-dots" aria-hidden>
            {steps.map((s, n) => (
              <i key={s.key} className={n === i ? "is-on" : s.done ? "is-done" : ""} />
            ))}
          </div>
          <div className="ofc-tour-row">
            <button type="button" className="ofc-tour-skip" onClick={done}>
              Skip tour
            </button>
            {onMate && (
              <button type="button" className="ofc-tour-skip" onClick={onMate}>
                Ask Mate
              </button>
            )}
            <span style={{ flex: 1 }} />
            {i > 0 && (
              <button type="button" onClick={() => setI(i - 1)}>
                Back
              </button>
            )}
            <button type="button" className="is-main" onClick={() => (last ? done() : setI(i + 1))}>
              {last ? "Finish" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </Portal>
  );
}

const CSS = `
.ofc-tour{position:fixed;inset:0;z-index:9300;pointer-events:none}
.ofc-tour-pane{position:fixed;pointer-events:auto;transition:all .25s ease}
.ofc-tour-ring{position:fixed;border-radius:10px;box-shadow:0 0 0 2px #EF9F27,0 0 24px rgba(239,159,39,.55);pointer-events:none;transition:all .25s ease}
.ofc-tour-card{position:fixed;pointer-events:auto;box-sizing:border-box;padding:16px 16px 14px;border-radius:14px;color:#EEF3F9;background:linear-gradient(180deg,#132c4d,#0e2340);border:1px solid rgba(239,159,39,.45);box-shadow:0 24px 60px rgba(0,0,0,.6);transition:top .25s ease,left .25s ease}
.ofc-tour-card h3{margin:4px 0 6px;font-size:18px}
.ofc-tour-card p{margin:0 0 6px;font-size:13.5px;line-height:1.5;color:rgba(214,226,240,.9)}
.ofc-tour-card .ofc-tour-where{color:#F6C36A;font-weight:600}
.ofc-tour-kicker{font-size:10.5px;letter-spacing:.16em;text-transform:uppercase;color:#F6C36A;font-weight:700;display:flex;gap:8px;align-items:center}
.ofc-tour-done{letter-spacing:.04em;text-transform:none;color:rgba(170,186,206,.9)}
.ofc-tour-dots{display:flex;gap:5px;margin:8px 0 10px}
.ofc-tour-dots i{width:7px;height:7px;border-radius:50%;background:rgba(255,255,255,.18)}
.ofc-tour-dots i.is-done{background:rgba(239,159,39,.45)}
.ofc-tour-dots i.is-on{background:#EF9F27}
.ofc-tour-row{display:flex;align-items:center;gap:6px}
.ofc-tour-row button{appearance:none;cursor:pointer;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.05);color:#EEF3F9;border-radius:8px;padding:6px 12px;font:inherit;font-size:13px;font-weight:700}
.ofc-tour-row button.is-main{border-color:#EF9F27;background:#EF9F27;color:#14121F}
.ofc-tour-row button.ofc-tour-skip{border-color:transparent;background:none;color:rgba(170,186,206,.95);padding:6px 6px;font-weight:600}
@media (prefers-reduced-motion: reduce){.ofc-tour-pane,.ofc-tour-ring,.ofc-tour-card{transition:none}}
`;
