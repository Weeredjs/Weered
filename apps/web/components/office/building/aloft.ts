// What moves above the harbour: the blimp with the trade's headlines on its
// side, the crane at the open storey, gulls by day and searchlights by night,
// rain and snow when Halifax has them, and the fireworks.

import * as THREE from "three";
import { beam, beamOn, SEA } from "./harbour";
import {
  box,
  drawn,
  ease,
  glow,
  HAZE_GLSL,
  letGo,
  OUT_GLSL,
  rng,
  softLight,
  type Air,
} from "./kit";
import { DEEP, WIDE } from "./tower";

/* ---- the blimp ---- */

const SCREEN_W = 18;
const SCREEN_H = 2.3;

export class Blimp {
  readonly root = new THREE.Group();
  readonly hit: THREE.Mesh;
  private screen: THREE.ShaderMaterial;
  private spans: { from: number; to: number; href: string }[] = [];
  private words = "";
  private red: THREE.Sprite;

  constructor(
    private air: Air,
    private font: string,
  ) {
    const skin = new THREE.MeshStandardMaterial({
      color: "#c9d3e4",
      metalness: 0.35,
      roughness: 0.42,
      emissive: "#1a2a48",
      emissiveIntensity: 0.35,
    });
    const navy = new THREE.MeshStandardMaterial({
      color: "#1c3a68",
      metalness: 0.4,
      roughness: 0.4,
    });
    const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 28), skin);
    hull.scale.set(12.5, 4, 4);
    this.root.add(hull, box(4.4, 1.3, 1.7, navy, 0.6, -5));
    for (const [y, z, turn] of [
      [2.2, 0, 0],
      [-2.2, 0, 0],
      [0, 2.2, Math.PI / 2],
      [0, -2.2, Math.PI / 2],
    ]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.4, 0.2), navy);
      fin.position.set(-10.4, y, z);
      fin.rotation.x = turn;
      this.root.add(fin);
    }
    this.screen = new THREE.ShaderMaterial({
      uniforms: {
        ...this.air,
        uMap: { value: drawn(8, 8, () => {}) },
        uShare: { value: 1 },
        uAt: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vWorld;
        void main(){ vUv = uv; vWorld = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; uniform float uAt, uShare, uLight; varying vec2 vUv; varying vec3 vWorld;
        ${HAZE_GLSL}
        void main(){
          vec2 dots = vec2(210., 27.);
          vec2 cell = (floor(vUv * dots) + .5) / dots;
          vec2 f = fract(vUv * dots) - .5;
          float led = smoothstep(.5, .3, length(f));
          vec4 a = texture2D(uMap, vec2(fract(cell.x * uShare + uAt), cell.y));
          vec4 b = texture2D(uMap, vec2(fract(vUv.x * uShare + uAt), vUv.y));
          vec3 c = mix(a.rgb * led, b.rgb, .62) * mix(1.7, 1.25, uLight) + vec3(.012, .016, .03);
          // Lit letters carry a little further through mist than the hull does.
          gl_FragColor = vec4(mix(hazed(c, vWorld), c, .22), 1.);
          ${OUT_GLSL}
        }`,
    });
    for (const side of [1, -1]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN_W, SCREEN_H), this.screen);
      p.position.z = side * 4.16;
      if (side < 0) p.rotation.y = Math.PI;
      const rim = box(
        SCREEN_W + 0.4,
        SCREEN_H + 0.4,
        0.3,
        navy,
        0,
        -SCREEN_H / 2 - 0.2,
        side * 3.95,
      );
      this.root.add(p, rim);
    }
    this.red = glow("#ff4433", 3, 1);
    this.red.position.set(0, -5.4, 0);
    this.root.add(this.red);
    this.hit = box(25, 9, 9, new THREE.MeshBasicMaterial({ visible: false }), 0, -4.5);
    this.hit.userData.id = "@blimp";
    this.root.add(this.hit);
    this.root.visible = false;
  }

  /** Headlines to carry, one after another; nothing to say, no blimp. */
  say(lines: { text: string; href: string }[]) {
    const words = lines.map((l) => l.text).join("|");
    if (words === this.words) return;
    this.words = words;
    this.root.visible = lines.length > 0;
    if (!lines.length) return;
    const tall = 64;
    const gap = 150;
    const probe = document.createElement("canvas").getContext("2d");
    const font = `700 42px ${this.font}`;
    if (probe) probe.font = font;
    const widths = lines.map((l) => Math.ceil(probe?.measureText(l.text).width || 400) + gap);
    // As wide as the graphics card's smallest promise allows; the last lines wait.
    let total = 0;
    const kept = lines.filter((_, i) => {
      if (total && total + widths[i] > 4096) return false;
      total += widths[i];
      return true;
    });
    total = Math.min(total, 4096);
    let x = 0;
    this.spans = [];
    const map = drawn(total, tall, (g) => {
      g.font = font;
      g.textBaseline = "middle";
      kept.forEach((l, i) => {
        g.fillStyle = "#ffb52e";
        g.beginPath();
        g.arc(x + gap / 2, tall / 2, 9, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#ffe3a6";
        g.fillText(l.text, x + gap - 40, tall / 2 + 3);
        this.spans.push({ from: x / total, to: (x + widths[i]) / total, href: l.href });
        x += widths[i];
      });
    });
    map.wrapS = THREE.RepeatWrapping;
    const u = this.screen.uniforms;
    u.uMap.value.dispose();
    u.uMap.value = map;
    u.uShare.value = Math.min(1, (SCREEN_W / SCREEN_H) * (tall / total));
  }

  /** The story on the screen now, for a press on the blimp. */
  story(): string {
    const u = this.screen.uniforms;
    const mid = (u.uAt.value + u.uShare.value / 2) % 1;
    return this.spans.find((s) => mid >= s.from && mid < s.to)?.href || "";
  }

  tick(t: number, height: number) {
    const a = t * 0.034 + 0.35;
    this.root.position.set(
      Math.cos(a) * 58,
      height * 0.86 + 3 + Math.sin(t * 0.32) * 0.9,
      -34 - Math.sin(a) * 20,
    );
    const dx = -Math.sin(a) * 58;
    const dz = -Math.cos(a) * 20;
    this.root.rotation.y = Math.atan2(-dz, dx);
    this.root.rotation.z = Math.sin(t * 0.41) * 0.02;
    const u = this.screen.uniforms;
    u.uAt.value = (t * 0.052 * u.uShare.value * 2.2) % 1;
    this.red.material.opacity = Math.sin(t * 3.4) > 0.8 ? 1 : 0.08;
  }
}

/* ---- the crane ---- */

export class Crane {
  readonly root = new THREE.Group();
  private jib = new THREE.Group();
  private line: THREE.Mesh;
  private load = new THREE.Group();
  private red: THREE.Sprite;
  private tall = 0;
  private storey = 0;

  constructor() {
    this.line = box(0.07, 1, 0.07, new THREE.MeshBasicMaterial({ color: "#aab6c8" }));
    const steel = new THREE.MeshStandardMaterial({
      color: "#b9622f",
      metalness: 0.5,
      roughness: 0.5,
    });
    this.load.add(
      box(7, 0.14, 0.7, steel, 0, 0),
      box(7, 0.6, 0.14, steel, 0, 0.1),
      box(7, 0.14, 0.7, steel, 0, 0.66),
    );
    this.red = glow("#ff4a35", 3.2, 1);
  }

  /** As tall as the job needs. */
  stand(height: number, storey: number) {
    if (height === this.tall) return;
    this.tall = height;
    this.storey = storey;
    letGo(this.root);
    this.root.clear();
    this.jib.clear();
    const paint = new THREE.MeshStandardMaterial({
      color: "#f0b021",
      metalness: 0.35,
      roughness: 0.5,
      emissive: "#5a3a00",
      emissiveIntensity: 0.35,
    });
    const top = height + 10;
    const lattice = (
      parent: THREE.Object3D,
      long: number,
      wide: number,
      across: boolean,
      from = 0,
    ) => {
      const n = Math.max(2, Math.round(long / (wide * 1.35)));
      const step = long / n;
      const bars = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), paint, n * 8 + 4);
      const o = new THREE.Object3D();
      let k = 0;
      const put = (a: THREE.Vector3, b: THREE.Vector3, thick: number) => {
        o.position.copy(a).add(b).multiplyScalar(0.5);
        o.lookAt(b);
        o.scale.set(thick, thick, a.distanceTo(b));
        o.updateMatrix();
        bars.setMatrixAt(k++, o.matrix);
      };
      const at = (l: number, x: number, z: number) =>
        across ? new THREE.Vector3(from + l, x, z) : new THREE.Vector3(x, from + l, z);
      const r = wide / 2;
      const corners = [
        [-r, -r],
        [r, -r],
        [r, r],
        [-r, r],
      ];
      for (const [x, z] of corners) put(at(0, x, z), at(long, x, z), 0.16);
      for (let i = 0; i < n; i++)
        corners.forEach(([x, z], c) => {
          const [x2, z2] = corners[(c + 1) % 4];
          put(at(i * step, x, z), at((i + 1) * step, x2, z2), 0.09);
          put(at(i * step, x, z), at(i * step, x2, z2), 0.09);
        });
      parent.add(bars);
    };
    lattice(this.root, top, 1.7, false);
    this.jib.position.y = top;
    lattice(this.jib, 34, 1.3, true);
    lattice(this.jib, 9, 1.3, true, -9);
    const weight = new THREE.MeshStandardMaterial({ color: "#59657a", roughness: 0.8 });
    const cab = new THREE.MeshBasicMaterial({
      color: new THREE.Color("#ffe2a4").multiplyScalar(1.1),
    });
    this.jib.add(
      box(2.6, 2.6, 1.8, weight, -8, -2.8),
      box(1.7, 1.8, 1.5, cab, 1.7, -2.4),
      box(0.3, 5, 0.3, paint, 0, 0),
    );
    for (const x of [30, -8.5]) {
      const from = new THREE.Vector3(0, 5, 0);
      const to = new THREE.Vector3(x, 0.6, 0);
      const stay = box(0.08, 1, 0.08, paint);
      stay.position.copy(from).add(to).multiplyScalar(0.5);
      stay.scale.y = from.distanceTo(to);
      stay.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        to.clone().sub(from).normalize(),
      );
      this.jib.add(stay);
    }
    this.red.position.set(0, 5.4, 0);
    const tip = glow("#ff4a35", 2.4, 0.9);
    tip.position.set(34, 0.6, 0);
    this.jib.add(this.red, tip, this.line, this.load);
    this.root.add(this.jib);
    this.root.position.set(-WIDE / 2 - 8.5, 0, -DEEP / 2 - 2);
  }

  /** Swings out over the quay, picks up a beam, sets it on the open storey. */
  tick(t: number) {
    const lap = 30;
    const p = (t % lap) / lap;
    // where it is in the round: 0 fetch, 1 lift, 2 swing, 3 set down, 4 swing back
    const seg = (a: number, b: number) => ease((p - a) / (b - a));
    const over = seg(0.3, 0.52) - seg(0.72, 0.94);
    this.jib.rotation.y = 0.35 + (1 - over) * 0.95 - 0.78 * over * 0.55;
    const reach = 15 + over * 7;
    const deep = this.tall + 11 - this.storey - 4.6;
    const low = this.tall + 7;
    const drop =
      p < 0.1
        ? low
        : low -
          (low - 7) * seg(0.1, 0.3) +
          (deep - 7) * (seg(0.52, 0.66) - seg(0.68, 0.74)) +
          (low - 7) * seg(0.92, 1);
    this.line.position.set(reach, -drop / 2, 0);
    this.line.scale.y = drop;
    this.load.position.set(reach, -drop - 0.8, 0);
    this.load.rotation.y = Math.sin(t * 0.6) * 0.25 - this.jib.rotation.y;
    this.load.visible = p < 0.67;
    this.red.material.opacity = Math.sin(t * 2.9 + 1) > 0.3 ? 1 : 0.1;
  }
}

/* ---- gulls ---- */

export class Gulls {
  readonly mesh: THREE.InstancedMesh;
  constructor(private air: Air) {
    const geo = new THREE.BufferGeometry();
    // two wings, hinged at the body
    geo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(
        [0, 0, 0.42, 0, 0, -0.42, 1.7, 0, -0.1, 0, 0, -0.42, 0, 0, 0.42, -1.7, 0, -0.1],
        3,
      ),
    );
    this.mesh = new THREE.InstancedMesh(
      geo,
      new THREE.ShaderMaterial({
        uniforms: { ...air },
        side: THREE.DoubleSide,
        vertexShader: /* glsl */ `
          uniform float uTime; varying vec3 vWorld;
          void main(){
            float k = float(gl_InstanceID);
            float a = uTime * (.16 + mod(k, 5.) * .022) * (mod(k, 2.) < 1. ? 1. : -1.) + k * 1.9;
            float r = 17. + mod(k * 7.3, 24.);
            vec3 c = vec3(cos(a) * r, 15. + mod(k * 5.7, 26.) + sin(uTime * .5 + k) * 1.6, sin(a) * r * .7 + 14.);
            float flap = sin(uTime * (6. + mod(k, 3.)) + k * 2.) * smoothstep(-.3, .6, sin(uTime * .6 + k * 3.));
            vec3 p = position; p.y += abs(p.x) * flap * .55; p.y -= p.x * .25;
            float h = -a + (mod(k, 2.) < 1. ? 0. : 3.14159);
            p = vec3(p.x * cos(h) - p.z * sin(h), p.y, p.x * sin(h) + p.z * cos(h)) * .8;
            vWorld = c + p;
            gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
          }`,
        fragmentShader: /* glsl */ `
          uniform float uLight; varying vec3 vWorld; ${HAZE_GLSL}
          void main(){ gl_FragColor = vec4(hazed(vec3(.86, .89, .94) * uLight, vWorld), 1.); ${OUT_GLSL} }`,
      }),
      14,
    );
    this.mesh.frustumCulled = false;
  }
  tick() {
    this.mesh.visible = this.air.uLight.value > 0.25 && this.air.uCloud.value < 0.97;
  }
}

/* ---- searchlights ---- */

export class Searchlights {
  readonly root = new THREE.Group();
  private arms: THREE.Mesh[] = [];
  constructor(private air: Air) {
    for (const color of ["#bcd6ff", "#ffe2ae"]) {
      const b = beam(150, 7, color);
      b.rotation.z = Math.PI;
      const arm = new THREE.Group();
      arm.add(b);
      this.arms.push(b);
      this.root.add(arm);
    }
  }
  tick(t: number, height: number) {
    const night = 1 - Math.min(1, this.air.uLight.value * 2.4);
    this.root.visible = night > 0.02;
    this.root.children.forEach((arm, i) => {
      const way = i ? -1 : 1;
      arm.position.set(way * -9, height - 4, -5);
      arm.rotation.z = way * (0.36 + Math.sin(t * 0.23 + i * 2) * 0.3);
      arm.rotation.x = -0.25 + Math.sin(t * 0.17 + i) * 0.22;
      beamOn(this.arms[i], night * (0.2 + Math.min(0.35, this.air.uHaze.value * 50)));
    });
  }
}

/* ---- rain and snow ---- */

const FALL = 9000;

export class Weather {
  readonly root = new THREE.Group();
  private rain: THREE.LineSegments;
  private snow: THREE.Points;
  private slant = { value: 0 };
  private flash = 0;
  private next = 6;
  readonly bolt = new THREE.DirectionalLight("#cfe0ff", 0);
  thunder = false;
  private fork = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color("#cfe0ff").multiplyScalar(5),
      side: THREE.DoubleSide,
      fog: false,
    }),
  );
  private roll = rng(41);

  constructor(private air: Air) {
    const next = rng(3);
    const seeds = new Float32Array(FALL * 2 * 4);
    const drops = new Float32Array(FALL * 2 * 3);
    for (let i = 0; i < FALL; i++) {
      const s = [next(), next(), next()];
      for (let e = 0; e < 2; e++) {
        seeds.set([...s, e], (i * 2 + e) * 4);
      }
    }
    const lines = new THREE.BufferGeometry();
    lines.setAttribute("position", new THREE.BufferAttribute(drops, 3));
    lines.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
    this.rain = new THREE.LineSegments(
      lines,
      new THREE.ShaderMaterial({
        uniforms: { ...air, uSlant: this.slant },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          uniform float uTime, uSlant; attribute vec4 aSeed; varying float vA;
          void main(){
            float y = 80. - mod(aSeed.y * 86. + uTime * (58. + aSeed.x * 22.), 86.);
            vec3 p = vec3((aSeed.x - .5) * 170., y, (aSeed.z - .5) * 120. + 30.);
            p.y += aSeed.w * 1.7; p.x -= (p.y - 40.) * uSlant;
            vA = aSeed.w;
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
          }`,
        fragmentShader: /* glsl */ `
          uniform float uLight; varying float vA;
          void main(){ gl_FragColor = vec4(mix(vec3(.4, .52, .75), vec3(.8, .86, .95), uLight) * vA * .34, 1.); ${OUT_GLSL} }`,
      }),
    );
    const flakes = new THREE.BufferGeometry();
    const one = new Float32Array(FALL * 4);
    for (let i = 0; i < FALL * 4; i++) one[i] = next();
    flakes.setAttribute("position", new THREE.BufferAttribute(new Float32Array(FALL * 3), 3));
    flakes.setAttribute("aSeed", new THREE.BufferAttribute(one, 4));
    this.snow = new THREE.Points(
      flakes,
      new THREE.ShaderMaterial({
        uniforms: { ...air, uSlant: this.slant, uMap: { value: softLight() } },
        transparent: true,
        depthWrite: false,
        vertexShader: /* glsl */ `
          uniform float uTime, uSlant, uPx; attribute vec4 aSeed; varying float vA;
          void main(){
            float y = 80. - mod(aSeed.y * 86. + uTime * (3.4 + aSeed.w * 3.4), 86.);
            vec3 p = vec3((aSeed.x - .5) * 170., y, (aSeed.z - .5) * 120. + 30.);
            p.x += sin(uTime * (.5 + aSeed.w) + aSeed.x * 60.) * 1.6 - (y - 40.) * uSlant * 1.6;
            p.x = mod(p.x + 85., 170.) - 85.;
            p.z += cos(uTime * .6 + aSeed.z * 50.) * 1.2;
            vec4 mv = viewMatrix * vec4(p, 1.);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = clamp((380. + aSeed.w * 620.) / -mv.z, 2.4, 26.) * uPx;
            vA = .6 + aSeed.w * .4;
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D uMap; uniform float uLight; varying float vA;
          void main(){
            float a = texture2D(uMap, gl_PointCoord).a;
            gl_FragColor = vec4(mix(vec3(.62, .72, .9), vec3(1.25), uLight), min(1., a * 1.8) * vA); ${OUT_GLSL}
          }`,
      }),
    );
    this.rain.frustumCulled = this.snow.frustumCulled = false;
    this.bolt.position.set(-40, 90, 20);
    this.fork.visible = this.fork.frustumCulled = false;
    this.root.add(this.rain, this.snow, this.bolt, this.fork);
    this.set("none", 0, 0);
  }

  /** A new bolt somewhere behind the city, with a branch or two. */
  private strike() {
    const r = this.roll;
    const at: number[] = [];
    const run = (x: number, y: number, thick: number, low: number, lean: number) => {
      while (y > low && thick > 0.05) {
        const nx = x + (r() - 0.5) * 9 + lean;
        const ny = y - 4 - r() * 5;
        at.push(
          x - thick,
          y,
          0,
          x + thick,
          y,
          0,
          nx + thick,
          ny,
          0,
          x - thick,
          y,
          0,
          nx + thick,
          ny,
          0,
          nx - thick,
          ny,
          0,
        );
        if (thick > 0.3 && r() > 0.72)
          run(nx, ny, thick * 0.45, ny - 14 - r() * 18, r() > 0.5 ? 4 : -4);
        x = nx;
        y = ny;
      }
    };
    run(0, 118, 0.42, 4, (r() - 0.5) * 2);
    this.fork.geometry.dispose();
    this.fork.geometry = new THREE.BufferGeometry().setAttribute(
      "position",
      new THREE.Float32BufferAttribute(at, 3),
    );
    this.fork.position.set((r() > 0.5 ? 1 : -1) * (26 + r() * 62), 0, -130);
  }

  set(kind: string, amount: number, wind: number) {
    const wet = kind === "rain" || kind === "drizzle" || kind === "mix" || kind === "hail";
    const white = kind === "snow" || kind === "mix";
    const part = Math.max(0.12, Math.min(1, amount));
    this.rain.visible = wet;
    this.snow.visible = white;
    this.rain.geometry.setDrawRange(
      0,
      Math.floor(FALL * part * (kind === "drizzle" ? 0.5 : 1)) * 2,
    );
    this.snow.geometry.setDrawRange(0, Math.floor(FALL * part));
    this.slant.value = Math.max(-0.5, Math.min(0.5, wind));
  }

  tick(t: number, dt: number) {
    this.flash = Math.max(0, this.flash - dt * 3.2);
    if (this.thunder && t > this.next) {
      this.next = t + 5 + ((t * 7.7) % 9);
      this.flash = 1;
      this.strike();
    }
    // One flash that dies away, never a flicker.
    this.bolt.intensity = this.flash * 5;
    this.air.uFlash.value = this.flash ** 2;
    this.fork.visible = this.flash > 0.45;
  }
}

/* ---- fireworks ---- */

const SPARKS = 460;
/** Each spark and the few it leaves behind it. */
const TRAIL = 5;
const FUSE = 1.15;
const HUES = ["#ffcf6b", "#ff5d73", "#6fc3ff", "#8dffb0", "#d79bff", "#ffffff", "#ff9a4d"];

type Shell = {
  points: THREE.Points;
  mat: THREE.ShaderMaterial;
  born: number;
  at: THREE.Vector3;
  hue: THREE.Color;
};

export class Fireworks {
  readonly root = new THREE.Group();
  readonly flash = new THREE.PointLight("#ffffff", 0, 170, 1.2);
  private shells: Shell[] = [];
  private until = -1;
  private next = 0;
  private roll = rng(99);
  private turn = 0;
  private lastFlash = -9;

  constructor(air: Air) {
    const make = (kind: number) => {
      const next = rng(kind * 13 + 1);
      const way = new Float32Array(SPARKS * TRAIL * 4);
      const lag = new Float32Array(SPARKS * TRAIL);
      for (let i = 0; i < SPARKS; i++) {
        const u = next() * 2 - 1;
        const a = next() * Math.PI * 2;
        const r = Math.sqrt(1 - u * u);
        let v = [r * Math.cos(a), u, r * Math.sin(a)];
        let k = 0.82 + next() * 0.25;
        if (kind === 1) v = [Math.cos(a), next() * 0.12 - 0.06, Math.sin(a)];
        if (kind === 1 && i % 3 === 0) k *= 0.45;
        if (kind === 2) k = 0.35 + next() * 0.65;
        const own = next();
        for (let e = 0; e < TRAIL; e++) {
          way.set([v[0] * k, v[1] * k, v[2] * k, own], (i * TRAIL + e) * 4);
          lag[i * TRAIL + e] = e;
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute(
        "position",
        new THREE.BufferAttribute(new Float32Array(SPARKS * TRAIL * 3), 3),
      );
      g.setAttribute("aWay", new THREE.BufferAttribute(way, 4));
      g.setAttribute("aLag", new THREE.BufferAttribute(lag, 1));
      return g;
    };
    const kinds = [make(0), make(1), make(2)];
    for (let i = 0; i < 12; i++) {
      const hue = new THREE.Color("#fff");
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uPx: air.uPx,
          uAge: { value: -1 },
          uHue: { value: hue },
          uTip: { value: new THREE.Color("#fff") },
          uFrom: { value: new THREE.Vector3() },
          uTo: { value: new THREE.Vector3() },
          uWide: { value: 16 },
          uDroop: { value: i % 3 === 2 ? 2.1 : 1 },
          uMap: { value: softLight() },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          uniform float uAge, uWide, uDroop, uPx; uniform vec3 uFrom, uTo; attribute vec4 aWay; attribute float aLag; varying float vA; varying float vK;
          void main(){
            vec3 p; float size;
            if (uAge < 0.) {
              // still climbing: a short tail of sparks behind the shell
              float k = clamp(1. + uAge / ${FUSE.toFixed(2)} - aWay.w * .16, 0., 1.);
              p = mix(uFrom, uTo, 1. - pow(1. - k, 2.)); p.x += sin(aWay.w * 90.) * .16;
              vA = (1. - aWay.w) * step(aWay.w, .5) * .3; size = 190.;
            } else {
              float age = max(0., uAge - aLag * .05 * (1. + uAge * .5));
              p = uTo + aWay.xyz * uWide * (1. - exp(-age * 2.6));
              p.y -= age * age * 1.9 * uDroop;
              float life = 1.7 + aWay.w * .9 * uDroop;
              vA = pow(clamp(1. - uAge / life, 0., 1.), 1.3) * (uAge > .9 ? .55 + .45 * sin(uAge * 46. + aWay.w * 80.) : 1.) * (1. - aLag * .19);
              size = mix(500., 300., clamp(uAge * 1.4, 0., 1.)) * (1. - aLag * .13);
            }
            vK = aWay.w;
            vec4 mv = viewMatrix * vec4(p, 1.);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = clamp(size / -mv.z * 2.4, 3., 30.) * uPx;
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D uMap; uniform vec3 uHue, uTip; varying float vA, vK;
          void main(){ gl_FragColor = vec4(mix(uHue, uTip, step(.72, vK)) * texture2D(uMap, gl_PointCoord).a * vA * 4.6, 1.); ${OUT_GLSL} }`,
      });
      const points = new THREE.Points(kinds[i % 3], mat);
      points.frustumCulled = false;
      points.visible = false;
      this.shells.push({ points, mat, born: -99, at: new THREE.Vector3(), hue });
      this.root.add(points);
    }
    this.root.add(this.flash);
  }

  /** A show from now, for so many seconds. */
  start(t: number, seconds: number) {
    this.until = Math.max(this.until, t + seconds);
    this.next = Math.min(this.next, t) || t;
  }
  get on(): boolean {
    return this.next < this.until;
  }

  tick(t: number, dt: number, height: number) {
    if (t < this.until && t >= this.next) {
      const finale = this.until - t < 3.5;
      const s = this.shells[this.turn++ % this.shells.length];
      const r = this.roll;
      s.born = t + FUSE;
      s.at.set((r() - 0.5) * 100, height * (0.72 + r() * 0.42) + 4, -26 - r() * 26);
      s.hue.set(HUES[Math.floor(r() * HUES.length)]);
      s.mat.uniforms.uTip.value.set(HUES[Math.floor(r() * HUES.length)]);
      s.mat.uniforms.uTo.value.copy(s.at);
      s.mat.uniforms.uFrom.value.set(s.at.x * 0.7, SEA, s.at.z);
      s.mat.uniforms.uWide.value = 13 + r() * 12;
      this.next = t + (finale ? 0.13 : 0.32 + r() * 0.5);
    }
    this.flash.intensity = Math.max(0, this.flash.intensity - dt * this.flash.intensity * 4.5);
    for (const s of this.shells) {
      const age = t - s.born;
      const u = s.mat.uniforms.uAge;
      // The light on the tower comes at most twice a second, however busy the sky.
      if (u.value < 0 && age >= 0 && age < 0.5 && t - this.lastFlash > 0.5) {
        this.lastFlash = t;
        this.flash.color.copy(s.hue);
        this.flash.position.copy(s.at).setZ(18);
        this.flash.intensity = 800;
      }
      u.value = age;
      s.points.visible = age > -FUSE && age < 4.2;
    }
  }
}
