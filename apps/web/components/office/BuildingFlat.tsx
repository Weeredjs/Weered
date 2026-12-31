"use client";

// The building as a drawing: what BuildingView shows where motion is turned off
// or there is no graphics card for the harbour scene (./building/Building3D.tsx).
//
// The office as the directory describes it, in elevation. The Commons at street
// level, each firm's suite a storey above it, an empty storey waiting for the
// next firm, and the advisory office on top. A window is a room, and it is lit
// when someone is in it, so the picture is the building as it is right now and
// nothing in it is staged. The sky is the hour in Halifax. Press a storey to go
// there; the lift follows the pointer.
//
// The drawing fits whatever box it is given: the storeys stand a little
// taller in a tall one and the rest is sky.

import React, { useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { guestLobbyId } from "@/lib/guestSession";
import {
  founderDoor,
  goToFloor,
  onReplyAll,
  tierLabel,
  type OfficeFloor,
} from "@/lib/officeFloors";
import { useFloors } from "./useOffice";
import { useMinute } from "@/lib/sharedStore";
import { OWNER } from "@/lib/owner";

const W = 300;
const BX = 16;
const BW = 268;
const SUITE_H = 46;
const COMMONS_H = 60;
const VACANT_H = 32;
const TOP_H = 40;
const GROUND_H = 30;
const MIN_SKY = 36;
const SHAFT_X = BX + BW - 18;
/** Where a storey's right-hand words end: clear of the lift. */
const RIGHT = SHAFT_X - 9;
const SERIF = "Georgia,'Iowan Old Style',Cambria,'Times New Roman',serif";
const GOLD = "var(--o-d9b878)";

type Sky = { top: string; mid: string; low: string; time: "night" | "dawn" | "day" | "dusk" };

/** The sky for an hour of the day at the office. */
function skyAt(hour: number): Sky {
  if (hour >= 6 && hour < 8)
    return { top: "#0E2340", mid: "#3B3A5E", low: "#C98F5B", time: "dawn" };
  if (hour >= 8 && hour < 16)
    return { top: "#123058", mid: "#1F4777", low: "#3D6A9A", time: "day" };
  if (hour >= 16 && hour < 19)
    return { top: "#0F1B38", mid: "#4B3857", low: "#C8854C", time: "dusk" };
  return { top: "#040C1B", mid: "#0A1A33", low: "#14305A", time: "night" };
}

function halifaxHour(now: number): number {
  try {
    const h = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Halifax",
      hour: "numeric",
      hour12: false,
    }).format(new Date(now));
    return Number(h) % 24;
  } catch {
    return new Date(now).getHours();
  }
}

/** Stars as a share of the sky: x, y (0 to 1), and when each one twinkles. */
const STARS: [number, number, number][] = [
  [0.05, 0.1, 0],
  [0.12, 0.42, 1.3],
  [0.17, 0.07, 2.1],
  [0.29, 0.22, 0.6],
  [0.4, 0.05, 2.8],
  [0.55, 0.16, 1.7],
  [0.68, 0.08, 0.3],
  [0.79, 0.3, 2.4],
  [0.87, 0.52, 1.1],
  [0.95, 0.36, 3.1],
  [0.08, 0.66, 2.2],
  [0.92, 0.72, 0.9],
  [0.33, 0.5, 1.9],
  [0.62, 0.44, 0.2],
];

/** Clouds as a share of the sky: x, y, width, and how long each takes to drift. */
const CLOUDS: [number, number, number, number][] = [
  [0.08, 0.2, 74, 70],
  [0.55, 0.42, 96, 95],
  [0.3, 0.68, 60, 80],
];

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** A storey's windows: its hall, then its rooms. Lit where someone is. */
function windowsOf(f: OfficeFloor, here: number): { label: string; here: number }[] {
  const rooms = (f.roomList || []).slice(0, 6);
  const inRooms = rooms.reduce((n, r) => n + r.here, 0);
  return [
    { label: "The floor", here: Math.max(0, here - inRooms) },
    ...rooms.map((r) => ({ label: r.name, here: r.here })),
  ];
}

const caps = {
  textAnchor: "end" as const,
  fontSize: 7.8,
  letterSpacing: ".12em",
  fontWeight: 600,
  style: { textTransform: "uppercase" as const },
};

export default function BuildingFlat({ className = "" }: { className?: string }) {
  const floors = useFloors();
  const now = useMinute();
  const pathname = usePathname() || "";
  const here = guestLobbyId(pathname);
  const [hover, setHover] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  // The box the drawing has, as height over width.
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [ratio, setRatio] = useState(1.5);
  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 40 && r.height > 40) setRatio(Math.round((r.height / r.width) * 100) / 100);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The founder's office on Reply All; the Review Room's door on ECEB's host.
  const founder = floors ? founderDoor() : null;
  const ra = !!floors && onReplyAll();
  const commons = floors?.find((f) => f.kind === "commons") || null;
  const suites = useMemo(() => (floors || []).filter((f) => f.kind === "suite"), [floors]);
  // The visitor is on their own floor, whatever the last read of it said.
  const hereOn = (f: OfficeFloor) => (f.id === here ? Math.max(f.here, 1) : f.here);
  const people = (floors || []).reduce((n, f) => n + hereOn(f), 0);
  const sky = skyAt(halifaxHour(now));

  // Storeys from the roof down: the office, a vacant storey, the suites (the
  // first listed lowest, so they read up from the street), the Commons.
  const stack = TOP_H + VACANT_H + suites.length * SUITE_H + COMMONS_H;
  const want = W * ratio;
  // In a tall box the storeys stand taller, by up to half as much again.
  const k = Math.min(1.5, Math.max(1, (want - GROUND_H - 150) / stack));
  const suiteH = SUITE_H * k;
  const commonsH = COMMONS_H * k;
  const vacantH = VACANT_H * k;
  const topH = TOP_H * k;
  const H = Math.max(Math.round(want), Math.round(stack * k + GROUND_H + MIN_SKY));
  const yGround = H - GROUND_H;
  const yCommons = yGround - commonsH;
  const suiteY = (i: number) => yCommons - (i + 1) * suiteH;
  const yVacant = yCommons - suites.length * suiteH - vacantH;
  const yTop = yVacant - topH;
  const skyH = Math.max(yTop - 24, 20);
  // A box wider than the building gets more sky and harbour either side.
  const VW = Math.max(W, Math.round(H / ratio));
  const dx = (VW - W) / 2;

  const go = async (f: OfficeFloor) => {
    if (busy || f.id === here) return;
    setBusy(f.id);
    setErr("");
    const problem = await goToFloor(f.id);
    if (problem) {
      setBusy("");
      setErr(problem);
    }
  };
  const act = (f: OfficeFloor) => ({
    role: "button" as const,
    tabIndex: f.id === here ? -1 : 0,
    onClick: () => go(f),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        void go(f);
      }
    },
    onMouseEnter: () => setHover(f.id),
    onMouseLeave: () => setHover(""),
    onFocus: () => setHover(f.id),
    onBlur: () => setHover(""),
  });

  // The lift waits at the storey under the pointer, else where the visitor is.
  const liftAt = hover || here;
  const liftIndex = suites.findIndex((s) => s.id === liftAt);
  const liftY = liftIndex >= 0 ? suiteY(liftIndex) + suiteH - 18 : yGround - 18;

  const storey = (f: OfficeFloor, y: number, h: number, big: boolean) => {
    const current = f.id === here;
    const count = hereOn(f);
    const wins = windowsOf(f, count);
    const lit = wins.some((w) => w.here > 0);
    const nameY = y + (big ? 19 : 16);
    const wy = nameY + 8;
    const wh = Math.max(11, Math.min(big ? 34 : 30, y + h - wy - 8));
    // The Commons' doors stand at its right, so its windows and count stop short.
    const right = big ? RIGHT - 44 : RIGHT;
    return (
      <g
        key={f.id}
        className={`ofc-bld-floor${current ? " is-here" : ""}`}
        aria-label={`${f.name}, ${tierLabel(f)}${f.demo ? ", demo suite" : ""}: ${
          count ? `${count} here` : "quiet"
        }${current ? ". You are here." : ". Go to this floor."}`}
        {...act(f)}
      >
        <title>
          {[
            `${f.name}${f.demo ? " (demo suite, a made-up firm)" : ""}`,
            ...wins.filter((w) => w.here > 0).map((w) => `${w.label}: ${w.here} here`),
          ].join("\n")}
        </title>
        <rect
          className="ofc-bld-face"
          x={BX}
          y={y}
          width={BW}
          height={h}
          fill={current ? "url(#ofc-bld-here)" : "url(#ofc-bld-face)"}
          stroke={current ? GOLD : "var(--o-2c4e7c)"}
          strokeWidth={current ? 1.4 : 1}
        />
        {/* the slab's lit edge */}
        <line
          x1={BX + 1}
          y1={y + 0.8}
          x2={BX + BW - 1}
          y2={y + 0.8}
          stroke="rgba(255,255,255,.09)"
        />
        {current && <rect x={BX} y={y} width={3} height={h} fill={GOLD} />}
        <text
          x={BX + 12}
          y={nameY}
          fontFamily={SERIF}
          fontWeight={400}
          fontSize={big ? 14 : 12.5}
          fill={current ? "#F3DDAA" : "rgba(236,242,250,.96)"}
        >
          {clip(f.name, 24)}
        </text>
        <text x={RIGHT} y={nameY - 1} fill="rgba(163,180,202,.9)" {...caps}>
          {tierLabel(f)}
          {f.demo ? " · demo" : ""}
        </text>
        {wins.map((w, i) => {
          const wx = BX + 12 + i * 21;
          if (wx + 15 > right - 46) return null;
          return w.here > 0 ? (
            <g key={i}>
              <rect
                x={wx - 2.5}
                y={wy - 2.5}
                width={20}
                height={wh + 5}
                rx={2}
                fill="rgba(242,207,138,.22)"
                filter="url(#ofc-bld-glow)"
              />
              <rect
                className="ofc-bld-lit"
                style={{ animationDelay: `${(i * 0.7) % 5}s` }}
                x={wx}
                y={wy}
                width={15}
                height={wh}
                rx={1.2}
                fill="url(#ofc-bld-lamp)"
              />
              <line
                x1={wx + 7.5}
                y1={wy}
                x2={wx + 7.5}
                y2={wy + wh}
                stroke="rgba(150,108,40,.55)"
                strokeWidth={0.8}
              />
            </g>
          ) : (
            <g key={i}>
              <rect
                x={wx}
                y={wy}
                width={15}
                height={wh}
                rx={1.2}
                fill="var(--o-0a1d35)"
                stroke="var(--o-22446f)"
                strokeWidth={0.8}
              />
              <line
                x1={wx + 7.5}
                y1={wy}
                x2={wx + 7.5}
                y2={wy + wh}
                stroke="var(--o-1b3a62)"
                strokeWidth={0.8}
              />
            </g>
          );
        })}
        <text
          x={right}
          y={wy + wh / 2 + 3.2}
          textAnchor="end"
          fontSize={9.5}
          fontWeight={lit ? 600 : 400}
          fill={lit ? "#7FD3A8" : "rgba(163,180,202,.62)"}
        >
          {busy === f.id
            ? "Going…"
            : current
              ? count > 1
                ? `You + ${count - 1}`
                : "You're here"
              : count > 0
                ? `${count} here`
                : "Quiet"}
        </text>
      </g>
    );
  };

  const mastX = BX + BW / 2 + 40;

  return (
    <section className={`ofc-card ${className}`} aria-label="The building">
      <div className="ofc-head">
        <span className="ofc-title">The building</span>
        <div className="ofc-head-right">
          {people > 0 && <span className="ofc-live" aria-hidden />}
          <span className="ofc-kicker">
            {floors === null
              ? "Reading the board"
              : people === 1
                ? "1 person in"
                : `${people} people in`}
          </span>
        </div>
      </div>
      <div className="ofc-building" ref={boxRef}>
        <svg
          viewBox={`0 0 ${VW} ${H}`}
          preserveAspectRatio="xMidYMax meet"
          role="group"
          aria-label="The building, floor by floor"
        >
          <defs>
            <linearGradient id="ofc-bld-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={sky.top} />
              <stop offset="0.6" stopColor={sky.mid} />
              <stop offset="1" stopColor={sky.low} />
            </linearGradient>
            <linearGradient id="ofc-bld-face" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="var(--o-1b3c69)" />
              <stop offset="0.55" stopColor="var(--o-15315a)" />
              <stop offset="1" stopColor="var(--o-0f2748)" />
            </linearGradient>
            <linearGradient id="ofc-bld-here" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="var(--o-30435f)" />
              <stop offset="1" stopColor="var(--o-1d3252)" />
            </linearGradient>
            <linearGradient id="ofc-bld-lamp" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#FFE9B8" />
              <stop offset="1" stopColor="#E9B95F" />
            </linearGradient>
            <linearGradient
              id="ofc-bld-water"
              gradientUnits="userSpaceOnUse"
              x1="0"
              y1={yGround}
              x2="0"
              y2={H}
            >
              <stop offset="0" stopColor="#0B2244" />
              <stop offset="1" stopColor="#06142A" />
            </linearGradient>
            <filter id="ofc-bld-glow" x="-60%" y="-60%" width="220%" height="220%">
              <feGaussianBlur stdDeviation="2.6" />
            </filter>
            <filter id="ofc-bld-soft" x="-100%" y="-100%" width="300%" height="300%">
              <feGaussianBlur stdDeviation="6" />
            </filter>
          </defs>

          <rect x="0" y="0" width={VW} height={H} fill="url(#ofc-bld-sky)" />

          {sky.time === "night" && (
            <>
              {STARS.map(([x, y, d], i) => (
                <circle
                  key={i}
                  className="ofc-bld-star"
                  style={{ animationDelay: `${d}s` }}
                  cx={x * VW}
                  cy={6 + y * skyH}
                  r={i % 4 === 0 ? 1 : 0.65}
                  fill="#DCE7F5"
                />
              ))}
              {skyH > 70 && (
                <g>
                  <circle
                    cx={VW - 54}
                    cy={44}
                    r={14}
                    fill="rgba(230,214,170,.3)"
                    filter="url(#ofc-bld-soft)"
                  />
                  <path
                    d={`M ${VW - 54} 32 a 12 12 0 1 0 9.5 19.4 a 9.6 9.6 0 1 1 -9.5 -19.4 z`}
                    fill="#EFE2BD"
                  />
                </g>
              )}
            </>
          )}
          {sky.time === "day" && skyH > 60 && (
            <>
              <circle
                cx={VW - 56}
                cy={42}
                r={20}
                fill="rgba(255,236,186,.5)"
                filter="url(#ofc-bld-soft)"
              />
              <circle cx={VW - 56} cy={42} r={9} fill="#FFF1CC" opacity=".92" />
              {CLOUDS.map(([x, y, w, secs], i) => (
                <g
                  key={i}
                  className="ofc-bld-cloud"
                  style={{ animationDuration: `${secs}s` }}
                  fill="rgba(236,242,250,.13)"
                >
                  <ellipse cx={x * VW + w / 2} cy={10 + y * skyH} rx={w / 2} ry={5.5} />
                  <ellipse cx={x * VW + w * 0.36} cy={6 + y * skyH} rx={w * 0.24} ry={6} />
                  <ellipse cx={x * VW + w * 0.62} cy={5 + y * skyH} rx={w * 0.2} ry={5} />
                </g>
              ))}
            </>
          )}

          {/* the street, and the harbour past it */}
          <rect x="0" y={yGround} width={VW} height={GROUND_H} fill="url(#ofc-bld-water)" />
          <line x1="0" y1={yGround + 0.5} x2={VW} y2={yGround + 0.5} stroke="#3A5D8C" />

          <g transform={`translate(${dx} 0)`}>
            {/* the roof: a mast and its lamp */}
            <line x1={mastX} y1={yTop} x2={mastX} y2={yTop - 22} stroke="#5B7BA6" strokeWidth="1" />
            <circle className="ofc-bld-beacon" cx={mastX} cy={yTop - 23} r="2" fill="#F08A68" />

            {/* the advisory office, set back on top */}
            <a
              href={founder || undefined}
              aria-label={
                ra ? `${OWNER}'s office` : `${OWNER}'s office: the Review Room, at the front door`
              }
            >
              <title>
                {ra ? `${OWNER}'s office` : `${OWNER}'s office: the Review Room, at the front door`}
              </title>
              <g className="ofc-bld-floor">
                <rect
                  className="ofc-bld-face"
                  x={BX + 36}
                  y={yTop}
                  width={BW - 72}
                  height={topH}
                  fill="url(#ofc-bld-face)"
                  stroke="var(--o-2c4e7c)"
                />
                <line
                  x1={BX + 37}
                  y1={yTop + 0.8}
                  x2={BX + BW - 37}
                  y2={yTop + 0.8}
                  stroke="rgba(217,184,120,.55)"
                />
                <g
                  transform={`translate(${BX + 46} ${yTop + topH / 2 - 10}) scale(.8)`}
                  fill="none"
                  stroke={GOLD}
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="5" r="2.4" />
                  <line x1="12" y1="7.4" x2="12" y2="21" />
                  <line x1="7.5" y1="10.5" x2="16.5" y2="10.5" />
                  <path d="M5 16a7 5 0 0 0 14 0" />
                </g>
                <text
                  x={BX + 72}
                  y={yTop + topH / 2 - 1.5}
                  fontFamily={SERIF}
                  fontWeight={400}
                  fontSize="12.5"
                  fill="rgba(236,242,250,.96)"
                >
                  {OWNER}
                </text>
                <text
                  x={BX + 72}
                  y={yTop + topH / 2 + 10.5}
                  fontSize="8.2"
                  fontWeight={400}
                  fill="rgba(163,180,202,.92)"
                >
                  {ra ? "Founder of Reply All" : "The Review Room"}
                </text>
                <text
                  x={BX + BW - 44}
                  y={yTop + topH / 2 + 2.5}
                  fill="rgba(163,180,202,.9)"
                  {...caps}
                >
                  {ra ? "Office" : "Advisory"}
                </text>
              </g>
            </a>

            {/* a storey waiting for the next firm */}
            <a
              href={ra ? "/firm" : "/book"}
              target="_blank"
              rel="noopener"
              aria-label="Ask for a suite for your firm"
            >
              <title>A suite for your firm: book a time to talk</title>
              <g className="ofc-bld-floor">
                <rect
                  className="ofc-bld-face"
                  x={BX}
                  y={yVacant}
                  width={BW}
                  height={vacantH}
                  fill="rgba(13,33,61,.52)"
                  stroke="rgba(217,184,120,.62)"
                  strokeDasharray="4 3"
                />
                <text
                  x={BX + 12}
                  y={yVacant + vacantH / 2 + 4}
                  fontFamily={SERIF}
                  fontWeight={400}
                  fontSize="12.5"
                  fontStyle="italic"
                  fill="rgba(217,184,120,.96)"
                >
                  Your firm&apos;s suite
                </text>
                <text x={BX + BW - 12} y={yVacant + vacantH / 2 + 3} fill={GOLD} {...caps}>
                  Vacant · ask →
                </text>
              </g>
            </a>

            {suites.map((f, i) => storey(f, suiteY(i), suiteH, false))}
            {commons && storey(commons, yCommons, commonsH, true)}

            {/* the Commons' doors under their awning, lit when the floor is */}
            {commons && (
              <g pointerEvents="none">
                <rect
                  x={RIGHT - 34}
                  y={yGround - 27}
                  width={34}
                  height={27}
                  fill={hereOn(commons) > 0 ? "url(#ofc-bld-lamp)" : "var(--o-0a1d35)"}
                  stroke={hereOn(commons) > 0 ? "#F3DDAA" : "var(--o-22446f)"}
                  strokeWidth="0.8"
                />
                <line
                  x1={RIGHT - 17}
                  y1={yGround - 27}
                  x2={RIGHT - 17}
                  y2={yGround}
                  stroke={hereOn(commons) > 0 ? "#B98A3C" : "var(--o-22446f)"}
                  strokeWidth="0.8"
                />
                <path
                  d={`M ${RIGHT - 40} ${yGround - 29} h 46 l -4 -6 h -38 z`}
                  fill="var(--o-c6a15b)"
                />
                {hereOn(commons) > 0 && (
                  <path
                    d={`M ${RIGHT - 34} ${yGround} h 34 l 9 ${GROUND_H - 8} h -52 z`}
                    fill="rgba(242,207,138,.1)"
                  />
                )}
              </g>
            )}

            {/* the lift */}
            <g pointerEvents="none">
              <rect
                x={SHAFT_X}
                y={yVacant + vacantH + 3}
                width={11}
                height={yGround - yVacant - vacantH - 6}
                rx="1.5"
                fill="rgba(6,16,31,.62)"
                stroke="var(--o-22446f)"
                strokeWidth="0.7"
              />
              <rect
                className="ofc-bld-car"
                x={SHAFT_X + 1.5}
                y={0}
                width={8}
                height={14}
                rx="1"
                fill="url(#ofc-bld-lamp)"
                style={{ transform: `translateY(${liftY}px)` }}
              />
            </g>

            <g className="ofc-bld-shimmer" stroke="rgba(217,184,120,.34)" strokeLinecap="round">
              <line x1={BX + 30} y1={yGround + 8} x2={BX + 84} y2={yGround + 8} />
              <line x1={BX + 120} y1={yGround + 14} x2={BX + 190} y2={yGround + 14} />
              <line x1={BX + 12} y1={yGround + 20} x2={BX + 62} y2={yGround + 20} />
              <line x1={BX + 150} y1={yGround + 23} x2={BX + 216} y2={yGround + 23} />
            </g>
          </g>
        </svg>
      </div>
      <div className="ofc-foot">
        {err ? (
          <span role="alert" style={{ color: "#E9A39E" }}>
            {err}
          </span>
        ) : (
          <>
            A lit window is a room with someone in it. Press a floor to go there.
            {suites.some((s) => s.demo) ? " Demo suites are made-up firms." : ""}
          </>
        )}
      </div>
    </section>
  );
}
