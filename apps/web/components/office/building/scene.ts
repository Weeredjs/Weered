// The building's scene, put together and kept running: the light for the hour
// and the weather, the glow, what is under the pointer, and a picture that
// gives way on a slow machine before the page does.
//
// It rests when nobody can see it (another tab, scrolled away).

import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import type { Sky } from "@/lib/officeWindow";
import { Blimp, Crane, Fireworks, Gulls, Searchlights, Weather } from "./aloft";
import {
  atHour,
  fireworksNight,
  halifaxHours,
  lightAt,
  moonAt,
  sunAt,
  toScene,
} from "./halifaxSky";
import { Harbour } from "./harbour";
import { clamp01, damp, makeAir } from "./kit";
import { Rig } from "./rig";
import { makeSky } from "./sky";
import { skyTones } from "./tones";
import { Tower, TOP, VACANT, type TowerFloor, type TowerWords } from "./tower";

export type SceneOptions = {
  font: string;
  words: TowerWords;
  /** In a window of its own: it takes the wheel, and runs at full rate. */
  whole: boolean;
  onHover: (id: string, x: number, y: number) => void;
  onPick: (id: string, touch: boolean) => void;
  onLost: () => void;
};
export type Conditions = Pick<
  Sky,
  "cloud" | "fog" | "precip" | "amount" | "windKmh" | "windFrom" | "thunder"
>;
export const FAIR: Conditions = {
  cloud: 0.28,
  fog: 0,
  precip: "none",
  amount: 0,
  windKmh: 12,
  windFrom: 250,
  thunder: false,
};

/** Every pixel a real, sane number before the glow spreads it about. */
const SOUND = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: /* glsl */ `
    varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; varying vec2 vUv;
    float sound(float x){ return x > 0. ? min(x, 60.) : 0.; }
    void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; gl_FragColor = vec4(sound(c.r), sound(c.g), sound(c.b), 1.); }`,
};

export class BuildingScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private air = makeAir();
  private rig: Rig;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private tower: Tower;
  private harbour: Harbour;
  private blimp: Blimp;
  private crane = new Crane();
  private gulls: Gulls;
  private search: Searchlights;
  private weather: Weather;
  private show: Fireworks;
  private hemi = new THREE.HemisphereLight("#ffffff", "#223", 1);
  private key = new THREE.DirectionalLight("#ffffff", 1);
  private wash: THREE.SpotLight[] = [];
  private pmrem: THREE.PMREMGenerator;
  private envScene = new THREE.Scene();
  private env: THREE.WebGLRenderTarget | null = null;
  private envAt = -9;
  private envFor = "";

  private raf = 0;
  private last = 0;
  private clock = 0;
  private started = false;
  private seen = true;
  private slow = 0;
  private measured = 0;
  private grade = 0;
  private w = 0;
  private h = 0;
  private sky: Conditions = FAIR;
  private felt = { cloud: 0.28, fog: 0, gloom: 0, snow: 0 };
  private hour = 12;
  private wantHour: number | null = null;
  private quick = false;
  private sunRead = -1;
  private pointer: { x: number; y: number } | null = null;
  private over = "";
  private said = "";
  private stop: (() => void)[] = [];
  private gone = false;
  /** The hour on the building's sky, for the page's own clock. */
  onHour: ((hour: number) => void) | null = null;

  /** Throws where there is no graphics card to draw it with. */
  constructor(
    private canvas: HTMLCanvasElement,
    private box: HTMLElement,
    private opts: SceneOptions,
  ) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: "high-performance",
      failIfMajorPerformanceCaveat: true,
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const small = Math.min(window.innerWidth, window.innerHeight) < 600;
    this.rig = new Rig(canvas, opts.whole);
    const air = this.air;
    this.tower = new Tower(air, opts.font, opts.words);
    this.harbour = new Harbour(air, small ? 512 : 1024);
    this.blimp = new Blimp(air, opts.font);
    this.gulls = new Gulls(air);
    this.search = new Searchlights(air);
    this.weather = new Weather(air);
    this.show = new Fireworks(air);
    this.scene.fog = new THREE.FogExp2("#000", 0.001);
    this.scene.add(
      makeSky(air),
      this.harbour.root,
      this.tower.root,
      this.crane.root,
      this.blimp.root,
      this.gulls.mesh,
      this.search.root,
      this.weather.root,
      this.show.root,
      this.hemi,
      this.key,
    );
    for (const x of [-16, 16]) {
      const s = new THREE.SpotLight(x < 0 ? "#ffcf8e" : "#8fb8ff", 0, 130, 0.62, 0.9, 1.1);
      s.position.set(x, 0.6, 21);
      s.target.position.set(x * 0.2, 30, 0);
      this.wash.push(s);
      this.scene.add(s, s.target);
    }
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envScene.add(makeSky(air));

    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.5, 0.55, 0.92);
    this.composer.addPass(new RenderPass(this.scene, this.rig.camera));
    this.composer.addPass(new ShaderPass(SOUND));
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.hour = halifaxHours(Date.now());
    this.listen();
    this.fit();
  }

  private listen() {
    const { canvas, box } = this;
    const on = (el: EventTarget, type: string, fn: (e: any) => void) => {
      el.addEventListener(type, fn);
      this.stop.push(() => el.removeEventListener(type, fn));
    };
    on(canvas, "pointermove", (e: PointerEvent) => {
      if (e.pointerType === "mouse") this.pointer = { x: e.clientX, y: e.clientY };
    });
    on(canvas, "pointerleave", () => {
      this.pointer = null;
      this.hoverTo("");
    });
    on(canvas, "click", (e: PointerEvent) => {
      if (this.rig.dragged) return;
      const id = this.under(e.clientX, e.clientY);
      this.opts.onPick(id, e.pointerType !== "mouse" && e.pointerType !== "");
    });
    on(canvas, "webglcontextlost", (e: Event) => {
      e.preventDefault();
      this.rest();
      // Taken away while in use: hand over to the drawing.
      if (!this.gone) this.opts.onLost();
    });
    on(document, "visibilitychange", () => this.wake());
    const ro = new ResizeObserver(() => this.fit());
    ro.observe(box);
    const io = new IntersectionObserver((rows) => {
      this.seen = rows.some((r) => r.isIntersecting);
      this.wake();
    });
    io.observe(box);
    this.stop.push(
      () => ro.disconnect(),
      () => io.disconnect(),
    );
  }

  private under(x: number, y: number): string {
    const r = this.canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(
      new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2),
      this.rig.camera,
    );
    const hits = [...this.tower.hits];
    if (this.blimp.root.visible) hits.push(this.blimp.hit);
    return String(ray.intersectObjects(hits, false)[0]?.object.userData.id || "");
  }

  private hoverTo(id: string) {
    this.over = id;
    this.tower.hover = id;
    this.canvas.style.cursor = id ? "pointer" : "grab";
  }

  /** The keyboard, or a finger, is on this floor. */
  point(id: string) {
    this.pointer = null;
    this.hoverTo(id);
  }

  private fit() {
    const r = this.box.getBoundingClientRect();
    // The page can be zoomed (the Size setting): what counts is pixels drawn.
    const w = Math.round(this.box.clientWidth);
    const h = Math.round(this.box.clientHeight);
    if (w < 40 || h < 40) return;
    const zoomed = r.width / w || 1;
    const sharp = [1.75, 1.25, 1, 0.75][this.grade];
    const dpr = Math.min(sharp, (window.devicePixelRatio || 1) * zoomed);
    this.w = w;
    this.h = h;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(dpr);
    this.air.uPx.value = (h * dpr) / 800;
    this.composer.setSize(w, h);
    this.bloom.enabled = this.grade < 3;
    this.rig.frame(w, h, this.tower.height);
  }

  setFloors(floors: TowerFloor[]) {
    if (!floors.length) return;
    this.tower.setFloors(floors);
    this.crane.stand(this.tower.height, this.tower.height - 8.6);
    this.rig.frame(this.w, this.h, this.tower.height);
    if (this.started) return;
    this.started = true;
    this.tower.raise(this.clock + 0.35);
    this.rig.open(this.clock);
    this.wake();
  }

  setHeadlines(lines: { text: string; href: string }[]) {
    this.blimp.say(lines);
  }
  headline(): string {
    return this.blimp.story();
  }

  setSky(sky: Conditions) {
    this.sky = sky;
    const from = ((sky.windFrom ?? 250) * Math.PI) / 180;
    // North is to the right of the picture, so a north wind blows left.
    const across = -Math.cos(from) * Math.min(1, sky.windKmh / 60);
    this.air.uWind.value.set(
      -Math.cos(from) * (0.004 + sky.windKmh * 0.0005),
      -Math.sin(from) * (0.004 + sky.windKmh * 0.0005),
    );
    this.weather.set(sky.precip, sky.amount, across * 0.5);
    this.weather.thunder = sky.thunder;
    this.harbour.setWind(sky.windKmh);
  }

  /** An hour of today, or null for now. `quick` while a slider is being moved. */
  setHour(hour: number | null, quick = false) {
    this.wantHour = hour;
    this.quick = quick;
  }

  fireworks(seconds = 14) {
    this.show.start(this.clock + 0.2, seconds);
  }

  /** Fly in through a floor's window. */
  enter(id: string): Promise<void> {
    this.tower.entering = id;
    const front = this.tower.frontOf(id);
    const to = front.clone().setZ(front.z - 1);
    return this.rig.fly(to, front.clone().setZ(front.z - 14));
  }
  leave() {
    this.tower.entering = "";
    this.rig.back();
  }
  /** Someone has just walked in somewhere. */
  cheer() {
    this.tower.cheer();
  }

  private light(dt: number) {
    const now = Date.now();
    const real = this.wantHour === null;
    // The clock is read a few times a second; the sun doesn't need more.
    const goal = real ? halifaxHoursNow(now) : (this.wantHour as number);
    let gap = ((((goal - this.hour) % 24) + 36) % 24) - 12;
    if (Math.abs(gap) > 0.004) {
      const step = gap * (1 - Math.exp(-(this.quick ? 14 : 2.1) * dt));
      gap = Math.abs(step) < 0.004 ? gap : step;
      this.hour = (this.hour + gap + 24) % 24;
    }
    this.felt.cloud = damp(this.felt.cloud, this.sky.cloud, 1.6, dt);
    this.felt.fog = damp(this.felt.fog, this.sky.fog, 1.6, dt);
    const { precip, amount, thunder } = this.sky;
    const white = precip === "snow" || precip === "mix";
    this.felt.snow = damp(this.felt.snow, white ? 1 : 0, 0.8, dt);
    this.air.uSnow.value = this.felt.snow;
    const dull = precip === "none" ? 0 : thunder ? 0.62 : white ? 0.08 : 0.12 + amount * 0.2;
    this.felt.gloom = damp(this.felt.gloom, dull, 1.6, dt);
    const { cloud, fog: mist, gloom } = this.felt;
    const stamp = this.hour + cloud * 100 + mist * 1000 + gloom * 10000;
    if (Math.abs(stamp - this.sunRead) < 0.0008) return;
    this.sunRead = stamp;
    this.onHour?.(this.hour);

    const at = atHour(now, this.hour);
    const { light: open, warm } = lightAt(at);
    const light = open * (1 - gloom);
    const air = this.air;
    air.uSun.value.set(...toScene(sunAt(at)));
    air.uMoon.value.set(...toScene(moonAt(at)));
    air.uLight.value = light;
    air.uWarm.value = warm;
    air.uCloud.value = this.felt.cloud;
    const { top, low } = skyTones(light, warm, this.felt.cloud, this.felt.fog);
    air.uTop.value.setRGB(...top, THREE.SRGBColorSpace);
    air.uLow.value.setRGB(...low, THREE.SRGBColorSpace);
    air.uHazeCol.value.copy(air.uLow.value).lerp(air.uTop.value, 0.12);
    air.uHaze.value = 0.0011 + this.felt.fog * 0.005 + (this.sky.precip === "none" ? 0 : 0.0009);
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(air.uHazeCol.value);
    fog.density = air.uHaze.value;

    const sunUp = air.uSun.value.y > -0.03;
    const from = sunUp ? air.uSun.value : air.uMoon.value;
    this.key.position.copy(from).multiplyScalar(200);
    if (sunUp) this.key.color.set("#fff3df").lerp(new THREE.Color("#ff9a55"), warm * 0.85);
    else this.key.color.set("#9db8e8");
    const veiled = 1 - this.felt.cloud * 0.65;
    this.key.intensity = sunUp ? (0.3 + light * 3.2) * veiled : from.y > 0 ? 0.35 * veiled : 0;
    this.hemi.color.copy(air.uTop.value).lerp(new THREE.Color("#fff"), 0.25 * light);
    this.hemi.groundColor.copy(air.uLow.value).multiplyScalar(0.5);
    this.hemi.intensity = 0.7 + light * 1.7;
    const night = 1 - clamp01(light * 1.7);
    this.wash[0].intensity = 420 * night;
    this.wash[1].intensity = 300 * night;
    this.bloom.strength = 0.22 + night * 0.36;
    this.renderer.toneMappingExposure = 1.02 + night * 0.18;
  }

  /** What metal and glass reflect: the sky as it is, read again as it changes. */
  private reflect() {
    const a = this.air;
    const key = `${a.uLight.value.toFixed(2)}|${a.uWarm.value.toFixed(1)}|${a.uCloud.value.toFixed(1)}`;
    if (key === this.envFor || this.clock - this.envAt < 0.3) return;
    this.envFor = key;
    this.envAt = this.clock;
    const next = this.pmrem.fromScene(this.envScene, 0, 1, 1000);
    this.scene.environment = next.texture;
    this.scene.environmentIntensity = 0.9;
    this.env?.dispose();
    this.env = next;
  }

  private wake() {
    if (this.gone || !this.started) return;
    if (document.hidden || !this.seen) return this.rest();
    if (this.raf) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }
  private rest() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private frame = (ms: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const gap = (ms - this.last) / 1000;
    // Beside the news and the chat it is a picture on the wall: half the rate.
    if (!this.opts.whole && gap < 0.03) return;
    this.last = ms;
    const dt = Math.min(0.05, Math.max(0, gap));
    this.clock += dt;
    this.judge(gap);
    this.tick(dt);
    this.composer.render(dt);
  };

  /** Three seconds of a picture that can't keep up, and it is drawn simpler. */
  private judge(gap: number) {
    if (gap > 0.25 || this.clock < 1.5) return;
    this.measured += 1;
    this.slow += gap;
    if (this.slow < 3) return;
    const each = this.slow / this.measured;
    this.slow = this.measured = 0;
    if (each > (this.opts.whole ? 0.026 : 0.045) && this.grade < 3) {
      this.grade += 1;
      this.fit();
    }
  }

  private tick(dt: number) {
    const t = this.clock;
    this.air.uTime.value = t;
    this.light(dt);
    this.reflect();
    if (this.pointer && !this.rig.dragged) this.hoverTo(this.under(this.pointer.x, this.pointer.y));
    const at = this.pointer;
    const said = at && this.over ? `${this.over}|${at.x}|${at.y}` : "";
    if (said !== this.said) {
      this.said = said;
      this.opts.onHover(at ? this.over : "", at?.x || 0, at?.y || 0);
    }
    const high = this.tower.height;
    this.tower.tick(t, dt);
    this.harbour.tick(t, dt, this.hour);
    this.blimp.tick(t, high);
    this.crane.tick(t);
    this.gulls.tick();
    this.search.tick(t, high);
    this.weather.tick(t, dt);
    if (!this.show.on && fireworksNight(Date.now())) this.show.start(t + 4, 9);
    this.show.tick(t, dt, high);
    this.rig.tick(t, dt);
  }

  dispose() {
    this.gone = true;
    this.rest();
    for (const s of this.stop) s();
    this.rig.dispose();
    this.tower.dispose();
    this.harbour.dispose();
    for (const o of [
      this.blimp.root,
      this.crane.root,
      this.gulls.mesh,
      this.search.root,
      this.weather.root,
      this.show.root,
    ])
      o.traverse((x: any) => {
        x.geometry?.dispose?.();
        x.material?.dispose?.();
      });
    this.env?.dispose();
    this.pmrem.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

let readAt = 0;
let read = 0;
/** The hour in Halifax, worked out at most twice a second. */
function halifaxHoursNow(now: number): number {
  if (now - readAt > 500) {
    readAt = now;
    read = halifaxHours(now);
  }
  return read;
}

export { TOP, VACANT };
