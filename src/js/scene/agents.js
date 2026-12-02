// Animated agents: pickers with carts walking the aisle graph. Pallet moves ("jobs": replenishment, putaway,
// slotting) still change stock for real, but are performed without any vehicles — only the stock moves.
import * as THREE from 'three';
import { boxE, cyl, sphere, merge, blobTexture } from './geo.js';
import { BINS, DEPOT, PACK_STATIONS } from '../core/layout.js';
import { pathPoints, nearestNode, distance } from '../core/graph.js';
import { store } from '../core/store.js';
import { live } from '../core/rng.js';

const TAU = Math.PI * 2;
const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };

function pickerGeo(vest) {
  return merge([
    cyl(0.15, 0.82, -0.1, 0.41, 0, '#54607a'), cyl(0.15, 0.82, 0.1, 0.41, 0, '#54607a'),
    cyl(0.24, 0.66, 0, 1.15, 0, vest), sphere(0.15, 0, 1.64, 0, '#e8c4a6'), cyl(0.155, 0.08, 0, 1.73, 0, '#ffffff'),
    // cart in front
    boxE(-0.3, 0.12, 0.35, 0.3, 0.16, 1.25, '#9aa8bf'), boxE(-0.3, 0.72, 0.35, 0.3, 0.76, 1.25, '#9aa8bf'),
    boxE(-0.3, 0.12, 0.33, -0.26, 1.05, 0.37, '#b9c4d6'), boxE(0.26, 0.12, 0.33, 0.3, 1.05, 0.37, '#b9c4d6'),
    boxE(-0.26, 0.76, 0.45, 0.26, 1.02, 0.85, '#3b82f6'), boxE(-0.24, 0.16, 0.5, 0.24, 0.42, 1.15, '#e2cda6'),
  ]);
}
class Mover {
  constructor(obj, speed, lane = 0.45) { this.obj = obj; this.speed = speed; this.lane = lane; this.pts = []; this.i = 0; this.wait = 0; this.yawGoal = obj.rotation.y; this.cb = null; }
  go(pts, cb) {
    // offset to the right-hand lane so opposite traffic does not overlap
    const out = [];
    for (let k = 0; k < pts.length; k++) {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
      let dx = b.x - a.x, dz = b.z - a.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      out.push({ x: pts[k].x - dz * this.lane, z: pts[k].z + dx * this.lane });
    }
    const p = this.obj.position;
    if (out.length && Math.hypot(out[0].x - p.x, out[0].z - p.z) > 0.01) out.unshift({ x: p.x, z: p.z });
    this.pts = out; this.i = 0; this.cb = cb;
  }
  get busy() { return this.i < this.pts.length - 1 || this.wait > 0; }
  update(dt) {
    const o = this.obj;
    if (this.wait > 0) { this.wait -= dt; }
    else if (this.i < this.pts.length - 1) {
      let step = this.speed * dt;
      while (step > 0 && this.i < this.pts.length - 1) {
        const b = this.pts[this.i + 1];
        const dx = b.x - o.position.x, dz = b.z - o.position.z, d = Math.hypot(dx, dz);
        if (d > 1e-4) this.yawGoal = Math.atan2(dx, dz);
        if (d <= step) { o.position.x = b.x; o.position.z = b.z; step -= d; this.i++; }
        else { o.position.x += (dx / d) * step; o.position.z += (dz / d) * step; step = 0; }
      }
      if (this.i >= this.pts.length - 1 && this.cb) { const cb = this.cb; this.cb = null; cb(); }
    } else if (this.cb) { const cb = this.cb; this.cb = null; cb(); }
    o.rotation.y += wrap(this.yawGoal - o.rotation.y) * (1 - Math.exp(-dt * 10));
  }
}

export class Agents {
  constructor(scene, { pickers = 8, reduced = false } = {}) {
    this.scene = scene; this.reduced = reduced;
    this.list = [];
    this.timeScale = reduced ? 0.6 : 1;
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
    this.pGeo = pickerGeo('#4f8ff7'); this.pGeoHero = pickerGeo('#10b981');
    this.blobMat = new THREE.MeshBasicMaterial({ map: blobTexture(64), color: '#5a6b8c', transparent: true, opacity: 0.4, depthWrite: false });
    this.blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.counts = { pickers };
  }
  // Agents are spawned after construction, a few per slice (each one plans its first route on the graph).
  async spawn(yieldFn) {
    for (let k = 0; k < this.counts.pickers; k++) { this.addPicker(k); await yieldFn(); }
  }
  blob(size) { const m = new THREE.Mesh(this.blobGeo, this.blobMat); m.scale.set(size, 1, size * 1.35); m.position.y = 0.015; return m; }
  addPicker(k, hero = false) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(hero ? this.pGeoHero : this.pGeo, this.mat), this.blob(1.6));
    const st = PACK_STATIONS[k % PACK_STATIONS.length];
    g.position.set(st.x + 2.2, 0, st.z - 2.5);
    this.scene.add(g);
    const a = { kind: 'picker', obj: g, mv: new Mover(g, 1.9 + live.range(-0.2, 0.3)), node: nearestNode(g.position.x, g.position.z), n: 0, hero };
    if (!hero) { this.list.push(a); this.nextPicker(a, live.range(0, 3)); }
    return a;
  }
  route(a, toNode, cb) { const pts = pathPoints(a.node, toNode); a.node = toNode; a.mv.go(pts, cb); }
  nextPicker(a, delay = 0) {
    a.mv.wait = delay;
    if (a.n >= live.int(3, 5)) { a.n = 0; this.route(a, DEPOT, () => { a.mv.wait = live.range(2, 4); this.nextPicker(a); }); return; }
    const candidates = store.skus.filter((s) => BINS[s.pick].zone !== 'bulk');
    const s = live.weighted(candidates, (x) => x.lines + 1);
    a.n++;
    this.route(a, BINS[s.pick].node, () => { a.mv.wait = live.range(1.2, 2.6); this.nextPicker(a); });
  }

  // Pallet move: no vehicle is drawn. The pallet is taken from `from`, travels for a time that matches the
  // route length, then lands in `to`; callbacks mutate stock (and the bins animate in the scene).
  job({ from, to, onPick, onDrop, speed = 9 }) {
    const nodeOf = (t) => (t.bin != null ? BINS[t.bin].node : t.node);
    const ts = this.timeScale;
    const sp = speed * (this.reduced ? 0.6 : 1);
    let d = 12;
    try { const dd = distance(nodeOf(from), nodeOf(to)); if (isFinite(dd)) d = dd; } catch (e) { /* keep default */ }
    const travel = Math.min(5200, Math.max(700, (d / sp) * 1000)) / ts;
    return new Promise((resolve) => {
      setTimeout(() => {
        onPick && onPick();
        setTimeout(() => { onDrop && onDrop(); setTimeout(resolve, 250 / ts); }, travel);
      }, 500 / ts);
    });
  }

  update(dt) {
    dt *= this.timeScale;
    for (const a of this.list) a.mv.update(dt);
  }
  positions(kind = 'picker') { return this.list.filter((a) => a.kind === kind && !a.job).map((a) => ({ a, x: a.obj.position.x, z: a.obj.position.z })); }
}
