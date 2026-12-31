// Everything round the tower that stays on the ground or the water: the
// harbour that mirrors it, the quay and its traffic, the city behind, and what
// a person on the Dartmouth side would see to either hand: Georges Island and
// its light to the left, the bridge to the right, the ferry between.

import * as THREE from "three";
import { Water } from "three/addons/objects/Water.js";
import {
  box,
  drawn,
  glow,
  HAZE_GLSL,
  letGo,
  NOISE_GLSL,
  OUT_GLSL,
  rng,
  softLight,
  type Air,
} from "./kit";
import { DEEP } from "./tower";

export const SEA = -1.7;
const QUAY = DEEP / 2 + 10;
const BARE = new THREE.Color("#333f3a");
const GRASS = new THREE.Color("#24372a");
const SNOW = new THREE.Color("#dfe6f0");

/** Ripples that meet themselves at every edge, as a picture of slopes. */
function ripples(size = 256): THREE.DataTexture {
  const next = rng(7);
  const waves = Array.from({ length: 34 }, (_, i) => {
    const f = 1 + Math.floor(next() * (i < 12 ? 5 : 17));
    const g = Math.floor(next() * (i < 12 ? 9 : 31)) - (i < 12 ? 4 : 15);
    return { f, g, at: next() * Math.PI * 2, tall: 1 / Math.hypot(f, g || 1) ** 0.9 };
  });
  const data = new Uint8Array(size * size * 4);
  const turn = (Math.PI * 2) / size;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let dx = 0;
      let dy = 0;
      for (const w of waves) {
        const c = Math.cos((w.f * x + w.g * y) * turn + w.at) * w.tall;
        dx += c * w.f;
        dy += c * w.g;
      }
      const l = Math.hypot(dx * 0.09, dy * 0.09, 1);
      const o = (y * size + x) * 4;
      data[o] = 127.5 + (127.5 * -dx * 0.09) / l;
      data[o + 1] = 127.5 + (127.5 * -dy * 0.09) / l;
      data[o + 2] = 127.5 + 127.5 / l;
      data[o + 3] = 255;
    }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const CITY_VERT = /* glsl */ `
varying vec3 vWorld, vN; varying float vKey;
void main(){
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.);
  vWorld = w.xyz; vN = normal;
  vKey = fract(instanceMatrix[3].x * .137 + instanceMatrix[3].z * .291);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const CITY_FRAG = /* glsl */ `
uniform float uLight, uWarm, uTime, uSnow, uFlash; uniform vec3 uTop, uLow, uSun;
varying vec3 vWorld, vN; varying float vKey;
${HAZE_GLSL}
${NOISE_GLSL}
void main(){
  float along = abs(vN.x) > .5 ? vWorld.z : vWorld.x;
  vec2 g = vec2(along / 1.25, vWorld.y / 1.75);
  vec2 id = floor(g), f = fract(g);
  float pane = step(.27, f.x) * step(f.x, .73) * step(.32, f.y) * step(f.y, .74) * step(abs(vN.y), .5);
  float r = h21(id + floor(vKey * 90.));
  float night = 1. - smoothstep(.05, .5, uLight);
  vec3 paint = mix(vec3(.34, .38, .44), vec3(.46, .3, .23), smoothstep(.35, .75, vKey));
  paint = mix(paint, vec3(.62, .6, .55), step(.82, fract(vKey * 7.3)));
  vec3 wall = mix(vec3(.012, .017, .03), paint, uLight * .8);
  wall *= .6 + .4 * max(dot(vN, normalize(uSun + vec3(0., .3, 0.))), 0.);
  wall += uLow * .1 * (1. - uLight) + vec3(1., .4, .15) * uWarm * .1 * max(dot(vN, uSun), 0.);
  vec3 lamp = mix(vec3(1., .72, .4), vec3(.62, .78, 1.), step(.72, fract(r * 13.)));
  // By day the glass is darker than its wall and shows a little sky; a roof has an edge.
  vec3 c = mix(wall, wall * .22 + uTop * (.12 + .2 * fract(r * 5.)), pane * uLight);
  float roof = step(.5, vN.y);
  c *= 1. - .3 * roof * uLight;
  c = mix(c, vec3(.8, .85, .93) * (.07 + .8 * uLight), roof * uSnow);
  c += vec3(.13, .16, .23) * uFlash * (.35 + .5 * max(vN.z, 0.)) * (1. - .7 * pane);
  c += lamp * pane * step(.86, r) * night * (.07 + .16 * fract(r * 37.));
  gl_FragColor = vec4(hazed(c, vWorld), 1.);
  ${OUT_GLSL}
}`;

const BEAM_VERT = /* glsl */ `
varying float vAlong; varying vec3 vN2, vV; void main(){
  vAlong = uv.y; vec4 mv = modelViewMatrix * vec4(position, 1.);
  vN2 = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
const BEAM_FRAG = /* glsl */ `
uniform vec3 uCol; uniform float uOn; varying float vAlong; varying vec3 vN2, vV;
void main(){
  float edge = pow(abs(dot(vN2, vV)), 1.6);
  // Edge smoothing can carry vAlong a hair below 0, and a power of that is no
  // number at all: the glow then spread it over the whole picture.
  gl_FragColor = vec4(uCol * uOn * 1.7 * edge * pow(max(vAlong, 0.), 2.3), 1.);
  ${OUT_GLSL}
}`;

/** A beam of light: brightest at its lamp, gone at its far end. */
export function beam(long: number, wide: number, color: string): THREE.Mesh {
  const geo = new THREE.ConeGeometry(wide, long, 28, 1, true);
  geo.translate(0, -long / 2, 0);
  return new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({
      uniforms: { uCol: { value: new THREE.Color(color) }, uOn: { value: 0 } },
      vertexShader: BEAM_VERT,
      fragmentShader: BEAM_FRAG,
      transparent: true,
      depthWrite: false,
      // One side of the cone: the far one, cut by whatever it passes behind, showed as a hole.
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
    }),
  );
}
export const beamOn = (b: THREE.Mesh, on: number) => {
  b.visible = on > 0.004;
  (b.material as THREE.ShaderMaterial).uniforms.uOn.value = on;
};

type Car = { x: number; v: number; lane: number };

export class Harbour {
  readonly root = new THREE.Group();
  readonly water: Water;
  private cars: Car[] = [];
  private bodies: THREE.InstancedMesh;
  private lights: THREE.InstancedMesh;
  private lamps: THREE.Sprite[] = [];
  private pools: THREE.MeshBasicMaterial;
  private light = new THREE.Group();
  private lightBeams: THREE.Mesh[] = [];
  private ferry = new THREE.Group();
  private sail = new THREE.Group();
  private flag: THREE.ShaderMaterial;
  private span: THREE.InstancedMesh;
  private at = new THREE.Matrix4();
  private ground = new THREE.MeshStandardMaterial({
    color: BARE,
    roughness: 0.92,
    metalness: 0.05,
  });
  private grass = new THREE.MeshStandardMaterial({ color: GRASS, roughness: 1 });

  constructor(
    private air: Air,
    mirror: number,
  ) {
    this.water = new Water(new THREE.PlaneGeometry(1400, 700), {
      textureWidth: mirror,
      textureHeight: mirror,
      waterNormals: ripples(),
      sunDirection: new THREE.Vector3(0, 1, 0),
      sunColor: 0xffffff,
      waterColor: 0x04121f,
      distortionScale: 1.4,
      fog: true,
    });
    this.water.material.uniforms.size.value = 1.6;
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.set(0, SEA, QUAY + 349);
    this.root.add(this.water);

    // The land, its wall, the road along it.
    const land = this.ground;
    const road = new THREE.MeshStandardMaterial({
      color: "#0e131b",
      roughness: 0.55,
      metalness: 0.25,
    });
    const stone = new THREE.MeshStandardMaterial({ color: "#3a4557", roughness: 0.8 });
    this.root.add(box(1400, 6, 500, land, 0, -6, QUAY - 250));
    this.root.add(box(1400, 0.5, 0.9, stone, 0, 0, QUAY - 0.4));
    this.root.add(box(1400, 0.04, 5.4, road, 0, 0, QUAY - 5));
    const dash = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.4, 0.02, 0.12),
      new THREE.MeshBasicMaterial({ color: "#8f9cb2" }),
      70,
    );
    for (let i = 0; i < 70; i++) {
      this.at.setPosition((i - 35) * 4.4, 0.06, QUAY - 5);
      dash.setMatrixAt(i, this.at);
    }
    this.root.add(dash);

    this.pools = new THREE.MeshBasicMaterial({
      map: softLight(),
      color: "#ffb765",
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
    });
    const post = new THREE.MeshStandardMaterial({
      color: "#2b3547",
      metalness: 0.7,
      roughness: 0.4,
    });
    for (let i = -7; i <= 7; i++) {
      const x = i * 13 + 5;
      this.root.add(box(0.16, 4.6, 0.16, post, x, 0, QUAY - 1.4));
      const s = glow("#ffc57d", 1.7, 0.9);
      s.position.set(x, 4.7, QUAY - 1.4);
      this.lamps.push(s);
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(10, 8), this.pools);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(x, 0.07, QUAY - 2.4);
      this.root.add(s, pool);
    }

    const next = rng(21);
    this.cars = Array.from({ length: 16 }, (_, i) => ({
      x: next() * 260 - 130,
      v: (i % 2 ? 1 : -1) * (9 + next() * 7),
      lane: i % 2 ? 1.25 : -1.25,
    }));
    const paints = ["#c7ccd6", "#2a3a56", "#7c1f24", "#1a1d22", "#d8b45c", "#3f6a8c"];
    this.bodies = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ metalness: 0.5, roughness: 0.35 }),
      this.cars.length * 2,
    );
    this.cars.forEach((_, i) => {
      this.bodies.setColorAt(i * 2, new THREE.Color(paints[i % paints.length]));
      this.bodies.setColorAt(i * 2 + 1, new THREE.Color("#0c1118"));
    });
    this.lights = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: softLight(),
        transparent: true,
        depthWrite: false,
        fog: false,
        blending: THREE.AdditiveBlending,
      }),
      this.cars.length * 2,
    );
    this.cars.forEach((_, i) => {
      this.lights.setColorAt(i * 2, new THREE.Color("#fff2d8").multiplyScalar(2.2));
      this.lights.setColorAt(i * 2 + 1, new THREE.Color("#ff2f22").multiplyScalar(1.8));
    });
    this.bodies.frustumCulled = this.lights.frustumCulled = false;
    this.root.add(this.bodies, this.lights);

    this.root.add(this.city());
    this.root.add(this.bridge());
    this.span = this.root.getObjectByName("deck-lights") as THREE.InstancedMesh;
    this.island();
    this.boats();
    this.flag = this.maple();
  }

  private city(): THREE.InstancedMesh {
    const next = rng(5);
    const spots: [number, number, number, number, number][] = [];
    for (let i = 0; i < 190; i++) {
      const row = Math.floor(next() * 5);
      const x = (next() - 0.5) * (230 + row * 90);
      const z = -24 - row * 22 - next() * 14;
      // Lower near the tower, so it stands clear of its neighbours.
      const clear = Math.min(1, 0.35 + Math.abs(x) / 90);
      const h = (6 + next() ** 2 * 21) * clear + row * 2.4;
      spots.push([x, z, 6 + next() * 9, h, 7 + next() * 8]);
    }
    for (const [x, h] of [
      [-34, 9],
      [-48, 14],
      [-64, 8],
      [31, 11],
      [46, 8],
      [61, 15],
    ])
      spots.push([x, -4, 11, h, 12]);
    const mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.ShaderMaterial({
        uniforms: { ...this.air },
        vertexShader: CITY_VERT,
        fragmentShader: CITY_FRAG,
      }),
      spots.length,
    );
    spots.forEach(([x, z, w, h, d], i) => {
      this.at.makeScale(w, h, d).setPosition(x, h / 2, z);
      mesh.setMatrixAt(i, this.at);
    });
    mesh.frustumCulled = false;
    return mesh;
  }

  /** The Macdonald, running out over the water on the right. */
  private bridge(): THREE.Group {
    const g = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({
      color: "#3f6d5c",
      metalness: 0.4,
      roughness: 0.6,
    });
    const long = 300;
    const deckY = 11;
    g.add(box(long, 0.9, 5, steel, long / 2, deckY, 0));
    const tall = 31;
    const legs = [62, 172];
    for (const x of legs) {
      for (const z of [-2.7, 2.7]) g.add(box(1.3, tall, 1.1, steel, x, SEA, z));
      for (const y of [deckY + 7, tall - 4]) g.add(box(1.2, 1, 5.4, steel, x, y, 0));
      const red = glow("#ff4a35", 3, 0.9);
      red.position.set(x, tall + SEA + 0.6, 0);
      g.add(red);
    }
    // The cable's own curve: up to each tower, down between them.
    const cableAt = (x: number) => {
      const top = tall + SEA - 0.5;
      const low = deckY + 2;
      if (x < legs[0]) return low + (top - low) * (x / legs[0]) ** 1.7;
      if (x < legs[1]) {
        const u = (x - (legs[0] + legs[1]) / 2) / ((legs[1] - legs[0]) / 2);
        return low + (top - low) * u * u;
      }
      return low + (top - low) * Math.max(0, 1 - (x - legs[1]) / (long - legs[1])) ** 1.7;
    };
    const pts: THREE.Vector3[] = [];
    const n = 110;
    const bulbs = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.24, 6, 5),
      new THREE.MeshBasicMaterial({ color: new THREE.Color("#bfe0ff").multiplyScalar(1.6) }),
      n * 2,
    );
    const hang = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 1, 0.09), steel, n * 2);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * long;
      const y = cableAt(x);
      pts.push(new THREE.Vector3(x, y, 0));
      for (const [k, z] of [
        [0, -2.5],
        [1, 2.5],
      ]) {
        this.at.makeTranslation(x, y, z);
        bulbs.setMatrixAt(i * 2 + k, this.at);
        this.at.makeScale(1, Math.max(0.1, y - deckY), 1).setPosition(x, (y + deckY) / 2, z);
        hang.setMatrixAt(i * 2 + k, this.at);
      }
    }
    for (const z of [-2.5, 2.5]) {
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, 0.17, 5),
        steel,
      );
      tube.position.z = z;
      g.add(tube);
    }
    const run = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.34, 6, 5),
      new THREE.MeshBasicMaterial(),
      26,
    );
    for (let i = 0; i < 26; i++)
      run.setColorAt(i, new THREE.Color(i % 2 ? "#ffe9c4" : "#ff3a28").multiplyScalar(2));
    run.name = "deck-lights";
    run.frustumCulled = false;
    g.add(bulbs, hang, run);
    g.position.set(66, 0, -6);
    g.rotation.y = -0.2;
    return g;
  }

  private island() {
    const g = new THREE.Group();
    const grass = this.grass;
    const hill = new THREE.Mesh(
      new THREE.SphereGeometry(20, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2),
      grass,
    );
    hill.scale.set(1.25, 0.26, 0.7);
    const white = new THREE.MeshStandardMaterial({ color: "#e8ecf2", roughness: 0.6 });
    const red = new THREE.MeshStandardMaterial({ color: "#b3261e", roughness: 0.5 });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.5, 8.5, 8), white);
    shaft.position.y = 8.6;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.4, 1.4, 8), red);
    cap.position.y = 15.2;
    const room = new THREE.Mesh(
      new THREE.CylinderGeometry(0.85, 0.85, 1.5, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color("#fff0c4").multiplyScalar(1.8) }),
    );
    room.position.y = 13.6;
    g.add(
      hill,
      shaft,
      cap,
      room,
      box(4, 2.4, 3, white, 4.6, 3.6, 0),
      box(4.5, 0.6, 3.5, red, 4.6, 6, 0),
    );
    this.light.position.y = 13.6;
    for (const a of [0, Math.PI]) {
      const b = beam(120, 9, "#ffeec2");
      b.rotation.z = Math.PI / 2;
      const arm = new THREE.Group();
      arm.rotation.y = a;
      arm.add(b);
      this.lightBeams.push(b);
      this.light.add(arm);
    }
    const s = glow("#fff0c4", 9, 0.9);
    this.light.add(s);
    g.add(this.light);
    g.position.set(-84, SEA, 34);
    this.root.add(g);
  }

  private boats() {
    const white = new THREE.MeshStandardMaterial({ color: "#e9edf3", roughness: 0.5 });
    const navy = new THREE.MeshStandardMaterial({
      color: "#15427a",
      roughness: 0.4,
      metalness: 0.3,
    });
    const lit = new THREE.MeshBasicMaterial({
      color: new THREE.Color("#ffd796").multiplyScalar(1.3),
    });
    const f = this.ferry;
    f.add(box(15, 1.7, 4.6, navy, 0, -0.4), box(13.4, 0.5, 4.8, white, 0, 1.3));
    f.add(
      box(11, 1.9, 4, white, 0, 1.8),
      box(5.4, 1.5, 3.2, white, 0, 3.9),
      box(6, 0.24, 3.8, navy, 0, 5.4),
    );
    for (let i = -5; i <= 5; i++) f.add(box(0.7, 0.8, 4.06, lit, i * 0.96, 2.4));
    f.add(box(4.6, 0.7, 3.24, lit, 0, 4.3), box(0.12, 3, 0.12, white, 0, 5.6));
    const mast = glow("#ffffff", 2, 0.9);
    mast.position.y = 8.7;
    f.add(mast);
    f.position.y = SEA;
    this.root.add(f);

    const s = this.sail;
    const cloth = new THREE.MeshStandardMaterial({
      color: "#f4efe4",
      roughness: 0.9,
      side: THREE.DoubleSide,
    });
    const tri = (pts: number[]) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      geo.computeVertexNormals();
      return new THREE.Mesh(geo, cloth);
    };
    s.add(box(6, 0.8, 1.7, navy, 0, -0.2), box(0.14, 9, 0.14, white, 0.3, 0.6));
    s.add(
      tri([0.1, 1.4, 0, 0.1, 9.2, 0, -3.1, 1.4, 0.5]),
      tri([0.5, 1.2, 0, 0.5, 8.3, 0, 3, 1, -0.4]),
    );
    const tip = glow("#ff7a5c", 1.1, 0.9);
    tip.position.set(0.3, 9.8, 0);
    s.add(tip);
    s.position.y = SEA;
    this.root.add(s);
  }

  /** The flag on the quay, flying on the wind. */
  private maple(): THREE.ShaderMaterial {
    const white = new THREE.MeshStandardMaterial({
      color: "#dfe5ee",
      metalness: 0.6,
      roughness: 0.35,
    });
    const x = -20;
    const z = QUAY - 8.6;
    this.root.add(box(0.2, 13, 0.2, white, x, 0, z));
    const map = drawn(512, 256, (g) => {
      g.fillStyle = "#d8202c";
      g.fillRect(0, 0, 512, 256);
      g.fillStyle = "#f6f7f9";
      g.fillRect(128, 0, 256, 256);
      g.translate(256, 126);
      g.scale(0.052, 0.052);
      g.fillStyle = "#d8202c";
      g.fill(
        new Path2D(
          "m-90 2030 45-863a95 95 0 0 0-111-98l-859 151 116-320a65 65 0 0 0-20-73l-941-762 212-99a65 65 0 0 0 34-79l-186-572 542 115a65 65 0 0 0 73-38l105-247 423 454a65 65 0 0 0 111-57l-204-1052 327 189a65 65 0 0 0 91-27l332-652 332 652a65 65 0 0 0 91 27l327-189-204 1052a65 65 0 0 0 111 57l423-454 105 247a65 65 0 0 0 73 38l542-115-186 572a65 65 0 0 0 34 79l212 99-941 762a65 65 0 0 0-20 73l116 320-859-151a95 95 0 0 0-111 98l45 863z",
        ),
      );
    });
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...this.air, uMap: { value: map }, uBlow: { value: 0.6 } },
      vertexShader: /* glsl */ `
        uniform float uTime, uBlow; varying vec2 vUv; varying float vFold; varying vec3 vWorld;
        void main(){
          vUv = uv; vec3 p = position; float k = uv.x;
          float w = sin(k * 7. - uTime * (3. + uBlow * 5.)) * k * (.2 + uBlow * .4);
          p.z += w; p.y -= (1. - uBlow) * k * k * 1.6; p.x *= mix(.8, 1., uBlow); vFold = w;
          vWorld = (modelMatrix * vec4(p, 1.)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; uniform float uLight; varying vec2 vUv; varying float vFold; varying vec3 vWorld;
        ${HAZE_GLSL}
        void main(){
          gl_FragColor = vec4(hazed(texture2D(uMap, vUv).rgb * (.34 + .5 * uLight + vFold * .22), vWorld), 1.);
          ${OUT_GLSL}
        }`,
      side: THREE.DoubleSide,
    });
    const geo = new THREE.PlaneGeometry(6, 3, 24, 4);
    geo.translate(3.1, 0, 0);
    const cloth = new THREE.Mesh(geo, mat);
    cloth.position.set(x, 11.4, z);
    this.root.add(cloth);
    return mat;
  }

  setWind(kmh: number) {
    this.flag.uniforms.uBlow.value = Math.min(1, 0.25 + kmh / 40);
    this.water.material.uniforms.distortionScale.value = 0.9 + Math.min(2.4, kmh / 18);
  }

  tick(t: number, dt: number, hour: number) {
    const night = 1 - Math.min(1, this.air.uLight.value * 1.8);
    this.ground.color.copy(BARE).lerp(SNOW, this.air.uSnow.value * 0.9);
    this.grass.color.copy(GRASS).lerp(SNOW, this.air.uSnow.value * 0.85);
    const u = this.water.material.uniforms;
    u.time.value = t * 0.42;
    u.sunDirection.value
      .copy(this.air.uSun.value.y > 0 ? this.air.uSun.value : this.air.uMoon.value)
      .normalize();
    const shine = this.air.uSun.value.y > 0 ? 1 : 0.3;
    u.sunColor.value.setRGB(
      shine,
      shine * (1 - this.air.uWarm.value * 0.4),
      shine * (1 - this.air.uWarm.value * 0.7),
    );
    u.waterColor.value
      .copy(this.air.uTop.value)
      .multiplyScalar(0.35)
      .lerp(this.air.uLow.value, 0.2);

    for (const s of this.lamps) s.material.opacity = 0.12 + 0.88 * night;
    this.pools.opacity = 0.42 * night;

    this.cars.forEach((c, i) => {
      c.x += c.v * dt;
      if (c.x > 132) c.x = -132;
      if (c.x < -132) c.x = 132;
      const z = QUAY - 5 + c.lane;
      this.at.makeScale(3.3, 0.75, 1.5).setPosition(c.x, 0.62, z);
      this.bodies.setMatrixAt(i * 2, this.at);
      this.at.makeScale(1.8, 0.6, 1.36).setPosition(c.x - Math.sign(c.v) * 0.2, 1.25, z);
      this.bodies.setMatrixAt(i * 2 + 1, this.at);
      const on = 0.35 + 0.65 * night;
      this.at
        .makeScale(2.1 * on, 0.95 * on, 1)
        .setPosition(c.x + Math.sign(c.v) * 2, 0.7, z + 0.85);
      this.lights.setMatrixAt(i * 2, this.at);
      this.at
        .makeScale(1.1 * on, 0.7 * on, 1)
        .setPosition(c.x - Math.sign(c.v) * 1.75, 0.75, z + 0.85);
      this.lights.setMatrixAt(i * 2 + 1, this.at);
    });
    this.bodies.instanceMatrix.needsUpdate = true;
    this.lights.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.span.count; i++) {
      const way = i % 2 ? 1 : -1;
      const x = (((i * 37 + way * t * (13 + (i % 5))) % 300) + 300) % 300;
      this.at.makeTranslation(x, 12.5, way * 1.3);
      this.span.setMatrixAt(i, this.at);
    }
    this.span.instanceMatrix.needsUpdate = true;

    this.light.rotation.y = t * 0.55;
    const mist = Math.min(1, this.air.uHaze.value / 0.006);
    for (const b of this.lightBeams) beamOn(b, night * (0.24 + 0.34 * mist));

    // The ferry crosses and comes back; the sailboat is out by day.
    const lap = 96;
    const p = (t / lap) % 2;
    const over = p < 1 ? p : 2 - p;
    this.ferry.position.x = 150 - over * 300;
    this.ferry.position.z = 47 + Math.sin(t * 0.05) * 3;
    this.ferry.position.y = SEA + Math.sin(t * 0.9) * 0.1;
    this.ferry.rotation.z = Math.sin(t * 0.8) * 0.008;
    this.sail.visible = hour > 7.5 && hour < 20;
    this.sail.position.x = -52 + Math.sin(t * 0.021) * 34;
    this.sail.position.z = 66 + Math.cos(t * 0.017) * 10;
    this.sail.rotation.y = Math.cos(t * 0.021) > 0 ? 0 : Math.PI;
    this.sail.rotation.z = Math.sin(t * 0.7) * 0.05;
  }

  dispose() {
    (this.water as any).material.uniforms.mirrorSampler.value?.dispose?.();
    letGo(this.root);
  }
}
