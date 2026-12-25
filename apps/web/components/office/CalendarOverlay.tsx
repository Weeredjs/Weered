"use client";

// Your calendar, in a big window over whatever you're doing (James 2026-12-06:
// "I can't find a way to my calendar at all so let's put a link to an overlay
// pop out window. Real nice and big. Then a tab in the office"). It's the
// floor calendar (FloorBook.tsx): the floor you run first, then your firm's,
// with the others you're on to switch to, under their own names
// (lib/yourCalendar.ts). Opened by OPEN_CALENDAR from the
// menu's My office row and the office's Calendar tab.

import React, { Suspense, useEffect, useState } from "react";
import FloorBook from "./FloorBook";
import Portal from "./Portal";
import { useFloors } from "./useOffice";
import { onVeil } from "@/lib/a11y";
import { readUiPrefs } from "@/lib/uiPrefs";
import { firstCalendar, isYours, sortCalendars, type CalendarFloor } from "@/lib/yourCalendar";

export const OPEN_CALENDAR = "office:calendar";
const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

export function openCalendar(floorId = "") {
  window.dispatchEvent(new CustomEvent(OPEN_CALENDAR, { detail: floorId }));
}

export default function CalendarOverlay() {
  const [open, setOpen] = useState(false);
  const [want, setWant] = useState("");
  const [mine, setMine] = useState<CalendarFloor[] | null>(null);
  const [pick, setPick] = useState("");
  const floors = useFloors();

  useEffect(() => {
    const show = (e: Event) => {
      setWant(String((e as CustomEvent).detail || ""));
      setOpen(true);
    };
    window.addEventListener(OPEN_CALENDAR, show);
    return () => window.removeEventListener(OPEN_CALENDAR, show);
  }, []);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);

  // The firms' floors this member is on, their own first.
  useEffect(() => {
    if (!open || !floors) return;
    let off = false;
    fetch(`${API}/me/lobbies`, { credentials: "include" })
      .then((r) => r.json())
      .then((j) => {
        if (off) return;
        const firm = new Map(
          floors
            .filter((f) => f.kind !== "commons" && (f as any).tier !== "space")
            .map((f) => [f.id, f.name]),
        );
        const home = String((readUiPrefs() as any)?.officeHome?.floor || "");
        const list: CalendarFloor[] = (Array.isArray(j?.lobbies) ? j.lobbies : [])
          .filter((l: any) => firm.has(String(l.id)))
          .map((l: any) => ({
            id: String(l.id),
            name: firm.get(String(l.id)) || String(l.name || l.id),
            runs: l.role === "OWNER" || Number(l.roleLevel) >= 4,
            firm: String(l.id) === home,
          }));
        if (home && firm.has(home) && !list.some((m) => m.id === home))
          list.push({ id: home, name: firm.get(home)!, runs: false, firm: true });
        setMine(sortCalendars(list));
      })
      .catch(() => setMine([]));
    return () => {
      off = true;
    };
  }, [open, floors]);

  useEffect(() => {
    if (mine) setPick(firstCalendar(mine, want));
  }, [mine, want]);

  if (!open) return null;
  const shown = mine?.find((m) => m.id === pick);
  return (
    <Portal>
      <div className="ofc-cal-veil" role="presentation" onClick={onVeil(() => setOpen(false))}>
        <style>{CSS}</style>
        <div
          className="ofc-cal"
          role="dialog"
          aria-modal="true"
          aria-label="Your calendar and booking page"
        >
          <header>
            <b>
              {shown && !isYours(shown)
                ? `${shown.name}'s booking page`
                : "Your calendar and booking page"}
            </b>
            {mine && (mine.length > 1 || (mine.length > 0 && !pick)) && (
              <div className="ofc-cal-floors" role="tablist" aria-label="Which floor">
                {mine.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    role="tab"
                    aria-selected={pick === m.id}
                    className={pick === m.id ? "is-on" : ""}
                    onClick={() => setPick(m.id)}
                  >
                    {m.name}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              className="ofc-cal-x"
              aria-label="Close"
              onClick={() => setOpen(false)}
            >
              ×
            </button>
          </header>
          <div className="ofc-cal-body">
            {mine === null ? (
              <p className="ofc-cal-note">Reading your floors…</p>
            ) : !pick ? (
              <div className="ofc-cal-note">
                <p>
                  Your calendar lives on your firm&apos;s floor, and you&apos;re not on one yet.
                </p>
                <p>
                  <a href="/firm">Open your firm&apos;s floor</a>, or set your firm in the menu and
                  ask its owner to confirm you.
                </p>
                {mine.length > 0 && (
                  <p>To book time with a firm whose floor you&apos;ve joined, pick it above.</p>
                )}
              </div>
            ) : (
              <Suspense fallback={<p className="ofc-cal-note">Opening…</p>}>
                <FloorBook key={pick} lobbyId={pick} />
              </Suspense>
            )}
          </div>
        </div>
      </div>
    </Portal>
  );
}

const CSS = `
.ofc-cal-veil{position:fixed;inset:0;z-index:9150;background:rgba(4,12,24,.66);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:3vh 2vw}
.ofc-cal{width:min(1100px,96vw);height:min(900px,100%);display:flex;flex-direction:column;border-radius:16px;overflow:hidden;color:#EEF3F9;background:linear-gradient(180deg,#0e2340,#0a1d35);border:1px solid rgba(239,159,39,.4);box-shadow:0 30px 80px rgba(0,0,0,.6)}
.ofc-cal header{display:flex;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid rgba(255,255,255,.08)}
.ofc-cal header b{font-size:18px}
.ofc-cal-floors{display:flex;gap:6px;flex-wrap:wrap;margin-left:8px}
.ofc-cal-floors button{appearance:none;cursor:pointer;border:1px solid rgba(239,159,39,.4);background:transparent;color:rgba(214,226,240,.9);border-radius:999px;padding:4px 12px;font:inherit;font-size:12.5px;font-weight:700}
.ofc-cal-floors button.is-on{background:#EF9F27;color:#14121F;border-color:#EF9F27}
.ofc-cal-x{margin-left:auto;appearance:none;background:none;border:none;color:rgba(170,186,206,.95);font-size:24px;cursor:pointer;line-height:1}
.ofc-cal-body{flex:1;overflow:auto;min-height:0}
.ofc-cal-body .fb-page{min-height:0;padding-top:18px}
.ofc-cal-note{padding:28px;font-size:14.5px;line-height:1.55;color:rgba(214,226,240,.9)}
.ofc-cal-note a{color:#F6C36A;font-weight:700}
`;
