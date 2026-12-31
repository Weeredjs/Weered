// What the pieces of the building's scene share: the air they stand in (time,
// light, haze), colours, a steady source of chance, and lettering.

import * as THREE from "three";

/** The same few numbers in every shader: change one here and all follow. */
export type Air = {
  uTime: { value: number };
  uLight: { value: number };
  uWarm: { value: number };
  uCloud: { value: number };
  uHaze: { value: number };
  uTop: { value: THREE.Color };
  uLow: { value: THREE.Color };
  uHazeCol: { value: THREE.Color };
  uSun: { value: THREE.Vector3 };
  uMoon: { value: THREE.Vector3 };
  uWind: { value: THREE.Vector2 };
  /** Snow lying, 0 to 1. */
  uSnow: { value: number };
  /** Lightning, now. */
  uFlash: { value: number };
  /** Drawn pixels for each of a picture 800 tall: a spark's size follows it. */
  uPx: { value: number };
};

export const makeAir = (): Air => ({
  uTime: { value: 0 },
  uLight: { value: 0 },
  uWarm: { value: 0 },
  uCloud: { value: 0.3 },
  uHaze: { value: 0.0012 },
  uTop: { value: new THREE.Color("#050b18") },
  uLow: { value: new THREE.Color("#11203a") },
  uHazeCol: { value: new THREE.Color("#11203a") },
  uSun: { value: new THREE.Vector3(0, -1, 0) },
  uMoon: { value: new THREE.Vector3(0, 1, 0) },
  uWind: { value: new THREE.Vector2(0.006, 0.002) },
  uSnow: { value: 0 },
  uFlash: { value: 0 },
  uPx: { value: 1 },
});

/** Declares what `hazed` needs, and `hazed` itself. */
export const HAZE_GLSL = /* glsl */ `
uniform float uHaze; uniform vec3 uHazeCol;
vec3 hazed(vec3 c, vec3 at){
  float d = distance(at, cameraPosition);
  return mix(uHazeCol, c, exp(-uHaze * uHaze * d * d));
}
`;
/** Last lines of every shader: the screen's own colours, when drawn straight to it. */
export const OUT_GLSL = /* glsl */ `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;
export const NOISE_GLSL = /* glsl */ `
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p){
  float a = .5, s = 0.;
  for (int i = 0; i < 5; i++){ s += a * noise(p); p = p * 2.03 + 17.; a *= .5; }
  return s;
}
`;

/** Chance that comes out the same each time, so the city never changes. */
export function rng(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A firm's colour as a light: as it is, but never too dark or grey to glow. */
export function glowOf(hex: string | null | undefined): THREE.Color {
  const c = new THREE.Color("#d9b878");
  if (/^#[0-9a-f]{6}$/i.test(hex || "")) c.set(hex as string);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  return c.setHSL(hsl.h, Math.max(0.55, hsl.s), Math.min(0.68, Math.max(0.5, hsl.l)));
}

export const damp = (from: number, to: number, speed: number, dt: number): number =>
  to + (from - to) * Math.exp(-speed * dt);
export const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
export const ease = (x: number): number => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

/** A picture drawn once on a canvas, as a texture. */
export function drawn(
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const g = cv.getContext("2d");
  if (g) draw(g, w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** A soft round light: lamps, sparks, headlights. */
let softTex: THREE.CanvasTexture | null = null;
export function softLight(): THREE.CanvasTexture {
  if (softTex) return softTex;
  softTex = drawn(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    // It thins out all the way: a straight fade shows its edge as a ball.
    for (let i = 0; i <= 16; i++)
      r.addColorStop(i / 16, `rgba(255,255,255,${(1 - i / 16) ** 3.4})`);
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  });
  return softTex;
}

export const glowMat = (color: THREE.ColorRepresentation, size: number, opacity = 1) =>
  new THREE.SpriteMaterial({
    map: softLight(),
    color,
    opacity,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
    // A light shines through mist; it doesn't turn the colour of it.
    fog: false,
    userData: { size },
  });

export function glow(color: THREE.ColorRepresentation, size: number, opacity = 1): THREE.Sprite {
  const s = new THREE.Sprite(glowMat(color, size, opacity));
  s.scale.setScalar(size);
  return s;
}

/** A box with its bottom at y. */
export function box(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y + h / 2, z);
  return m;
}

/** Give back everything a piece of the scene holds on the graphics card. */
export function letGo(root: THREE.Object3D): void {
  root.traverse((o: any) => {
    o.geometry?.dispose?.();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m) continue;
      if (m.map && m.map !== softTex) m.map.dispose?.();
      for (const u of Object.values(m.uniforms || {}) as any[])
        if (u?.value?.isTexture) u.value.dispose();
      m.dispose?.();
    }
  });
}
