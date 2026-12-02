// Orthographic "isometric" rig: pan (left drag / one finger), orbit (right drag / two-finger twist),
// zoom to cursor (wheel / pinch), inertia-free damping, limits, cinematic fly-to tweens and a
// screen-space safe area so the focus point sits in the part of the screen not covered by panels.
import * as THREE from 'three';

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const LIM = { x0: -62, x1: 62, z0: -46, z1: 66 };

export class Rig {
  constructor(camera, dom, opts = {}) {
    this.cam = camera; this.dom = dom;
    this.H0 = 55; // half frustum height at zoom 1 (world units)
    this.minZoom = opts.minZoom || 0.6; this.maxZoom = opts.maxZoom || 7;
    this.s = { x: 0, z: 4, az: 0.72, el: 0.66, zoom: 1 };
    this.g = { ...this.s };
    this.safe = { l: 0, r: 0, t: 0, b: 0 };
    this.safeGoal = { ...this.safe };
    this.tween = null;
    this.enabled = true;
    this.onInteract = null;
    this.pointers = new Map();
    this.ray = new THREE.Raycaster();
    this._bind();
  }
  // Cached (set by the world's ResizeObserver) — reading clientWidth every frame would force layout.
  get w() { return this._w || (this._w = this.dom.clientWidth || 1); }
  get h() { return this._h || (this._h = this.dom.clientHeight || 1); }
  setSize(w, h) { this._w = w || 1; this._h = h || 1; }
  wpp(zoom = this.s.zoom) { return (2 * this.H0) / (zoom * this.h); }
  dirs(az = this.s.az, el = this.s.el) {
    return {
      d: new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)),
      right: new THREE.Vector3(Math.cos(az), 0, -Math.sin(az)),
      fwd: new THREE.Vector3(-Math.sin(az), 0, -Math.cos(az)),
    };
  }
  setSafe(safe, instant = false) { this.safeGoal = { ...this.safeGoal, ...safe }; if (instant) this.safe = { ...this.safeGoal }; }
  // project world bounds → zoom + target that frames them inside the safe area
  fit(points, { az = this.g.az, el = this.g.el, pad = 1.08, maxZoom = this.maxZoom } = {}) {
    const { d, right } = this.dirs(az, el);
    const up = new THREE.Vector3().crossVectors(d, right).normalize(); // screen up
    let r0 = Infinity, r1 = -Infinity, u0 = Infinity, u1 = -Infinity;
    const c = new THREE.Vector3();
    for (const p of points) {
      const rr = p.x * right.x + p.y * right.y + p.z * right.z;
      const uu = p.x * up.x + p.y * up.y + p.z * up.z;
      r0 = Math.min(r0, rr); r1 = Math.max(r1, rr); u0 = Math.min(u0, uu); u1 = Math.max(u1, uu);
    }
    c.copy(right).multiplyScalar((r0 + r1) / 2).addScaledVector(up, (u0 + u1) / 2);
    // slide along the view direction onto the ground plane
    c.addScaledVector(d, -c.y / d.y);
    const S = this.safeGoal;
    const sw = Math.max(80, this.w - S.l - S.r), sh = Math.max(80, this.h - S.t - S.b);
    const pxPerWorld1 = this.h / (2 * this.H0);
    const zoom = Math.min(sw / ((r1 - r0) * pad * pxPerWorld1), sh / ((u1 - u0) * pad * pxPerWorld1));
    return { x: c.x, z: c.z, az, el, zoom: THREE.MathUtils.clamp(zoom, this.minZoom, maxZoom) };
  }
  flyTo(goal, dur = 1.3) {
    const to = { ...this.g, ...goal };
    // shortest way round for azimuth
    while (to.az - this.s.az > Math.PI) to.az -= Math.PI * 2;
    while (to.az - this.s.az < -Math.PI) to.az += Math.PI * 2;
    if (dur <= 0) { this.s = { ...to }; this.g = { ...to }; this.tween = null; return Promise.resolve(); }
    return new Promise((res) => { this.tween = { from: { ...this.s }, to, t: 0, dur, res }; });
  }
  jump(goal) { return this.flyTo(goal, 0); }
  update(dt) {
    const ks = 1 - Math.exp(-dt * 6);
    for (const k of ['l', 'r', 't', 'b']) this.safe[k] += (this.safeGoal[k] - this.safe[k]) * ks;
    if (this.tween) {
      const tw = this.tween; tw.t += dt / tw.dur;
      const k = ease(Math.min(1, tw.t));
      for (const key of ['x', 'z', 'az', 'el']) this.s[key] = tw.from[key] + (tw.to[key] - tw.from[key]) * k;
      // zoom interpolates in log space so it feels linear
      this.s.zoom = Math.exp(Math.log(tw.from.zoom) + (Math.log(tw.to.zoom) - Math.log(tw.from.zoom)) * k);
      this.g = { ...this.s };
      if (tw.t >= 1) { this.tween = null; tw.res(); }
    } else {
      const a = 1 - Math.exp(-dt * 14);
      for (const key of ['x', 'z', 'az', 'el', 'zoom']) this.s[key] += (this.g[key] - this.s[key]) * a;
    }
    this.apply();
  }
  apply() {
    const { s, cam } = this;
    const { d } = this.dirs();
    const target = new THREE.Vector3(s.x, 0, s.z);
    cam.position.copy(target).addScaledVector(d, 240);
    cam.up.set(0, 1, 0);
    cam.lookAt(target);
    const aspect = this.w / this.h;
    const wpp = this.wpp();
    const ox = -((this.safe.l - this.safe.r) / 2) * wpp;
    const oy = ((this.safe.t - this.safe.b) / 2) * wpp;
    // three divides only the half-extent by zoom, so the centre offset is in world units at current zoom
    cam.left = -this.H0 * aspect + ox; cam.right = this.H0 * aspect + ox;
    cam.top = this.H0 + oy; cam.bottom = -this.H0 + oy;
    cam.zoom = s.zoom;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }
  clampGoal() {
    const g = this.g;
    g.zoom = THREE.MathUtils.clamp(g.zoom, this.minZoom, this.maxZoom);
    g.el = THREE.MathUtils.clamp(g.el, 0.42, 1.3);
    g.x = THREE.MathUtils.clamp(g.x, LIM.x0, LIM.x1); g.z = THREE.MathUtils.clamp(g.z, LIM.z0, LIM.z1);
  }
  ground(clientX, clientY) {
    const r = this.dom.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.cam);
    const o = this.ray.ray.origin, dv = this.ray.ray.direction;
    const t = -o.y / dv.y;
    return new THREE.Vector3(o.x + dv.x * t, 0, o.z + dv.z * t);
  }
  interrupt() {
    if (this.tween) { this.tween.res(); this.tween = null; this.g = { ...this.s }; }
    if (this.onInteract) this.onInteract();
  }
  pan(dx, dy) {
    const { right, fwd } = this.dirs(this.g.az, this.g.el);
    const wpp = this.wpp(this.g.zoom);
    this.g.x += -right.x * dx * wpp + fwd.x * dy * wpp / Math.sin(this.g.el);
    this.g.z += -right.z * dx * wpp + fwd.z * dy * wpp / Math.sin(this.g.el);
    this.clampGoal();
  }
  zoomAt(factor, clientX, clientY) {
    const before = clientX != null ? this.ground(clientX, clientY) : null;
    const z0 = this.g.zoom;
    this.g.zoom = THREE.MathUtils.clamp(z0 * factor, this.minZoom, this.maxZoom);
    if (before) {
      const k = 1 - z0 / this.g.zoom;
      this.g.x += (before.x - this.s.x) * k; this.g.z += (before.z - this.s.z) * k;
    }
    this.clampGoal();
  }
  rotate(dAz, dEl = 0) { this.g.az += dAz; this.g.el += dEl; this.clampGoal(); }
  _bind() {
    const el = this.dom;
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('wheel', (e) => {
      if (!this.enabled) return;
      e.preventDefault(); this.interrupt();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      if (e.ctrlKey) this.zoomAt(Math.exp(-dy * 0.01), e.clientX, e.clientY); // trackpad pinch
      else this.zoomAt(Math.exp(-dy * 0.0016), e.clientX, e.clientY);
    }, { passive: false });
    el.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      el.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, btn: e.button, mod: e.shiftKey || e.altKey || e.ctrlKey || e.metaKey });
      this.moved = 0;
      if (this.pointers.size === 2) this._pinch = this._pinchState();
    });
    el.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p || !this.enabled) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      this.moved += Math.abs(dx) + Math.abs(dy);
      if (this.moved < 4) return;
      this.interrupt();
      if (this.pointers.size === 1) {
        if (p.btn === 2 || p.btn === 1 || p.mod) this.rotate(-dx * 0.006, dy * 0.004);
        else this.pan(dx, dy);
      } else if (this.pointers.size === 2 && this._pinch) {
        const now = this._pinchState(), prev = this._pinch;
        this.zoomAt(now.dist / prev.dist, now.cx, now.cy);
        this.pan(now.cx - prev.cx, now.cy - prev.cy);
        let da = now.ang - prev.ang; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
        this.rotate(da, 0);
        this._pinch = now;
      }
    });
    const up = (e) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this._pinch = null;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }
  _pinchState() {
    const [a, b] = [...this.pointers.values()];
    return { dist: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, ang: Math.atan2(b.y - a.y, b.x - a.x) };
  }
}
