// Overlays drawn on top of the warehouse: glowing route ribbons, hover/selection boxes (x-ray, always visible),
// the "rack light" beam over a located bin, floor pulses and stop rings.
import * as THREE from 'three';

const RIBBON_VS = `
attribute float aDist; attribute float aSide;
varying float vDist; varying float vSide;
void main() { vDist = aDist; vSide = aSide; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const RIBBON_FS = `
uniform vec3 uColor; uniform float uTime; uniform float uProgress; uniform float uLen; uniform float uOpacity; uniform float uDash; uniform float uHead; uniform float uSpeed;
varying float vDist; varying float vSide;
void main() {
  float reveal = uProgress * uLen;
  if (vDist > reveal) discard;
  float s = abs(vSide);
  float core = 1.0 - smoothstep(0.12, 0.34, s);
  float glow = pow(1.0 - s, 2.2) * 0.5;
  float chev = fract((vDist - uTime * uSpeed) / 2.6 - s * 0.35);
  float flow = 0.62 + 0.38 * smoothstep(0.55, 0.9, chev) * (1.0 - smoothstep(0.9, 1.0, chev));
  float dash = uDash > 0.5 ? step(0.45, fract(vDist / 1.4)) : 1.0;
  float head = uHead * exp(-max(0.0, reveal - vDist) * 0.55) * (1.0 - s);
  float a = ((core * flow + glow) * dash * uOpacity + head) ;
  vec3 c = mix(uColor, vec3(1.0), core * 0.12 + head * 0.25);
  gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
}`;

function chaikin(pts, iters = 2) {
  let p = pts;
  for (let k = 0; k < iters; k++) {
    if (p.length < 3) return p;
    const out = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1];
      out.push({ x: a.x * 0.75 + b.x * 0.25, z: a.z * 0.75 + b.z * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, z: a.z * 0.25 + b.z * 0.75 });
    }
    out.push(p[p.length - 1]);
    p = out;
  }
  return p;
}
function dedupe(pts) {
  const out = [];
  for (const p of pts) { const l = out[out.length - 1]; if (!l || Math.hypot(l.x - p.x, l.z - p.z) > 0.05) out.push(p); }
  return out;
}

export class Ribbon {
  constructor(pts, { color = '#2f7cf6', width = 0.9, y = 0.06, dash = false, opacity = 1, speed = 5, smooth = 2 } = {}) {
    const p = chaikin(dedupe(pts), smooth);
    this.pts = p;
    const pos = [], dist = [], side = [], idx = [];
    let acc = 0;
    this.cum = [0];
    for (let i = 0; i < p.length; i++) {
      if (i > 0) { acc += Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z); this.cum.push(acc); }
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)];
      let dx = b.x - a.x, dz = b.z - a.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      const nx = -dz, nz = dx;
      pos.push(p[i].x + nx * width, y, p[i].z + nz * width, p[i].x - nx * width, y, p[i].z - nz * width);
      dist.push(acc, acc); side.push(1, -1);
      if (i > 0) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    }
    this.len = acc;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aDist', new THREE.Float32BufferAttribute(dist, 1));
    g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1));
    g.setIndex(idx);
    this.u = {
      uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uProgress: { value: 1 }, uLen: { value: acc },
      uOpacity: { value: opacity }, uDash: { value: dash ? 1 : 0 }, uHead: { value: 0 }, uSpeed: { value: speed },
    };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: RIBBON_VS, fragmentShader: RIBBON_FS, uniforms: this.u, transparent: true, depthWrite: false, depthTest: false, blending: THREE.NormalBlending, side: THREE.DoubleSide }));
    this.mesh.renderOrder = 20;
    this.mesh.frustumCulled = false;
  }
  at(d) {
    const p = this.pts, c = this.cum;
    if (d <= 0) return { x: p[0].x, z: p[0].z, yaw: 0 };
    for (let i = 1; i < p.length; i++) {
      if (c[i] >= d) {
        const t = (d - c[i - 1]) / Math.max(1e-6, c[i] - c[i - 1]);
        return { x: p[i - 1].x + (p[i].x - p[i - 1].x) * t, z: p[i - 1].z + (p[i].z - p[i - 1].z) * t, yaw: Math.atan2(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z) };
      }
    }
    const l = p[p.length - 1]; return { x: l.x, z: l.z, yaw: 0 };
  }
  // distance along the ribbon closest to a point, searching forward from `from`
  project(x, z, from = 0) {
    let best = from, bd = Infinity;
    for (let i = 0; i < this.pts.length; i++) {
      if (this.cum[i] < from - 0.01) continue;
      const d = Math.hypot(this.pts[i].x - x, this.pts[i].z - z);
      if (d < bd - 0.3) { bd = d; best = this.cum[i]; }
    }
    return best;
  }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

const BEAM_FS = `
uniform vec3 uColor; uniform float uTime; uniform float uOpacity; varying vec2 vUv;
void main() {
  float edge = 1.0 - abs(vUv.x - 0.5) * 2.0;
  float fall = pow(1.0 - vUv.y, 1.6);
  float shimmer = 0.85 + 0.15 * sin(vUv.y * 40.0 - uTime * 6.0);
  float a = pow(edge, 1.8) * fall * shimmer * uOpacity;
  gl_FragColor = vec4(mix(uColor, vec3(1.0), pow(edge, 6.0) * 0.25), a * 0.7);
}`;
const BEAM_VS = `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

export class Fx {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group(); scene.add(this.group);
    const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
    const mk = (color, opacity) => { const l = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false })); l.renderOrder = 30; l.visible = false; this.group.add(l); return l; };
    this.hover = mk('#1d4ed8', 0.85);
    this.sel = mk('#2f7cf6', 1);
    const fillGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    this.selFill = new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial({ color: '#2f7cf6', transparent: true, opacity: 0.25, depthTest: false, depthWrite: false, blending: THREE.NormalBlending }));
    this.selFill.renderOrder = 29; this.selFill.visible = false; this.group.add(this.selFill);
    this.hoverFill = new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial({ color: '#3b82f6', transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.NormalBlending }));
    this.hoverFill.renderOrder = 28; this.hoverFill.visible = false; this.group.add(this.hoverFill);
    // rack-light beam: two crossed planes
    this.beamU = { uColor: { value: new THREE.Color('#2f7cf6') }, uTime: { value: 0 }, uOpacity: { value: 0 } };
    const bm = new THREE.ShaderMaterial({ vertexShader: BEAM_VS, fragmentShader: BEAM_FS, uniforms: this.beamU, transparent: true, depthWrite: false, blending: THREE.NormalBlending, side: THREE.DoubleSide });
    const bg = new THREE.PlaneGeometry(1.6, 26).translate(0, 13, 0);
    this.beam = new THREE.Group();
    const b1 = new THREE.Mesh(bg, bm), b2 = new THREE.Mesh(bg, bm); b2.rotation.y = Math.PI / 2;
    this.beam.add(b1, b2); this.beam.visible = false; this.beam.renderOrder = 25; this.group.add(this.beam);
    // pulses (rings on the floor)
    this.ringGeo = new THREE.RingGeometry(0.8, 1, 48).rotateX(-Math.PI / 2);
    this.pulses = [];
    this.ribbons = new Set();
    this.stops = [];
    this.t = 0;
  }
  box(obj, b, pad = 0.08) {
    obj.position.set(b.x, b.y - 0.02, b.z);
    obj.scale.set(b.d + 0.1 + pad, b.slotH - 0.12 + pad, b.w + 0.1 + pad);
  }
  setHover(b) {
    this.hover.visible = this.hoverFill.visible = !!b;
    if (b) { this.box(this.hover, b); this.box(this.hoverFill, b); }
  }
  select(b, beam = true) {
    this.sel.visible = this.selFill.visible = !!b;
    this.selBin = b;
    if (b) { this.box(this.sel, b, 0.14); this.box(this.selFill, b, 0.14); }
    this.beam.visible = !!b && beam;
    if (b && beam) { this.beam.position.set(b.x, b.y + 0.3, b.z); this.beamU.uOpacity.value = 0; this.beamT = 0; }
  }
  pulse(x, z, { color = '#2f7cf6', size = 6, dur = 1.6, y = 0.05, delay = 0, repeat = 1 } = {}) {
    for (let k = 0; k < repeat; k++) {
      const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: THREE.NormalBlending }));
      m.position.set(x, y, z); m.renderOrder = 22; m.scale.setScalar(0.01);
      this.group.add(m);
      this.pulses.push({ m, t: -(delay + k * dur * 0.45), dur, size });
    }
  }
  addRibbon(r) { this.ribbons.add(r); this.group.add(r.mesh); return r; }
  removeRibbon(r) { if (!r) return; this.ribbons.delete(r); this.group.remove(r.mesh); r.dispose(); }
  clearRibbons() { for (const r of [...this.ribbons]) this.removeRibbon(r); }
  setStops(list) {
    for (const s of this.stops) this.group.remove(s);
    this.stops = list.map((p) => {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.85, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: p.color || '#2f7cf6', transparent: true, opacity: 0.9, depthTest: false, depthWrite: false, blending: THREE.NormalBlending }));
      m.position.set(p.x, 0.07, p.z); m.renderOrder = 23; this.group.add(m); return m;
    });
  }
  update(dt) {
    this.t += dt;
    for (const r of this.ribbons) r.u.uTime.value = this.t;
    this.beamU.uTime.value = this.t;
    if (this.beam.visible) { this.beamT = (this.beamT || 0) + dt; this.beamU.uOpacity.value = Math.min(1, this.beamT * 1.5) * (0.75 + 0.25 * Math.sin(this.t * 3)); }
    if (this.sel.visible) { const k = 0.55 + 0.45 * Math.sin(this.t * 4.2); this.sel.material.opacity = 0.6 + 0.4 * k; this.selFill.material.opacity = 0.12 + 0.2 * k; }
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const p = this.pulses[i]; p.t += dt;
      if (p.t < 0) continue;
      const u = p.t / p.dur;
      if (u >= 1) { this.group.remove(p.m); p.m.material.dispose(); this.pulses.splice(i, 1); continue; }
      p.m.scale.setScalar(0.2 + p.size * (1 - Math.pow(1 - u, 3)));
      p.m.material.opacity = (1 - u) * 0.9;
    }
    for (const s of this.stops) s.rotation.y += dt * 0.6;
  }
}
