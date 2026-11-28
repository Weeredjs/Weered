"use client";

// The builder's world: the lobby's colours as moving light, a scrolling grid
// floor, stars. Shared by the builder (LobbyBuilder) and Create (app/lobby/
// create), so making a lobby and building it happen in the same place
// (James 2026-11-28: "One builder"). Colours come from --wb-a, --wb-b and
// --wb-base on the element that holds it.
import React from "react";

/** The art behind everything: the preset's own, then light that moves. */
export function Backdrop({ art }: { art?: string }) {
  return (
    <div
      aria-hidden
      style={{ position: "absolute", inset: 0, zIndex: 0, pointerEvents: "none", overflow: "clip" }}
    >
      {art && <div style={{ position: "absolute", inset: 0, background: art, opacity: 0.55 }} />}
      <div className="wb-aurora wb-aurora-1" />
      <div className="wb-aurora wb-aurora-2" />
      <div className="wb-aurora wb-aurora-3" />
      <div className="wb-floor" />
      <div className="wb-sweep" />
      <div className="wb-stars" />
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: "radial-gradient(ellipse at center, transparent 50%, rgba(0,0,0,.45) 100%)",
        }}
      />
    </div>
  );
}

export const BUILDER_CSS = `
html[data-weered-building], html[data-weered-building] body { overflow: hidden !important; }
@keyframes wbEnter { from { opacity: 0; transform: scale(1.03); filter: blur(6px) } to { opacity: 1; transform: none; filter: none } }
@keyframes wbPop { from { opacity: 0; transform: translateY(10px) scale(.96) } to { opacity: 1; transform: none } }
@keyframes wbDrift1 { 0%,100% { transform: translate(-10%, -8%) scale(1) } 50% { transform: translate(12%, 6%) scale(1.25) } }
@keyframes wbDrift2 { 0%,100% { transform: translate(8%, 10%) scale(1.1) } 50% { transform: translate(-14%, -4%) scale(.9) } }
@keyframes wbDrift3 { 0%,100% { transform: translate(0, 0) rotate(0deg) } 50% { transform: translate(-6%, 8%) rotate(25deg) } }
@keyframes wbFloor { from { background-position: 0 0, 0 0 } to { background-position: 0 64px, 0 0 } }
@keyframes wbTwinkle { 0%,100% { opacity: .35 } 50% { opacity: .9 } }
@keyframes wbSpin { to { transform: rotate(360deg) } }
@keyframes wbFlash { 0% { opacity: .0 } 12% { opacity: .55 } 100% { opacity: 0 } }
.wb-aurora { position: absolute; width: 70vmax; height: 70vmax; border-radius: 50%; filter: blur(70px); opacity: .7; mix-blend-mode: screen; }
.wb-aurora-1 { left: -15vmax; top: -25vmax; background: radial-gradient(circle, var(--wb-a) 0%, transparent 65%); animation: wbDrift1 22s ease-in-out infinite; }
.wb-aurora-2 { right: -20vmax; bottom: -30vmax; background: radial-gradient(circle, var(--wb-b) 0%, transparent 65%); animation: wbDrift2 28s ease-in-out infinite; }
.wb-aurora-3 { left: 30vw; top: 20vh; width: 45vmax; height: 45vmax; background: conic-gradient(from 0deg, var(--wb-a), var(--wb-b), transparent, var(--wb-a)); opacity: .3; animation: wbDrift3 34s ease-in-out infinite; }
.wb-sweep { position: absolute; inset: -20%; background: linear-gradient(115deg, transparent 42%, color-mix(in srgb, var(--wb-a) 22%, transparent) 50%, transparent 58%); animation: wbSweep 9s ease-in-out infinite; mix-blend-mode: screen; }
@keyframes wbSweep { 0% { transform: translateX(-40%) } 60%,100% { transform: translateX(40%) } }
.wb-floor { position: absolute; left: -50%; right: -50%; bottom: -10%; height: 55%; transform: perspective(420px) rotateX(62deg); transform-origin: 50% 100%;
  background-image: linear-gradient(color-mix(in srgb, var(--wb-a) 45%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in srgb, var(--wb-b) 35%, transparent) 1px, transparent 1px);
  background-size: 100% 64px, 64px 100%; opacity: .55; animation: wbFloor 3.2s linear infinite;
  mask-image: linear-gradient(transparent, #000 70%); -webkit-mask-image: linear-gradient(transparent, #000 70%); }
.wb-stars { position: absolute; inset: 0; background-image:
  radial-gradient(1.5px 1.5px at 12% 18%, #fff, transparent), radial-gradient(1px 1px at 72% 12%, #fff, transparent),
  radial-gradient(1.5px 1.5px at 38% 64%, #fff, transparent), radial-gradient(1px 1px at 88% 48%, #fff, transparent),
  radial-gradient(1px 1px at 22% 82%, #fff, transparent), radial-gradient(1.5px 1.5px at 58% 34%, #fff, transparent),
  radial-gradient(1px 1px at 8% 52%, #fff, transparent), radial-gradient(1px 1px at 94% 86%, #fff, transparent);
  animation: wbTwinkle 5s ease-in-out infinite; }
.wb-mark { display: inline-block; color: var(--wb-a); font-size: 17px; animation: wbSpin 8s linear infinite; text-shadow: 0 0 12px var(--wb-a); }
.wb-pod { transition: transform .15s, background .2s, box-shadow .2s; }
.wb-pod:hover { transform: translateY(-3px) scale(1.04); }
.wb-block:hover { box-shadow: 0 0 0 1px var(--wb-a), 0 0 34px color-mix(in srgb, var(--wb-a) 35%, transparent) !important; }
.wb-block:focus-visible { outline: 2px solid var(--wb-a); outline-offset: 3px; }
.wb-canvas.is-dragging .wb-block:not(:hover) { filter: saturate(.85); }
.wb-publish { transition: transform .15s, box-shadow .2s; }
.wb-publish:hover { transform: translateY(-1px) scale(1.03); }
.wb-flash { position: absolute; inset: 0; z-index: 50; pointer-events: none; background: radial-gradient(circle at 50% 60%, var(--wb-a), transparent 60%); animation: wbFlash 1.1s ease-out both; }
.wb-stage::-webkit-scrollbar { width: 10px } .wb-stage::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--wb-a) 40%, transparent); border-radius: 10px }
@media (prefers-reduced-motion: reduce) {
  .wb-aurora, .wb-floor, .wb-stars, .wb-mark, .wb-sweep { animation: none !important; }
}
@media (max-width: 700px) {
  .wb-pod { min-width: 58px !important; }
}
`;
