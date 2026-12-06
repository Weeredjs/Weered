"use client";

// The office's window (James 2026-12-01: "Backgrounds. I was thinking for now
// glass window that is a representation of the current weather in their
// location"). Behind every page of the office's own host, a window onto the
// sky where the member is (lib/officeWindow.ts): its colour from where the sun
// is, clouds as many as the sky has, rain, drizzle, snow, hail or a mix as hard
// as it is falling and slanted by the wind, fog, lightning in a thunderstorm,
// and the glass itself: a sheen, drops running down it in the rain, frost at
// its edges in the deep cold. The office's panels are frosted glass in front.
//
// Rests in a hidden tab, draws one still frame for anyone who asked for less
// motion, and draws less on a device that asked for light effects. The foyer
// has its own window (app/foyer/OfficeWindow.tsx) and is left to it.

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  WINDOW_EVENT,
  daylight,
  fetchSky,
  readWindow,
  windowPlace,
  type Sky,
} from "@/lib/officeWindow";
import { isProHost } from "@/lib/officeFloors";

type RGB = [number, number, number];
const hex = (h: string): RGB => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];
const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const css = (c: RGB, a = 1) =>
  `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;

/** The sky's top and horizon for a time of day and a weather. */
export function skyColours(light: number, warm: number, cloud: number, fog: number) {
  let top = mix(hex("#050b18"), hex("#3a6fb3"), light);
  let low = mix(hex("#11203a"), hex("#9cc0e3"), light);
  const clear = 1 - cloud * 0.7;
  top = mix(top, hex("#2b3768"), warm * 0.45 * clear);
  low = mix(low, hex("#e08a63"), warm * 0.7 * clear);
  const greyTop = mix(hex("#0b0f17"), hex("#5d6876"), light);
  const greyLow = mix(hex("#1a2029"), hex("#9aa4b0"), light);
  top = mix(top, greyTop, cloud * 0.85);
  low = mix(low, greyLow, cloud * 0.85);
  const veil = mix(hex("#2a313b"), hex("#b9c2cc"), light);
  top = mix(top, veil, fog * 0.55);
  low = mix(low, veil, fog * 0.7);
  return { top, low };
}

type Puff = { x: number; y: number; w: number; v: number; a: number; img: HTMLCanvasElement };
type Drop = { x: number; y: number; v: number; r: number; k: number; ph: number };
type Bead = { x: number; y: number; r: number; v: number };

function puffSprite(w: number, colour: RGB, seed: number) {
  const h = Math.round(w * 0.5);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  const n = 6 + (seed % 4);
  for (let i = 0; i < n; i++) {
    const f = (Math.sin(seed * 9.1 + i * 3.7) + 1) / 2;
    const cx = w * (0.18 + (0.64 * i) / (n - 1));
    const cy = h * (0.55 + 0.18 * Math.sin(seed + i * 1.9));
    const r = h * (0.26 + 0.2 * f) * (1 - Math.abs(i / (n - 1) - 0.5) * 0.7);
    const grad = g.createRadialGradient(cx, cy, 0, cx, cy, r);
    grad.addColorStop(0, css(colour, 0.5));
    grad.addColorStop(0.55, css(colour, 0.28));
    grad.addColorStop(1, css(colour, 0));
    g.fillStyle = grad;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

export default function WeatherWindow() {
  const path = usePathname() || "/";
  const [on, setOn] = useState(false);
  const [sky, setSky] = useState<Sky | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const glass = useRef<HTMLDivElement>(null);
  const foyer = path.startsWith("/foyer");
  // A member's own look (lib/officeLook.ts): the window is its backdrop "sky";
  // clouds hold still or drift; stars at night or not.
  const [look, setLook] = useState({ window: true, still: false, stars: true });
  useEffect(() => {
    const d = document.documentElement;
    const read = () =>
      setLook({
        window: (d.getAttribute("data-office-backdrop") || "sky") === "sky",
        still: d.hasAttribute("data-office-sky-still"),
        stars: d.getAttribute("data-office-stars") !== "off",
      });
    read();
    const obs = new MutationObserver(read);
    obs.observe(d, {
      attributes: true,
      attributeFilter: ["data-office-backdrop", "data-office-sky-still", "data-office-stars"],
    });
    return () => obs.disconnect();
  }, []);

  // Where it looks out, and what the sky is doing there: asked again every 10 minutes.
  useEffect(() => {
    if (!isProHost()) return;
    let live = true;
    let timer = 0;
    const load = async () => {
      const prefs = readWindow();
      setOn(!prefs.off);
      if (prefs.off) return;
      const s = await fetchSky(windowPlace(prefs));
      if (live && s) setSky(s);
    };
    void load();
    timer = window.setInterval(() => void load(), 10 * 60_000);
    const again = () => void load();
    window.addEventListener(WINDOW_EVENT, again);
    return () => {
      live = false;
      window.clearInterval(timer);
      window.removeEventListener(WINDOW_EVENT, again);
    };
  }, []);

  const showing = on && !foyer && !!sky && look.window;
  useEffect(() => {
    const d = document.documentElement;
    if (showing) d.setAttribute("data-office-window", "1");
    else d.removeAttribute("data-office-window");
    return () => d.removeAttribute("data-office-window");
  }, [showing]);

  useEffect(() => {
    if (!showing || !sky) return;
    const cv = canvas.current;
    if (!cv) return;
    const g = cv.getContext("2d");
    if (!g) return;
    const d = document.documentElement;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const lightFx = d.hasAttribute("data-weered-light");
    let w = 0;
    let h = 0;
    let dpr = 1;
    let raf = 0;
    let last = performance.now();
    let t = 0;

    // Wind: where it blows to, across the screen.
    const from = ((sky.windFrom ?? 270) * Math.PI) / 180;
    const east = -Math.sin(from);
    const gust = Math.min(1, sky.windKmh / 50);
    const slant = east * gust * 0.5;

    let puffs: Puff[] = [];
    let drops: Drop[] = [];
    let beads: Bead[] = [];
    let stars: HTMLCanvasElement | null = null;
    let flash = 0;
    let nextFlash = 4 + Math.random() * 10;
    let sun = daylight(sky);
    let tone = skyColours(sun.light, sun.warm, sky.cloud, sky.fog);

    const build = () => {
      dpr = Math.min(1.5, window.devicePixelRatio || 1);
      w = window.innerWidth;
      h = window.innerHeight;
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      cv.style.width = `${w}px`;
      cv.style.height = `${h}px`;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const area = Math.max(0.4, (w * h) / 1_600_000) * (lightFx ? 0.5 : 1);

      sun = daylight(sky);
      tone = skyColours(sun.light, sun.warm, sky.cloud, sky.fog);
      const day = mix(hex("#e9eef5"), hex("#a9b2bf"), sky.cloud * 0.8);
      const night = mix(hex("#3b4659"), hex("#232a36"), sky.cloud);
      const cloudColour = mix(night, day, sun.light);
      const warmEdge = mix(cloudColour, hex("#f0a27e"), sun.warm * 0.5 * (1 - sky.cloud * 0.6));
      const count = Math.round(
        (sky.cloud < 0.05 ? 0 : 2 + sky.cloud * 15) * Math.min(1.6, w / 1500),
      );
      puffs = Array.from({ length: count }, (_, i) => {
        const pw = 240 + ((i * 97) % 380) * (0.7 + sky.cloud * 0.6);
        return {
          x: Math.random() * (w + pw) - pw,
          y: h * (Math.pow(Math.random(), 1.6) * 0.62) - pw * 0.2,
          w: pw,
          v: look.still
            ? 0
            : (5 + sky.windKmh * 0.45) * (0.6 + Math.random() * 0.6) * (east < -0.1 ? -1 : 1),
          a: 0.45 + sky.cloud * 0.5,
          img: puffSprite(Math.round(pw), i % 3 === 0 ? warmEdge : cloudColour, i + 1),
        };
      });

      const n = (k: number) => Math.round(k * sky.amount * area);
      const kinds: Array<[number, number]> = [];
      if (sky.precip === "rain") kinds.push([0, n(460)]);
      if (sky.precip === "drizzle") kinds.push([2, n(380)]);
      if (sky.precip === "snow") kinds.push([1, n(300)]);
      if (sky.precip === "mix") kinds.push([0, n(220)], [1, n(170)]);
      if (sky.precip === "hail") kinds.push([3, n(160)], [0, n(140)]);
      drops = kinds.flatMap(([k, c]) =>
        Array.from({ length: c }, () => ({
          x: Math.random() * w,
          y: Math.random() * h,
          r: k === 1 ? 0.9 + Math.random() * 2.3 : k === 3 ? 1.2 + Math.random() : 1,
          v:
            k === 0
              ? 950 + Math.random() * 450
              : k === 2
                ? 480 + Math.random() * 220
                : k === 3
                  ? 1000 + Math.random() * 300
                  : 40 + Math.random() * 80,
          k,
          ph: Math.random() * Math.PI * 2,
        })),
      );
      const wet = ["rain", "drizzle", "mix"].includes(sky.precip) && !lightFx;
      beads = wet
        ? Array.from({ length: Math.round((30 + 110 * sky.amount) * area) }, () => ({
            x: Math.random() * w,
            y: Math.random() * h,
            r: 1.2 + Math.random() * 3.4,
            v: 0,
          }))
        : [];

      stars = null;
      if (look.stars && sun.light < 0.35 && sky.cloud < 0.55) {
        stars = document.createElement("canvas");
        stars.width = w;
        stars.height = h;
        const s = stars.getContext("2d")!;
        for (let i = 0; i < 160 * Math.min(1.5, w / 1500); i++) {
          s.fillStyle = `rgba(235,240,255,${0.25 + Math.random() * 0.6})`;
          s.beginPath();
          s.arc(
            Math.random() * w,
            Math.pow(Math.random(), 1.4) * h * 0.75,
            Math.random() * 1.1 + 0.2,
            0,
            Math.PI * 2,
          );
          s.fill();
        }
      }
      if (glass.current) {
        glass.current.style.setProperty("--wx-top", css(tone.top));
        glass.current.style.setProperty("--wx-low", css(tone.low));
      }
    };

    const draw = (dt: number) => {
      t += dt;
      g.clearRect(0, 0, w, h);
      // Sun or moon, behind the clouds.
      const open = 1 - sky.cloud;
      if (open > 0.08) {
        const day = sun.light > 0.3;
        const sx = w * 0.8;
        const sy = h * (day ? 0.16 + sun.warm * 0.3 : 0.14);
        const rr = day ? 260 : 120;
        const glow = g.createRadialGradient(sx, sy, 0, sx, sy, rr);
        const c = day ? mix(hex("#fff6e0"), hex("#ffb27a"), sun.warm) : hex("#dfe7f5");
        glow.addColorStop(0, css(c, (day ? 0.55 : 0.35) * open));
        glow.addColorStop(day ? 0.12 : 0.08, css(c, (day ? 0.35 : 0.22) * open));
        glow.addColorStop(1, css(c, 0));
        g.fillStyle = glow;
        g.fillRect(sx - rr, sy - rr, rr * 2, rr * 2);
        if (!day) {
          g.fillStyle = css(hex("#eef2fa"), 0.85 * open);
          g.beginPath();
          g.arc(sx, sy, 13, 0, Math.PI * 2);
          g.fill();
        }
      }
      if (stars) {
        g.globalAlpha = (1 - sun.light * 2.5) * (1 - sky.cloud * 1.6);
        if (g.globalAlpha > 0) g.drawImage(stars, 0, 0, w, h);
        g.globalAlpha = 1;
      }
      for (const p of puffs) {
        p.x += p.v * dt;
        if (p.v > 0 && p.x > w + 20) p.x = -p.w - 20;
        if (p.v < 0 && p.x < -p.w - 20) p.x = w + 20;
        g.globalAlpha = p.a;
        g.drawImage(p.img, p.x, p.y, p.w, p.w * 0.5);
      }
      g.globalAlpha = 1;
      // Fog drifting low.
      if (sky.fog > 0) {
        for (let i = 0; i < 5; i++) {
          const fx = ((t * (8 + i * 3) + i * 400) % (w + 900)) - 450;
          const fy = h * (0.45 + i * 0.11);
          const fr = 420 + i * 60;
          const fg = g.createRadialGradient(fx, fy, 0, fx, fy, fr);
          fg.addColorStop(0, css(tone.low, 0.22 * sky.fog));
          fg.addColorStop(1, css(tone.low, 0));
          g.fillStyle = fg;
          g.fillRect(fx - fr, fy - fr, fr * 2, fr * 2);
        }
      }
      // What is falling.
      const lit = sun.light;
      const rainInk = `rgba(${Math.round(170 + lit * 50)},${Math.round(185 + lit * 45)},${Math.round(205 + lit * 40)},`;
      g.lineCap = "round";
      for (const p of drops) {
        if (p.k === 1) {
          p.y += p.v * dt;
          p.x += (east * gust * 70 + Math.sin(t * 1.3 + p.ph) * 18) * dt * (0.6 + p.r / 3);
        } else {
          p.y += p.v * dt;
          p.x += p.v * slant * dt;
        }
        if (p.y > h + 24) {
          p.y = -24 - Math.random() * 60;
          p.x = Math.random() * (w + 200) - 100 - slant * 200;
        }
        if (p.x > w + 40) p.x -= w + 80;
        if (p.x < -40) p.x += w + 80;
        if (p.k === 1) {
          g.fillStyle = `rgba(250,252,255,${0.55 + p.r * 0.12})`;
          g.beginPath();
          g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          g.fill();
        } else if (p.k === 3) {
          g.fillStyle = "rgba(240,246,255,.85)";
          g.beginPath();
          g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          g.fill();
        } else {
          const len = p.k === 2 ? 0.012 : 0.02;
          g.strokeStyle = `${rainInk}${p.k === 2 ? 0.22 : 0.38})`;
          g.lineWidth = p.k === 2 ? 0.8 : 1.1;
          g.beginPath();
          g.moveTo(p.x, p.y);
          g.lineTo(p.x - p.v * slant * len, p.y - p.v * len);
          g.stroke();
        }
      }
      // Drops on the glass, now and then one running down it.
      if (beads.length) {
        if (Math.random() < dt * 1.6) {
          const b = beads[Math.trunc(Math.random() * beads.length)];
          if (b.r > 2.4 && !b.v) b.v = 40 + Math.random() * 120;
        }
        for (const b of beads) {
          if (b.v) {
            b.y += b.v * dt;
            if (Math.random() < dt * 2) b.v = 0;
            if (b.y > h + 10) {
              b.y = -10;
              b.x = Math.random() * w;
              b.v = 0;
            }
          }
          const bg = g.createRadialGradient(b.x - b.r * 0.3, b.y - b.r * 0.35, 0, b.x, b.y, b.r);
          bg.addColorStop(0, "rgba(255,255,255,.38)");
          bg.addColorStop(0.5, "rgba(255,255,255,.07)");
          bg.addColorStop(1, "rgba(10,20,35,.22)");
          g.fillStyle = bg;
          g.beginPath();
          g.ellipse(b.x, b.y, b.r * 0.85, b.r, 0, 0, Math.PI * 2);
          g.fill();
        }
      }
      // Lightning.
      if (sky.thunder && !still) {
        nextFlash -= dt;
        if (nextFlash <= 0) {
          flash = 1;
          nextFlash = 7 + Math.random() * 16;
          if (Math.random() < 0.5) window.setTimeout(() => (flash = 0.8), 180);
        }
        if (flash > 0) {
          g.fillStyle = `rgba(225,232,255,${flash * 0.45})`;
          g.fillRect(0, 0, w, h);
          flash = Math.max(0, flash - dt * 2.4);
        }
      }
    };

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      draw(dt);
      raf = requestAnimationFrame(loop);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      last = performance.now();
      if (still) draw(0);
      else raf = requestAnimationFrame(loop);
    };
    const onVis = () => (document.hidden ? cancelAnimationFrame(raf) : start());
    let sized = 0;
    const onSize = () => {
      window.clearTimeout(sized);
      sized = window.setTimeout(() => {
        build();
        start();
      }, 150);
    };
    build();
    start();
    // The light changes through the day without a new reading.
    const relight = window.setInterval(() => {
      build();
      if (still) draw(0);
    }, 5 * 60_000);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("resize", onSize);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(relight);
      window.clearTimeout(sized);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("resize", onSize);
    };
  }, [showing, sky, look.still, look.stars]);

  if (!showing || !sky) return null;
  const sun = daylight(sky);
  const tone = skyColours(sun.light, sun.warm, sky.cloud, sky.fog);
  const frost =
    sky.tempC != null && sky.tempC <= -6 ? Math.min(1, (-sky.tempC - 6) / 14 + 0.35) : 0;
  return (
    <div
      ref={glass}
      className="ofc-window"
      data-keep-shape
      aria-hidden
      style={
        {
          "--wx-top": css(tone.top),
          "--wx-low": css(tone.low),
          "--wx-frost": String(frost),
          "--wx-dim": String(0.42 - sun.light * 0.12),
        } as React.CSSProperties
      }
    >
      <div className="ofc-window-sky" data-keep-shape />
      <canvas ref={canvas} className="ofc-window-fx" />
      <div className="ofc-window-glass" data-keep-shape />
    </div>
  );
}
