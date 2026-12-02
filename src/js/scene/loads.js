// Pallet loads as one InstancedMesh (one instance per bin). A patched MeshStandardMaterial draws the pallet,
// carton seams, contact darkening, the intro "lights on" reveal, dimming and heat glow — no textures.
import * as THREE from 'three';
import { BINS, DOORS } from '../core/layout.js';
import { store, fill } from '../core/store.js';
import { stockRgb, heatRgb, CLEARANCE_HEX } from './palette.js';
const CLEARANCE = new THREE.Color(CLEARANCE_HEX);
const setS = (c, rgb) => c.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
import { rng } from '../core/rng.js';

const VERT_HEAD = `#include <common>
attribute float aDelay; attribute float aDim; attribute float aGlow;
uniform float uReveal;
varying vec3 vBox; varying vec3 vN; varying float vDim; varying float vGlow; varying float vRev;`;
const VERT_BODY = `#include <begin_vertex>
#ifdef USE_INSTANCING
vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
#else
vec3 sc = vec3(1.0);
#endif
vBox = position * sc; vN = normal;
float rv = clamp((uReveal - aDelay) / 0.16, 0.0, 1.0);
vRev = rv; vDim = aDim; vGlow = aGlow;
transformed.y *= mix(0.03, 1.0, smoothstep(0.0, 1.0, rv));`;
const FRAG_HEAD = `#include <common>
varying vec3 vBox; varying vec3 vN; varying float vDim; varying float vGlow; varying float vRev;`;
const FRAG_COLOR = `#include <color_fragment>
{
  vec3 an = abs(vN);
  float isTop = step(0.5, an.y);
  vec2 fc = an.x > 0.5 ? vBox.zy : (an.z > 0.5 ? vBox.xy : vBox.xz);
  if (vBox.y < 0.14 && isTop < 0.5) {
    float slat = step(0.45, fract(fc.x / 0.34 + 0.2)) * step(0.03, vBox.y) * step(vBox.y, 0.115);
    diffuseColor.rgb = mix(vec3(0.46, 0.38, 0.28), vec3(0.8, 0.69, 0.52), 1.0 - slat);
  } else {
    vec2 cs = isTop > 0.5 ? vec2(0.41, 0.41) : vec2(0.41, 0.31);
    vec2 q = fc - (isTop > 0.5 ? vec2(0.0) : vec2(0.0, 0.14));
    vec2 gd = abs(fract(q / cs + 0.5) - 0.5) * cs;
    vec2 fw = max(fwidth(q), vec2(1e-4));
    float ln = 1.0 - min(1.0, min(gd.x / fw.x, gd.y / fw.y) * 0.8);
    float fade = 1.0 - smoothstep(0.035, 0.085, max(fw.x, fw.y));
    diffuseColor.rgb *= 1.0 - 0.22 * ln * fade;
    float seam = 1.0 - smoothstep(0.015, 0.05, abs(vBox.z));
    diffuseColor.rgb *= 1.0 - 0.3 * seam * (1.0 - step(0.5, an.z));
    float ao = mix(0.76, 1.0, smoothstep(0.14, 0.8, vBox.y));
    diffuseColor.rgb *= isTop > 0.5 ? 1.04 : ao;
  }
  float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.88, 0.95) + vec3(lum * 0.08), vDim);
  diffuseColor.rgb = mix(vec3(0.95, 0.97, 1.0), diffuseColor.rgb, vRev);
}`;
const FRAG_EMIT = `#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * vGlow * (1.0 - vDim) + vec3(0.45, 0.65, 1.0) * vRev * (1.0 - vRev) * 1.4;`;

export function loadMaterial(uniforms) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uReveal = uniforms.uReveal;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', VERT_HEAD).replace('#include <begin_vertex>', VERT_BODY);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', FRAG_HEAD).replace('#include <color_fragment>', FRAG_COLOR).replace('#include <emissivemap_fragment>', FRAG_EMIT);
  };
  mat.customProgramCacheKey = () => 'rl-load';
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (sh) => {
    sh.uniforms.uReveal = uniforms.uReveal;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute float aDelay; uniform float uReveal;`).replace('#include <begin_vertex>', `#include <begin_vertex>
float rv = clamp((uReveal - aDelay) / 0.16, 0.0, 1.0);
transformed.y *= mix(0.03, 1.0, smoothstep(0.0, 1.0, rv));`);
  };
  depth.customProgramCacheKey = () => 'rl-load-depth';
  return { mat, depth };
}

function boxGeo(n) {
  const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0);
  for (const k of ['aDelay', 'aDim', 'aGlow']) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n), 1));
  return g;
}

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
const HID = 1e-4;

export class Loads {
  constructor(scene, uniforms) {
    const n = BINS.length;
    this.n = n;
    const { mat, depth } = loadMaterial(uniforms);
    this.mat = mat;
    this.mesh = new THREE.InstancedMesh(boxGeo(n), mat, n);
    this.mesh.customDepthMaterial = depth;
    this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.h = new Float32Array(n); this.hGoal = new Float32Array(n);
    this.col = new Float32Array(n * 3); this.colGoal = new Float32Array(n * 3);
    this.dim = this.mesh.geometry.attributes.aDim; this.dimGoal = new Float32Array(n);
    this.glow = this.mesh.geometry.attributes.aGlow; this.glowBase = new Float32Array(n); this.flash = new Float32Array(n);
    this.heat = false;
    this.animating = true;
    // intro wave: from the docks (front-left) toward the back, bay by bay
    const dl = this.mesh.geometry.attributes.aDelay;
    for (const b of BINS) {
      const u = (b.x + 39) / 78, v = (31 - b.z) / 57;
      dl.setX(b.i, 0.05 + 0.72 * (0.42 * u + 0.58 * v) + b.level * 0.012 + ((b.i * 17) % 7) * 0.004);
    }
    this.refresh(null, true);
    scene.add(this.mesh);
    this.staging = this._staging(scene, mat, depth);
  }
  heatOf(b) {
    const s = store.binSku[b.i];
    if (s < 0) return 0;
    const sku = store.skus[s];
    if (sku.pick !== b.i) return 0.06;
    return Math.min(1, Math.log1p(sku.lines) / Math.log1p(38));
  }
  target(b, c = new THREE.Color()) {
    const s = store.binSku[b.i];
    if (s < 0) return { h: 0, c, g: 0 };
    const f = fill(b.i);
    const h = 0.14 + Math.max(0.05, f) * b.maxH;
    let g = 0;
    if (this.heat) { const hv = this.heatOf(b); setS(c, heatRgb(hv)); g = hv * hv * 0.75; }
    else if (store.binTag[b.i] === 1) { c.copy(CLEARANCE); g = 0.12; }
    else { setS(c, stockRgb(f)); g = f < 0.12 ? 0.45 : 0; }
    return { h, c, g };
  }
  refresh(list, instant = false) {
    const c = new THREE.Color();
    const idx = list || BINS.map((b) => b.i);
    for (const i of idx) {
      const t = this.target(BINS[i], c);
      this.hGoal[i] = t.h; this.glowBase[i] = t.g;
      this.colGoal[i * 3] = t.c.r; this.colGoal[i * 3 + 1] = t.c.g; this.colGoal[i * 3 + 2] = t.c.b;
      if (instant) { this.h[i] = t.h; this.col[i * 3] = t.c.r; this.col[i * 3 + 1] = t.c.g; this.col[i * 3 + 2] = t.c.b; }
      else if (list) this.flash[i] = 1.2;
    }
    this.animating = true;
    if (instant) this._write(true);
  }
  setHeat(on) { this.heat = on; this.refresh(null); }
  setDim(fn) { for (let i = 0; i < this.n; i++) this.dimGoal[i] = fn ? (fn(i) ? 0 : 0.86) : 0; this.animating = true; }
  update(dt) {
    if (!this.animating) return false;
    const k = 1 - Math.exp(-dt * 7), kc = 1 - Math.exp(-dt * 5);
    let busy = false, shape = false;
    for (let i = 0; i < this.n; i++) {
      const dh = this.hGoal[i] - this.h[i];
      if (Math.abs(dh) > 1e-3) { this.h[i] += dh * k; busy = true; shape = true; } else if (dh !== 0) { this.h[i] = this.hGoal[i]; shape = true; }
      for (let j = 0; j < 3; j++) { const d = this.colGoal[i * 3 + j] - this.col[i * 3 + j]; if (Math.abs(d) > 1e-3) { this.col[i * 3 + j] += d * kc; busy = true; } else this.col[i * 3 + j] = this.colGoal[i * 3 + j]; }
      const dd = this.dimGoal[i] - this.dim.array[i];
      if (Math.abs(dd) > 1e-3) { this.dim.array[i] += dd * kc; busy = true; } else this.dim.array[i] = this.dimGoal[i];
      if (this.flash[i] > 0) { this.flash[i] = Math.max(0, this.flash[i] - dt * 0.9); busy = true; }
      this.glow.array[i] = this.glowBase[i] + this.flash[i] * this.flash[i];
    }
    this._write(shape);
    this.animating = busy;
    return shape;
  }
  _write(shape) {
    if (shape) {
      for (const b of BINS) {
        const h = this.h[b.i];
        p.set(b.x, b.y, b.z);
        if (h < 0.02) s.set(HID, HID, HID); else s.set(b.d, h, b.w);
        m4.compose(p, q, s); this.mesh.setMatrixAt(b.i, m4);
      }
      this.mesh.instanceMatrix.needsUpdate = true;
    }
    const c = new THREE.Color();
    for (let i = 0; i < this.n; i++) { c.setRGB(this.col[i * 3], this.col[i * 3 + 1], this.col[i * 3 + 2]); this.mesh.setColorAt(i, c); }
    this.mesh.instanceColor.needsUpdate = true;
    this.dim.needsUpdate = true; this.glow.needsUpdate = true;
  }
  _staging(scene, mat, depth) {
    const r = rng('staging');
    const spots = [];
    for (const d of DOORS) for (const side of [-1, 1]) {
      const n = r.int(2, 6);
      for (let k = 0; k < n; k++) spots.push({ x: d.x + side * 1.25, z: 26 - k * 1.5, h: r.range(0.8, 1.55), inb: d.type === 'in' });
    }
    const mesh = new THREE.InstancedMesh(boxGeo(spots.length), mat, spots.length);
    mesh.customDepthMaterial = depth;
    const c = new THREE.Color();
    spots.forEach((sp, i) => {
      p.set(sp.x, 0, sp.z); s.set(1.05, sp.h, 1.0); m4.compose(p, q, s); mesh.setMatrixAt(i, m4);
      mesh.setColorAt(i, sp.inb ? c.set('#dcc08f').offsetHSL(0, 0, r.range(-0.05, 0.04)) : c.set('#b9cdf0').offsetHSL(0, 0, r.range(-0.04, 0.05)));
      mesh.geometry.attributes.aDelay.setX(i, 0.02 + r.range(0, 0.08));
    });
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
}
