// The camera: it drifts by itself, turns under a drag, comes closer on the
// wheel or a pinch, sweeps in when the building opens, and flies in through a
// floor's window when someone goes there.

import * as THREE from "three";
import { clamp01, damp, ease } from "./kit";

type Flight = {
  from: THREE.Vector3;
  to: THREE.Vector3;
  at: THREE.Vector3;
  t: number;
  done: () => void;
};

export class Rig {
  readonly camera = new THREE.PerspectiveCamera(30, 1, 1, 2200);
  private az = 0.3;
  private el = 0.07;
  private zoom = 1;
  private want = { az: 0.3, el: 0.07, zoom: 1 };
  private point = new THREE.Vector2();
  private lean = new THREE.Vector2();
  private look = new THREE.Vector3();
  private held = 0;
  private flight: Flight | null = null;
  private opened = -1;
  private height = 40;
  private span = 60;
  private drag: { x: number; y: number; moved: number } | null = null;
  private fingers = new Map<number, { x: number; y: number }>();
  private pinch = 0;
  private stop: (() => void)[] = [];
  /** A press that was really a drag isn't a press. */
  dragged = false;

  constructor(el: HTMLElement, wheel: boolean) {
    const on = <K extends keyof HTMLElementEventMap>(
      type: K,
      fn: (e: HTMLElementEventMap[K]) => void,
      opts?: AddEventListenerOptions,
    ) => {
      el.addEventListener(type, fn as EventListener, opts);
      this.stop.push(() => el.removeEventListener(type, fn as EventListener));
    };
    on("pointerdown", (e) => {
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.drag = { x: e.clientX, y: e.clientY, moved: 0 };
      this.dragged = false;
      this.pinch = 0;
    });
    on("pointermove", (e) => {
      const box = el.getBoundingClientRect();
      if (e.pointerType === "mouse")
        this.point.set(
          ((e.clientX - box.left) / box.width) * 2 - 1,
          ((e.clientY - box.top) / box.height) * 2 - 1,
        );
      if (!this.fingers.has(e.pointerId)) return;
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.fingers.size === 2) {
        const [a, b] = [...this.fingers.values()];
        const apart = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinch) this.closer(this.pinch / apart);
        this.pinch = apart;
        this.dragged = true;
        return;
      }
      const d = this.drag;
      if (!d) return;
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      d.moved += Math.abs(dx) + Math.abs(dy);
      d.x = e.clientX;
      d.y = e.clientY;
      if (d.moved < 6) return;
      if (!this.dragged) {
        this.dragged = true;
        try {
          el.setPointerCapture(e.pointerId);
        } catch {}
      }
      this.held = 7;
      this.want.az = Math.max(-1.25, Math.min(1.25, this.want.az - dx * 0.0052));
      this.want.el = Math.max(-0.015, Math.min(0.62, this.want.el + dy * 0.0034));
    });
    const up = (e: PointerEvent) => {
      this.fingers.delete(e.pointerId);
      this.drag = null;
      this.pinch = 0;
    };
    on("pointerup", up);
    on("pointercancel", up);
    on("pointerleave", () => this.point.set(0, 0));
    if (wheel)
      on(
        "wheel",
        (e) => {
          e.preventDefault();
          this.closer(Math.exp(Math.sign(e.deltaY) * Math.min(80, Math.abs(e.deltaY)) * 0.0016));
        },
        { passive: false },
      );
  }

  private closer(by: number) {
    this.want.zoom = Math.max(0.34, Math.min(1.5, this.want.zoom * by));
    this.held = 7;
  }

  /** Fit the tower in the frame, whatever shape the frame is. */
  frame(w: number, h: number, height: number) {
    this.height = height;
    this.camera.aspect = w / Math.max(1, h);
    this.span = Math.max(height + 32, 38 / this.camera.aspect);
    this.camera.updateProjectionMatrix();
  }

  open(t: number) {
    this.opened = t;
  }

  /** Fly to a place and through it. */
  fly(to: THREE.Vector3, at: THREE.Vector3): Promise<void> {
    return new Promise((done) => {
      this.flight = { from: this.camera.position.clone(), to, at, t: 0, done };
    });
  }
  /** Back outside: it didn't let them in. */
  back() {
    this.flight = null;
    this.held = 0;
  }

  tick(t: number, dt: number) {
    const cam = this.camera;
    this.held = Math.max(0, this.held - dt);
    if (!this.held && !this.drag) {
      this.want.az = damp(this.want.az, 0.17 + Math.sin(t * 0.09) * 0.27, 0.35, dt);
      this.want.el = damp(this.want.el, 0.075 + Math.sin(t * 0.061) * 0.035, 0.35, dt);
    }
    this.az = damp(this.az, this.want.az, 5, dt);
    this.el = damp(this.el, this.want.el, 5, dt);
    this.zoom = damp(this.zoom, this.want.zoom, 5, dt);
    this.lean.x = damp(this.lean.x, this.point.x * 0.05, 3, dt);
    this.lean.y = damp(this.lean.y, this.point.y * 0.025, 3, dt);

    const inT = this.opened < 0 ? 1 : ease((t - this.opened) / 3.1);
    const az = this.az + this.lean.x - (1 - inT) * 0.95;
    const el = Math.max(-0.02, this.el + this.lean.y + (1 - inT) * 0.42);
    const far =
      (this.span / 2 / Math.tan((cam.fov * Math.PI) / 360)) * this.zoom * (1 + (1 - inT) * 0.75);
    // Close in, look where the pointer is up the tower; far out, at all of it.
    const near = clamp01((1 - this.zoom) / 0.6);
    const mid = this.height * (0.5 - this.point.y * 0.36 * near) - 1.2 * (1 - near);
    this.look.set(0, damp(this.look.y || mid, mid, 6, dt), 0);
    const flat = Math.cos(el) * far;
    const free = new THREE.Vector3(
      Math.sin(az) * flat,
      Math.max(1.2, this.look.y + Math.sin(el) * far),
      Math.cos(az) * flat,
    );
    if (!this.flight) {
      cam.position.copy(free);
      cam.lookAt(this.look);
      return;
    }
    const f = this.flight;
    f.t += dt / 1.35;
    const k = f.t >= 1 ? 1 : ease(f.t) ** 1.25;
    cam.position.lerpVectors(f.from, f.to, k);
    cam.lookAt(new THREE.Vector3().lerpVectors(this.look, f.at, ease(f.t * 1.6)));
    if (f.t >= 1) {
      const done = f.done;
      f.done = () => {};
      done();
    }
  }

  dispose() {
    for (const s of this.stop) s();
  }
}
