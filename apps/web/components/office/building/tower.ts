// The tower: the Commons at street level, a storey for each suite above it, an
// open storey waiting for the next firm, and the founder's office on top. It is
// built from the directory's own floors, so it is as tall as Reply All is.

import * as THREE from "three";
import { box, damp, drawn, glow, glowOf, letGo, softLight, type Air } from "./kit";
import { makeGlass, makeStrip, PANES, type Glass } from "./rooms";

export const WIDE = 22;
export const DEEP = 15;
const SUITE_H = 4;
const COMMONS_H = 6;
const VACANT_H = 4.2;
const TOP_H = 4.4;
const BAND = 1.55;

export type TowerFloor = {
  id: string;
  name: string;
  accent: string | null;
  logo: string;
  commons: boolean;
  demo: boolean;
  /** The floor's hall, then its rooms: who is in each now. */
  rooms: number[];
  here: number;
  current: boolean;
};
export type TowerWords = {
  /** Upright on the corner; none where the building isn't Reply All's. */
  sign: string;
  topName: string;
  topLine: string;
};
export const VACANT = "@vacant";
export const TOP = "@top";

type Storey = {
  id: string;
  group: THREE.Group;
  y: number;
  h: number;
  glass: Glass[];
  strip: THREE.ShaderMaterial | null;
  sign: THREE.Mesh | null;
  words: string;
  lit: number[];
  out: number;
  drop: number;
};

/** A name that fits its sign. */
function fitted(g: CanvasRenderingContext2D, text: string, room: number): string {
  if (g.measureText(text).width <= room) return text;
  let s = text;
  while (s.length > 2 && g.measureText(`${s}…`).width > room) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

export class Tower {
  readonly root = new THREE.Group();
  readonly hits: THREE.Mesh[] = [];
  height = 40;
  private storeys = new Map<string, Storey>();
  private shape = "";
  private wave = { value: -20 };
  private lift = new THREE.Group();
  private liftY = 2;
  private liftTo = "";
  private anchor: THREE.Group | null = null;
  private beacon: THREE.Sprite | null = null;
  private letters: THREE.ShaderMaterial | null = null;
  private sparks: THREE.Sprite[] = [];
  private logos = new Map<string, HTMLImageElement>();
  private here = "";
  private built = 0;
  hover = "";
  /** Lit from the moment you go in. */
  entering = "";

  private readonly dark = new THREE.MeshStandardMaterial({
    color: "#16243c",
    metalness: 0.65,
    roughness: 0.42,
  });
  private readonly trim = new THREE.MeshStandardMaterial({
    color: "#2a3d5e",
    metalness: 0.8,
    roughness: 0.32,
  });
  private readonly gold = new THREE.MeshStandardMaterial({
    color: "#e0b25c",
    metalness: 1,
    roughness: 0.24,
    emissive: "#7a4c10",
    emissiveIntensity: 0.55,
  });
  private readonly unseen = new THREE.MeshBasicMaterial({ visible: false });

  constructor(
    private air: Air,
    private font: string,
    private words: TowerWords,
  ) {}

  /** Storeys fall into place, lowest first, from this moment (seconds). */
  raise(now: number) {
    this.built = now;
    for (const s of this.storeys.values()) s.drop = 1;
  }

  setFloors(floors: TowerFloor[]) {
    const shape = floors.map((f) => `${f.id}|${f.name}|${f.accent}|${f.logo}|${f.demo}`).join("~");
    this.here = floors.find((f) => f.current)?.id || "";
    if (shape !== this.shape) {
      this.shape = shape;
      this.build(floors);
    }
    for (const f of floors) {
      const s = this.storeys.get(f.id);
      if (!s) continue;
      const rooms = f.rooms.slice(0, PANES);
      if (f.rooms.length > PANES)
        rooms[PANES - 1] = f.rooms.slice(PANES - 1).reduce((a, b) => a + b, 0);
      // Pane by pane from the left: the hall first, then the rooms in order.
      s.lit = Array.from({ length: PANES }, (_, i) => rooms[i] || 0);
      s.glass[0].material.uniforms.uPeople.value = s.lit.map((n) => Math.min(5, n));
      const words = f.current
        ? f.here > 1
          ? `You + ${f.here - 1}`
          : "You're here"
        : f.here > 0
          ? `${f.here} here`
          : "";
      if (words !== s.words || !s.sign) {
        s.words = words;
        this.paintSign(s, f, words);
      }
    }
  }

  private build(floors: TowerFloor[]) {
    letGo(this.root);
    this.root.clear();
    this.hits.length = 0;
    this.storeys.clear();
    this.sparks = [];
    const commons = floors.find((f) => f.commons);
    let y = 0;
    let n = 1;
    if (commons) {
      this.storey(commons, y, COMMONS_H, n++);
      this.doors();
      y += COMMONS_H;
    }
    for (const f of floors.filter((x) => !x.commons)) {
      this.storey(f, y, SUITE_H, n++);
      y += SUITE_H;
    }
    this.vacant(y);
    y += VACANT_H;
    this.top(y);
    this.height = y + TOP_H;
    this.liftShaft();
    if (this.words.sign) this.upright(this.words.sign);
  }

  private hit(id: string, w: number, h: number, d: number, y: number, z = 0) {
    const m = box(w, h, d, this.unseen, 0, y, z);
    m.userData.id = id;
    this.hits.push(m);
    this.root.add(m);
  }

  private storey(f: TowerFloor, y: number, h: number, seed: number) {
    const g = new THREE.Group();
    g.position.y = y;
    const accent = glowOf(f.accent);
    const band = f.commons ? 1.9 : BAND;
    const wh = h - band - 0.5;
    const glass = [
      makeGlass(this.air, WIDE - 0.7, wh, PANES, accent, seed),
      makeGlass(this.air, DEEP - 0.7, wh, 6, accent, seed + 11),
      makeGlass(this.air, DEEP - 0.7, wh, 6, accent, seed + 23),
      makeGlass(this.air, WIDE - 0.7, wh, PANES, accent, seed + 37),
    ];
    const wy = 0.3 + wh / 2;
    glass[0].position.set(0, wy, DEEP / 2 - 0.05);
    glass[1].position.set(WIDE / 2 - 0.05, wy, 0);
    glass[1].rotation.y = Math.PI / 2;
    glass[2].position.set(-WIDE / 2 + 0.05, wy, 0);
    glass[2].rotation.y = -Math.PI / 2;
    glass[3].position.set(0, wy, -DEEP / 2 + 0.05);
    glass[3].rotation.y = Math.PI;
    g.add(...glass);
    // the floor, the wall over the windows, and the corners
    g.add(box(WIDE + 0.5, 0.3, DEEP + 0.5, this.trim, 0, 0, 0));
    g.add(box(WIDE, band + 0.2, DEEP, this.dark, 0, h - band - 0.2, 0));
    for (const [x, z] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      g.add(box(0.5, h, 0.5, this.trim, (x * (WIDE - 0.3)) / 2, 0, (z * (DEEP - 0.3)) / 2));
    const strip = makeStrip(this.air, accent, this.wave, seed * 0.13);
    const edge = 0.14;
    g.add(box(WIDE + 0.7, edge, edge, strip, 0, h - 0.12, DEEP / 2 + 0.26));
    g.add(box(edge, edge, DEEP + 0.5, strip, WIDE / 2 + 0.26, h - 0.12, 0));
    g.add(box(edge, edge, DEEP + 0.5, strip, -WIDE / 2 - 0.26, h - 0.12, 0));
    this.root.add(g);
    this.hit(f.id, WIDE + 0.8, h, DEEP + 0.8, y);
    this.storeys.set(f.id, {
      id: f.id,
      group: g,
      y,
      h,
      glass,
      strip,
      sign: null,
      words: "",
      lit: new Array(PANES).fill(0),
      out: 0,
      drop: 0,
    });
    this.logo(f);
  }

  private logo(f: TowerFloor) {
    if (!f.logo || this.logos.has(f.logo)) return;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      this.logos.set(f.logo, img);
      const s = this.storeys.get(f.id);
      if (s) this.paintSign(s, f, s.words);
    };
    img.src = f.logo;
  }

  private paintSign(s: Storey, f: TowerFloor, words: string) {
    const band = f.commons ? 1.9 : BAND;
    const w = WIDE - 1;
    const px = 100;
    const accent = `#${glowOf(f.accent).getHexString()}`;
    const map = drawn(Math.round(w * px), Math.round(band * px), (g, cw, ch) => {
      let x = 24;
      const img = this.logos.get(f.logo);
      if (img) {
        const side = ch * 0.74;
        try {
          g.save();
          g.beginPath();
          g.roundRect(x, (ch - side) / 2, side, side, 14);
          g.clip();
          g.drawImage(img, x, (ch - side) / 2, side, side);
          g.restore();
          x += side + 30;
        } catch {
          g.restore();
        }
      }
      g.textBaseline = "middle";
      const mid = ch * 0.54;
      let right = cw - 24;
      if (words) {
        g.font = `700 ${ch * 0.5}px ${this.font}`;
        g.textAlign = "right";
        g.fillStyle = f.current ? "#ffd98a" : "#7ff0b4";
        g.shadowColor = g.fillStyle;
        g.shadowBlur = 22;
        g.fillText(words, right, mid);
        right -= g.measureText(words).width + 40;
      } else if (f.demo) {
        g.font = `600 ${ch * 0.36}px ${this.font}`;
        g.textAlign = "right";
        g.fillStyle = "rgba(190,206,228,.72)";
        g.fillText("DEMO", right, mid);
        right -= g.measureText("DEMO").width + 40;
      }
      g.textAlign = "left";
      g.font = `700 ${ch * (f.commons ? 0.72 : 0.76)}px ${this.font}`;
      const name = fitted(g, f.name, right - x);
      g.shadowColor = accent;
      g.shadowBlur = 26;
      g.fillStyle = f.current ? "#ffe6b0" : "#f3f7ff";
      g.fillText(name, x, mid);
      g.shadowBlur = 0;
      g.fillText(name, x, mid);
    });
    if (s.sign) {
      const m = s.sign.material as THREE.MeshBasicMaterial;
      m.map?.dispose();
      m.map = map;
      m.needsUpdate = true;
      return;
    }
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(w, band),
      new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
    );
    sign.position.set(0, s.h - band / 2 - 0.22, DEEP / 2 + 0.03);
    s.sign = sign;
    s.group.add(sign);
  }

  /** The Commons' doors under their awning, open and lit: anyone may walk in. */
  private doors() {
    const warm = new THREE.MeshBasicMaterial({
      color: new THREE.Color("#ffcf86").multiplyScalar(1.5),
    });
    const x = WIDE / 2 - 5;
    const z = DEEP / 2;
    this.root.add(box(3.6, 3.1, 0.12, warm, x, 0.3, z + 0.02));
    for (const dx of [-1.85, 0, 1.85])
      this.root.add(box(0.14, 3.2, 0.24, this.trim, x + dx, 0.3, z + 0.06));
    this.root.add(box(5.4, 0.22, 2.6, this.gold, x, 3.55, z + 1.3));
    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 6),
      new THREE.MeshBasicMaterial({
        map: softLight(),
        color: "#ffb45a",
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(x, 0.05, z + 2.4);
    this.root.add(pool);
  }

  /** Steel, work lamps and a welder: a storey for the next firm. */
  private vacant(y: number) {
    const g = new THREE.Group();
    g.position.y = y;
    const steel = new THREE.MeshStandardMaterial({
      color: "#a5552e",
      metalness: 0.55,
      roughness: 0.55,
    });
    g.add(box(WIDE + 0.5, 0.3, DEEP + 0.5, this.trim));
    for (let i = 0; i <= 4; i++)
      for (const z of [-1, 1])
        g.add(
          box(
            0.34,
            VACANT_H,
            0.34,
            steel,
            -WIDE / 2 + 0.3 + (i * (WIDE - 0.6)) / 4,
            0,
            (z * (DEEP - 0.5)) / 2,
          ),
        );
    for (const z of [-1, 0, 1])
      g.add(box(WIDE, 0.3, 0.3, steel, 0, VACANT_H - 0.4, (z * (DEEP - 0.5)) / 2));
    for (let i = 0; i <= 4; i++)
      g.add(
        box(0.3, 0.3, DEEP, steel, -WIDE / 2 + 0.3 + (i * (WIDE - 0.6)) / 4, VACANT_H - 0.4, 0),
      );
    const gold = glowOf("#f0b84f");
    const strip = makeStrip(this.air, gold, this.wave, 0.7);
    // a dashed line of light round the edge: spoken for by no one yet
    for (let i = 0; i < 11; i++)
      g.add(box(1.25, 0.14, 0.14, strip, -WIDE / 2 + 1 + i * 2, VACANT_H - 0.14, DEEP / 2 + 0.2));
    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(15.5, 2),
      new THREE.MeshBasicMaterial({
        transparent: true,
        map: drawn(1240, 160, (c, w, h) => {
          c.fillStyle = "rgba(20,15,6,.92)";
          c.fillRect(0, 0, w, h);
          c.strokeStyle = "#e6b450";
          c.lineWidth = 6;
          c.setLineDash([26, 16]);
          c.strokeRect(6, 6, w - 12, h - 12);
          c.textBaseline = "middle";
          c.fillStyle = "#ffd98a";
          c.font = `700 84px ${this.font}`;
          c.fillText("Your firm's suite", 40, h * 0.54);
          c.textAlign = "right";
          c.font = `700 56px ${this.font}`;
          c.fillText("VACANT →", w - 40, h * 0.54);
        }),
      }),
    );
    banner.position.set(0, 1.75, DEEP / 2 + 0.24);
    g.add(banner);
    for (const x of [-7, 7]) {
      const lamp = glow("#ffdf9e", 5, 0.75);
      lamp.position.set(x, VACANT_H - 0.9, -2);
      g.add(lamp);
    }
    for (let i = 0; i < 3; i++) {
      const s = glow(i ? "#ffb35c" : "#cfe6ff", i ? 1.6 : 4.5, 0);
      s.position.set(9.4, 3.2, DEEP / 2 + 0.4);
      this.sparks.push(s);
      g.add(s);
    }
    this.root.add(g);
    this.hit(VACANT, WIDE + 0.8, VACANT_H, DEEP + 0.8, y);
    this.storeys.set(VACANT, {
      id: VACANT,
      group: g,
      y,
      h: VACANT_H,
      glass: [],
      strip,
      sign: banner,
      words: "",
      lit: [],
      out: 0,
      drop: 0,
    });
  }

  /** The founder's office, set back on the roof under a gold anchor. */
  private top(y: number) {
    const g = new THREE.Group();
    g.position.y = y;
    const w = 15.5;
    const d = 10;
    const gold = glowOf("#d9b878");
    g.add(box(WIDE + 0.5, 0.3, DEEP + 0.5, this.trim));
    const face = makeGlass(this.air, w - 0.4, TOP_H - 2.6, 6, gold, 71);
    face.position.set(0, 0.3 + (TOP_H - 2.6) / 2, d / 2 + 0.01);
    const side = makeGlass(this.air, d - 0.4, TOP_H - 2.6, 4, gold, 73);
    side.position.set(w / 2 + 0.01, 0.3 + (TOP_H - 2.6) / 2, 0);
    side.rotation.y = Math.PI / 2;
    const other = makeGlass(this.air, d - 0.4, TOP_H - 2.6, 4, gold, 79);
    other.position.set(-w / 2 - 0.01, 0.3 + (TOP_H - 2.6) / 2, 0);
    other.rotation.y = -Math.PI / 2;
    g.add(face, side, other, box(w, TOP_H, d, this.dark));
    g.add(box(w + 1.4, 0.24, d + 1.4, this.gold, 0, TOP_H, 0));
    const strip = makeStrip(this.air, gold, this.wave, 0.3);
    g.add(box(w + 1.5, 0.14, 0.14, strip, 0, TOP_H - 0.12, d / 2 + 0.72));
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(w - 0.6, 2),
      new THREE.MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        map: drawn(1490, 200, (c, cw) => {
          c.textAlign = "center";
          c.textBaseline = "middle";
          c.shadowColor = "#f0b84f";
          c.shadowBlur = 24;
          c.fillStyle = "#fff1cf";
          c.font = `700 104px ${this.font}`;
          c.fillText(this.words.topName, cw / 2, 66);
          c.shadowBlur = 0;
          c.fillStyle = "rgba(240,205,140,.95)";
          c.font = `600 58px ${this.font}`;
          c.fillText(this.words.topLine, cw / 2, 156);
        }),
      }),
    );
    sign.position.set(0, TOP_H - 1.2, d / 2 + 0.06);
    g.add(sign);

    const a = new THREE.Group();
    const torus = (r: number, tube: number, arc = Math.PI * 2) =>
      new THREE.Mesh(new THREE.TorusGeometry(r, tube, 12, 40, arc), this.gold);
    const ring = torus(0.55, 0.16);
    ring.position.y = 4.5;
    const arms = torus(1.75, 0.24, Math.PI);
    arms.rotation.z = Math.PI;
    arms.position.y = 2.1;
    a.add(
      ring,
      arms,
      box(0.34, 3.9, 0.34, this.gold, 0, 0.2, 0),
      box(2.3, 0.3, 0.3, this.gold, 0, 3.2, 0),
    );
    for (const x of [-1, 1]) {
      const fluke = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.1, 4), this.gold);
      fluke.position.set(x * 1.75, 2.4, 0);
      a.add(fluke);
    }
    a.position.y = TOP_H + 0.5;
    this.anchor = a;
    const halo = glow("#ffb84a", 9, 0.28);
    halo.position.y = TOP_H + 2.8;
    g.add(a, halo);

    g.add(box(0.14, 8.5, 0.14, this.trim, 8.6, 0, -4));
    this.beacon = glow("#ff5a3c", 3.4, 1);
    this.beacon.position.set(8.6, 8.7, -4);
    g.add(this.beacon);
    // a string of bulbs along the parapet
    const bulbs = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.13, 8, 6),
      new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffd08a").multiplyScalar(2) }),
      46,
    );
    const at = new THREE.Matrix4();
    for (let i = 0; i < 46; i++) {
      const t = i / 45;
      at.setPosition(
        -WIDE / 2 + t * WIDE,
        1.5 - Math.abs(Math.sin(t * Math.PI * 6)) * 0.55,
        DEEP / 2 + 0.1,
      );
      bulbs.setMatrixAt(i, at);
    }
    g.add(bulbs);
    this.root.add(g);
    this.hit(TOP, w + 1.4, TOP_H + 5, d + 1.4, y);
    this.storeys.set(TOP, {
      id: TOP,
      group: g,
      y,
      h: TOP_H,
      glass: [face],
      strip,
      sign,
      words: "",
      lit: [],
      out: 0,
      drop: 0,
    });
  }

  private liftShaft() {
    const x = WIDE / 2 + 1.25;
    const z = DEEP / 2 - 2;
    const tall = this.height - TOP_H - 0.2;
    const pane = new THREE.MeshStandardMaterial({
      color: "#8fb6e6",
      transparent: true,
      opacity: 0.13,
      metalness: 0.2,
      roughness: 0.2,
      depthWrite: false,
    });
    this.root.add(box(2, tall, 2, pane, x, 0, z));
    for (const [dx, dz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      this.root.add(box(0.13, tall, 0.13, this.trim, x + dx, 0, z + dz));
    this.lift = new THREE.Group();
    const lamp = new THREE.MeshBasicMaterial({
      color: new THREE.Color("#f3bd68").multiplyScalar(0.82),
    });
    this.lift.add(
      box(1.5, 2.4, 1.5, lamp, 0, 0, 0),
      box(1.7, 0.2, 1.7, this.gold, 0, 2.4, 0),
      box(1.7, 0.2, 1.7, this.gold, 0, -0.2, 0),
    );
    const halo = glow("#ffb84a", 8, 0.4);
    halo.position.y = 1.2;
    this.lift.add(halo);
    this.lift.position.set(x, this.liftY, z);
    this.root.add(this.lift);
  }

  /** The building's name down its corner, a letter to a storey of light. */
  private upright(text: string) {
    const step = Math.min(2.7, (this.height - 14) / text.length);
    const tall = step * text.length;
    const map = drawn(160, 160 * text.length, (g, w) => {
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = `800 128px ${this.font}`;
      g.shadowColor = "#ffb84a";
      g.shadowBlur = 26;
      g.fillStyle = "#fff0cc";
      [...text].forEach((ch, i) => g.fillText(ch, w / 2, 160 * i + 88));
    });
    this.letters = new THREE.ShaderMaterial({
      uniforms: {
        ...this.air,
        uMap: { value: map },
        uCount: { value: text.length },
        uBorn: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; uniform float uTime, uCount, uBorn, uLight; varying vec2 vUv;
        float h(float x){ return fract(sin(x * 91.7) * 4373.3); }
        void main(){
          float row = floor((1. - vUv.y) * uCount);
          float t = uTime - uBorn - row * .13;
          float on = smoothstep(0., .1, t) * (t < 1. ? step(.35, h(floor(t * 22.) + row)) : 1.);
          float blink = step(.985, h(floor(uTime * 1.3) + row * 7.)) * step(.5, h(floor(uTime * 24.)));
          vec4 m = texture2D(uMap, vUv);
          gl_FragColor = vec4(m.rgb * vec3(1.35, 1.12, .8) * (on * (1. - blink * .8) * mix(1.25, .8, uLight) + .08), m.a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
    });
    const x = -WIDE / 2 - 1.7;
    const y = Math.min(this.height - TOP_H - tall / 2 - 1, this.height * 0.55);
    const z = DEEP / 2 - 0.4;
    this.root.add(box(2.7, tall + 1.2, 0.5, this.dark, x, y - tall / 2 - 0.6, z));
    for (const dx of [-1.4, 1.4])
      this.root.add(box(0.14, tall + 1.4, 0.66, this.gold, x + dx, y - tall / 2 - 0.7, z));
    const front = new THREE.Mesh(new THREE.PlaneGeometry(step * 0.98, tall), this.letters);
    front.position.set(x, y, z + 0.28);
    this.root.add(front);
  }

  /** Middle of a floor's front, for the camera. */
  frontOf(id: string): THREE.Vector3 {
    const s = this.storeys.get(id);
    if (!s) return new THREE.Vector3(0, this.height * 0.5, DEEP / 2);
    const doors = s.y === 0;
    return new THREE.Vector3(
      doors ? WIDE / 2 - 5 : -2,
      s.y + s.h * 0.36,
      id === TOP ? 5 : DEEP / 2,
    );
  }

  /** What a visitor sees glow when they arrive somewhere: once round, bottom to top. */
  cheer() {
    this.wave.value = -4;
  }

  tick(t: number, dt: number) {
    this.wave.value += dt * 17;
    if (this.wave.value > this.height + 190) this.wave.value = -8;
    if (this.letters) this.letters.uniforms.uBorn.value = this.built + 0.9;
    let i = 0;
    for (const s of this.storeys.values()) {
      const on = s.id === this.hover || s.id === this.entering;
      s.out = damp(s.out, on ? 1 : 0, 9, dt);
      if (s.drop > 0) {
        // Falls from above and settles with one small bounce.
        const k = (t - this.built - i * 0.085) / 0.62;
        s.drop = k >= 1 ? 0 : 1;
        const fall =
          k <= 0
            ? 1
            : k < 0.72
              ? 1 - (k / 0.72) ** 2
              : Math.sin(((k - 0.72) / 0.28) * Math.PI) * 0.035;
        s.group.position.y = s.y + Math.max(0, fall) * 46;
        s.group.visible = k > 0;
      } else s.group.position.y = s.y;
      s.group.position.z = s.out * 1.5;
      if (s.strip) s.strip.uniforms.uHover.value = s.out;
      for (const g of s.glass) g.material.uniforms.uHover.value = s.out;
      const front = s.glass[0];
      if (front && s.lit.length) {
        const lit = front.material.uniforms.uLit.value as number[];
        for (let p = 0; p < PANES; p++)
          lit[p] = damp(lit[p], s.lit[p] > 0 || this.entering === s.id ? 1 : 0, 5, dt);
      }
      i++;
    }
    const want = this.hover || this.liftTo || this.here;
    const stop = this.storeys.get(want);
    const goal = stop && want !== TOP ? stop.y + 0.4 : 0.4;
    const gap = goal - this.liftY;
    this.liftY +=
      Math.sign(gap) * Math.min(Math.abs(gap), dt * Math.min(26, 4 + Math.abs(gap) * 3.4));
    this.lift.position.y = this.liftY;
    if (this.anchor) this.anchor.rotation.y = t * 0.7;
    if (this.beacon)
      this.beacon.material.opacity = 0.15 + 0.85 * Math.max(0, Math.sin(t * 2.6)) ** 3;
    // The welder works in fits.
    const busy = Math.sin(t * 0.7) > 0.15;
    this.sparks.forEach((s, k) => {
      if (k === 0)
        s.material.opacity = busy ? 0.35 + 0.65 * Math.abs(Math.sin(t * 47) * Math.sin(t * 31)) : 0;
      else {
        const u = (t * 1.7 + k * 0.5) % 1;
        s.material.opacity = busy ? 1 - u : 0;
        s.position.set(9.4 + (k === 1 ? -1 : 1) * u * 1.6, 3.2 - u * u * 4.5, DEEP / 2 + 0.6 + u);
      }
    });
  }

  dispose() {
    letGo(this.root);
    for (const m of [this.dark, this.trim, this.gold, this.unseen]) m.dispose();
  }
}
