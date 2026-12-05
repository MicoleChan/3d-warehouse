'use client';

import * as THREE from 'three';

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Four canonical isometric viewing azimuths matching N/S/E/W rack aisles. */
export const SNAP_AZIMUTHS = [0.58, -0.58, -Math.PI + 0.58, Math.PI - 0.58] as const;

export interface RigState {
  x: number;
  z: number;
  /** azimuth (rad) */
  az: number;
  /** elevation (rad) */
  el: number;
  zoom: number;
}
export interface RigLimits {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
interface SafeArea {
  l: number;
  r: number;
  t: number;
  b: number;
}
interface PointerRecord {
  x: number;
  y: number;
  button: number;
  modified: boolean;
}
interface FlyTween {
  from: RigState;
  to: RigState;
  t: number;
  duration: number;
  resolve: () => void;
}

/**
 * Orthographic isometric rig: pan (left drag / one finger), zoom-to-cursor (wheel / pinch),
 * damping, limits, fly-to tweens, fixed isometric quadrant snapping and a screen-space safe area.
 * Free mouse-drag orbit rotation is disabled so the canvas always stays cleanly oriented.
 */
export class CameraRig {
  /** half frustum height at zoom 1 (world units) */
  readonly baseHalfHeight = 40;
  minZoom: number;
  maxZoom: number;
  state: RigState = { x: 0, z: 0, az: SNAP_AZIMUTHS[0], el: 0.62, zoom: 1 };
  goal: RigState = { ...this.state };
  limits: RigLimits = { x0: -80, x1: 80, z0: -60, z1: 60 };
  enabled = true;
  /** accumulated pointer travel since the last pointerdown (px) — used to tell clicks from drags */
  dragDistance = 0;
  readonly pointers = new Map<number, PointerRecord>();

  private viewportWidth = 1;
  private viewportHeight = 1;
  private safe: SafeArea = { l: 0, r: 0, t: 0, b: 0 };
  private safeGoal: SafeArea = { ...this.safe };
  private tween: FlyTween | null = null;
  private pinch: { dist: number; cx: number; cy: number; angle: number } | null = null;
  private readonly raycaster = new THREE.Raycaster();
  private readonly abort = new AbortController();
  private readonly onActivity?: () => void;

  constructor(
    private readonly camera: THREE.OrthographicCamera,
    private readonly dom: HTMLElement,
    options: { minZoom?: number; maxZoom?: number; onActivity?: () => void } = {},
  ) {
    this.minZoom = options.minZoom ?? 0.5;
    this.maxZoom = options.maxZoom ?? 8;
    this.onActivity = options.onActivity;
    this.bind();
  }

  setSize(width: number, height: number): void {
    const nextWidth = width || 1;
    const nextHeight = height || 1;
    if (nextWidth === this.viewportWidth && nextHeight === this.viewportHeight) return;
    this.viewportWidth = nextWidth;
    this.viewportHeight = nextHeight;
    this.onActivity?.();
  }
  setSafeArea(safe: Partial<SafeArea>, instant = false): void {
    const nextGoal = { ...this.safeGoal, ...safe };
    const goalChanged =
      nextGoal.l !== this.safeGoal.l ||
      nextGoal.r !== this.safeGoal.r ||
      nextGoal.t !== this.safeGoal.t ||
      nextGoal.b !== this.safeGoal.b;
    this.safeGoal = nextGoal;
    let instantChanged = false;
    if (instant) {
      instantChanged =
        this.safe.l !== nextGoal.l ||
        this.safe.r !== nextGoal.r ||
        this.safe.t !== nextGoal.t ||
        this.safe.b !== nextGoal.b;
      this.safe = { ...this.safeGoal };
    }
    if (goalChanged || instantChanged) this.onActivity?.();
  }
  private worldPerPixel(zoom = this.state.zoom): number {
    return (2 * this.baseHalfHeight) / (zoom * this.viewportHeight);
  }
  private directions(az = this.state.az, el = this.state.el) {
    return {
      toCamera: new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)),
      right: new THREE.Vector3(Math.cos(az), 0, -Math.sin(az)),
      forward: new THREE.Vector3(-Math.sin(az), 0, -Math.cos(az)),
    };
  }

  /** Projects world points and returns the rig state that frames them inside the safe area. */
  fit(points: THREE.Vector3[], options: { az?: number; el?: number; pad?: number; maxZoom?: number } = {}): RigState {
    const az = options.az ?? this.goal.az;
    const el = options.el ?? this.goal.el;
    const pad = options.pad ?? 1.08;
    const { toCamera, right } = this.directions(az, el);
    const up = new THREE.Vector3().crossVectors(toCamera, right).normalize();
    let r0 = Infinity;
    let r1 = -Infinity;
    let u0 = Infinity;
    let u1 = -Infinity;
    for (const point of points) {
      const rr = point.dot(right);
      const uu = point.dot(up);
      r0 = Math.min(r0, rr);
      r1 = Math.max(r1, rr);
      u0 = Math.min(u0, uu);
      u1 = Math.max(u1, uu);
    }
    const centre = right.clone().multiplyScalar((r0 + r1) / 2).addScaledVector(up, (u0 + u1) / 2);
    centre.addScaledVector(toCamera, -centre.y / toCamera.y);
    const safeWidth = Math.max(80, this.viewportWidth - this.safeGoal.l - this.safeGoal.r);
    const safeHeight = Math.max(80, this.viewportHeight - this.safeGoal.t - this.safeGoal.b);
    const pixelsPerWorld = this.viewportHeight / (2 * this.baseHalfHeight);
    const zoom = Math.min(safeWidth / ((r1 - r0) * pad * pixelsPerWorld), safeHeight / ((u1 - u0) * pad * pixelsPerWorld));
    return { x: centre.x, z: centre.z, az, el, zoom: THREE.MathUtils.clamp(zoom, this.minZoom, options.maxZoom ?? this.maxZoom) };
  }

  flyTo(goal: Partial<RigState>, duration = 1.1): Promise<void> {
    const to = { ...this.goal, ...goal };
    while (to.az - this.state.az > Math.PI) to.az -= Math.PI * 2;
    while (to.az - this.state.az < -Math.PI) to.az += Math.PI * 2;
    if (duration <= 0) {
      this.state = { ...to };
      this.goal = { ...to };
      this.tween = null;
      this.onActivity?.();
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.tween?.resolve();
      this.tween = { from: { ...this.state }, to, t: 0, duration, resolve };
      this.onActivity?.();
    });
  }

  update(dt: number): { changed: boolean; active: boolean } {
    let changed = false;
    let active = false;
    const safeBlend = 1 - Math.exp(-dt * 6);
    for (const key of ['l', 'r', 't', 'b'] as const) {
      const diff = this.safeGoal[key] - this.safe[key];
      if (Math.abs(diff) > 0.05) {
        this.safe[key] += diff * safeBlend;
        changed = true;
        active = true;
      } else if (this.safe[key] !== this.safeGoal[key]) {
        this.safe[key] = this.safeGoal[key];
        changed = true;
      }
    }
    if (this.tween) {
      const tween = this.tween;
      tween.t += dt / tween.duration;
      const k = easeInOutCubic(Math.min(1, tween.t));
      for (const key of ['x', 'z', 'az', 'el'] as const) this.state[key] = tween.from[key] + (tween.to[key] - tween.from[key]) * k;
      this.state.zoom = Math.exp(Math.log(tween.from.zoom) + (Math.log(tween.to.zoom) - Math.log(tween.from.zoom)) * k);
      this.goal = { ...this.state };
      changed = true;
      if (tween.t >= 1) {
        this.state = { ...tween.to };
        this.goal = { ...tween.to };
        this.tween = null;
        tween.resolve();
      } else {
        active = true;
      }
    } else {
      const blend = 1 - Math.exp(-dt * 14);
      for (const key of ['x', 'z', 'az', 'el', 'zoom'] as const) {
        const diff = this.goal[key] - this.state[key];
        if (Math.abs(diff) > 1e-4) {
          this.state[key] += diff * blend;
          changed = true;
          active = true;
        } else if (this.state[key] !== this.goal[key]) {
          this.state[key] = this.goal[key];
          changed = true;
        }
      }
    }
    this.apply();
    return { changed, active };
  }

  private apply(): void {
    const { state, camera } = this;
    const { toCamera } = this.directions();
    const target = new THREE.Vector3(state.x, 0, state.z);
    camera.position.copy(target).addScaledVector(toCamera, 240);
    camera.up.set(0, 1, 0);
    camera.lookAt(target);
    const aspect = this.viewportWidth / this.viewportHeight;
    const wpp = this.worldPerPixel();
    const offsetX = -((this.safe.l - this.safe.r) / 2) * wpp;
    const offsetY = ((this.safe.t - this.safe.b) / 2) * wpp;
    camera.left = -this.baseHalfHeight * aspect + offsetX;
    camera.right = this.baseHalfHeight * aspect + offsetX;
    camera.top = this.baseHalfHeight + offsetY;
    camera.bottom = -this.baseHalfHeight + offsetY;
    camera.zoom = state.zoom;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  private clampGoal(): void {
    const goal = this.goal;
    goal.zoom = THREE.MathUtils.clamp(goal.zoom, this.minZoom, this.maxZoom);
    goal.el = THREE.MathUtils.clamp(goal.el, 0.42, 1.3);
    goal.x = THREE.MathUtils.clamp(goal.x, this.limits.x0, this.limits.x1);
    goal.z = THREE.MathUtils.clamp(goal.z, this.limits.z0, this.limits.z1);
  }

  /** Ground-plane point under a client coordinate. */
  groundPoint(clientX: number, clientY: number): THREE.Vector3 {
    const rect = this.dom.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const { origin, direction } = this.raycaster.ray;
    const t = -origin.y / direction.y;
    return new THREE.Vector3(origin.x + direction.x * t, 0, origin.z + direction.z * t);
  }

  private interrupt(): void {
    if (this.tween) {
      this.tween.resolve();
      this.tween = null;
      this.goal = { ...this.state };
    }
  }
  pan(dx: number, dy: number): void {
    const { right, forward } = this.directions(this.goal.az, this.goal.el);
    const wpp = this.worldPerPixel(this.goal.zoom);
    this.goal.x += -right.x * dx * wpp + (forward.x * dy * wpp) / Math.sin(this.goal.el);
    this.goal.z += -right.z * dx * wpp + (forward.z * dy * wpp) / Math.sin(this.goal.el);
    this.clampGoal();
    this.onActivity?.();
  }
  zoomBy(factor: number, clientX?: number, clientY?: number): void {
    const before = clientX !== undefined && clientY !== undefined ? this.groundPoint(clientX, clientY) : null;
    const previous = this.goal.zoom;
    this.goal.zoom = THREE.MathUtils.clamp(previous * factor, this.minZoom, this.maxZoom);
    if (before) {
      const k = 1 - previous / this.goal.zoom;
      this.goal.x += (before.x - this.state.x) * k;
      this.goal.z += (before.z - this.state.z) * k;
    }
    this.clampGoal();
    this.onActivity?.();
  }
  rotate(deltaAzimuth: number, deltaElevation = 0): void {
    this.goal.az += deltaAzimuth;
    this.goal.el += deltaElevation;
    this.clampGoal();
    this.onActivity?.();
  }

  private bind(): void {
    const element = this.dom;
    const { signal } = this.abort;
    element.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
    element.addEventListener(
      'wheel',
      (event) => {
        if (!this.enabled) return;
        event.preventDefault();
        this.interrupt();
        const dy = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
        this.zoomBy(Math.exp(-dy * (event.ctrlKey ? 0.01 : 0.0016)), event.clientX, event.clientY);
      },
      { passive: false, signal },
    );
    element.addEventListener(
      'pointerdown',
      (event) => {
        if (!this.enabled) return;
        element.setPointerCapture(event.pointerId);
        this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, button: event.button, modified: event.shiftKey || event.altKey || event.ctrlKey || event.metaKey });
        this.dragDistance = 0;
        if (this.pointers.size === 2) this.pinch = this.measurePinch();
      },
      { signal },
    );
    element.addEventListener(
      'pointermove',
      (event) => {
        const pointer = this.pointers.get(event.pointerId);
        if (!pointer || !this.enabled) return;
        const dx = event.clientX - pointer.x;
        const dy = event.clientY - pointer.y;
        pointer.x = event.clientX;
        pointer.y = event.clientY;
        this.dragDistance += Math.abs(dx) + Math.abs(dy);
        if (this.dragDistance < 4) return;
        this.interrupt();
        if (this.pointers.size === 1) {
          if (pointer.button === 0 && !pointer.modified) this.pan(dx, dy);
        } else if (this.pointers.size === 2 && this.pinch) {
          const now = this.measurePinch();
          const previous = this.pinch;
          this.zoomBy(now.dist / previous.dist, now.cx, now.cy);
          this.pan(now.cx - previous.cx, now.cy - previous.cy);
          this.pinch = now;
        }
      },
      { signal },
    );
    const release = (event: PointerEvent) => {
      this.pointers.delete(event.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
    };
    element.addEventListener('pointerup', release, { signal });
    element.addEventListener('pointercancel', release, { signal });
  }

  private measurePinch() {
    const [a, b] = [...this.pointers.values()];
    return { dist: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, angle: Math.atan2(b.y - a.y, b.x - a.x) };
  }

  dispose(): void {
    this.abort.abort();
    this.tween?.resolve();
    this.tween = null;
    this.pointers.clear();
  }
}
