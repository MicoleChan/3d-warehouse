// The factory campus: a stylised, light-palette 3D plan of one fictional manufacturing site.
// Layout follows the supplied references loosely — an L-shaped main complex (long production block plus a
// perpendicular assembly wing) around a south-facing courtyard, a lower stepped office annex, a gatehouse on the
// south boundary, ring roads and full-roof solar. The site is static: no vehicles, people or trees. Everything is built from boxes, canvas textures and instances,
// so it renders in the same orthographic scene as the warehouse. No text from the references is used.
'use client';

import * as THREE from 'three';
import { boxFromExtents as boxE, disposeObject, mergeColored as merge } from './rackBuilder';

const STOREY_HEIGHT = 1.75; // storey height of the production blocks

// ---------- footprints (metres; x → east, z → south) ----------
export const FACTORY_FOOTPRINTS = {
  long: { x0: -20, x1: 34, z0: -24, z1: -5, floors: 6 },
  wing: { x0: 11, x1: 33.5, z0: -5, z1: 17, floors: 6 },
  core: { x0: 4.8, x1: 11.1, z0: -5.25, z1: -0.5, floors: 7 },
  tower: { x0: 21.8, x1: 33.65, z0: 9.3, z1: 17.15, floors: 7 },
  annex: { x0: -41, x1: -25.5, z0: 8, z1: 23, floors: 4, fh: 1.9 },
  guard: { x0: -14, x1: -8.5, z0: 22.6, z1: 25.2 },
  gate: { x0: -23.2, x1: -14.8, z: 25.5 },
};

// Camera spots the UI can fly to (box in plan + height, azimuth, elevation).
export const CAMPUS_SPOTS = {
  main: { box: [-20, -24, 34, -5, 11], az: 0.5, el: 0.78, pad: 1.2 },
  wing: { box: [11, -5, 34, 17.2, 13], az: 0.62, el: 0.78, pad: 1.25 },
  annex: { box: [-41, 8, -25, 23, 8], az: 0.55, el: 0.8, pad: 1.45 },
  gate: { box: [-25, 18, -7, 27, 5], az: 0.18, el: 0.62, pad: 1.5 },
  solar: { box: [-18, -24, 32, -9, 12], az: 0.25, el: 1.0, pad: 1.18 },
};
// "Gate view": low and from the south, looking in through the gate at the main complex.
export const CAMPUS_GATE_VIEW = { box: [-30, -8, 6, 27, 13], az: 0.14, el: 0.46, pad: 1.25 };

// ---------- small helpers ----------
const createCanvas = (width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return [canvas, canvas.getContext('2d') as CanvasRenderingContext2D];
};
function canvasTex(canvas: HTMLCanvasElement, aniso: number, repeat = false) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// One storey × one bay of facade: pale wall, window slits, grey spandrel band.
function facadeCanvas(kind: string) {
  const [c, g] = createCanvas(128, 128);
  g.fillStyle = kind === 'neighbor' ? '#e1e5ec' : '#f5f7fa'; g.fillRect(0, 0, 128, 128);
  const win = (x: number, y: number, w: number, h: number, top: string, bot: string) => {
    const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, top); gr.addColorStop(1, bot);
    g.fillStyle = '#b3bccb'; g.fillRect(x - 2, y - 3, w + 4, 3);
    g.fillStyle = gr; g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x + 2, y + 2, 2, h - 4);
    g.fillStyle = '#ffffff'; g.fillRect(x - 2, y + h, w + 4, 2.5);
  };
  if (kind === 'tower') {
    g.fillStyle = '#d6dce7'; g.fillRect(0, 88, 128, 26);
    for (const x of [20, 56, 92]) win(x, 28, 16, 44, '#7f95b8', '#42587d');
  } else if (kind === 'neighbor') {
    g.fillStyle = '#cfd5e0'; g.fillRect(0, 92, 128, 8);
    for (const x of [8, 40, 72, 104]) win(x, 30, 16, 40, '#9eacc4', '#6d7f9f');
  } else {
    g.fillStyle = '#dfe4ed'; g.fillRect(0, 84, 128, 34);
    g.fillStyle = '#c8cfdb'; g.fillRect(0, 84, 128, 2);
    g.fillStyle = '#ffffff'; g.fillRect(0, 118, 128, 3);
    for (const x of [26, 74]) win(x, 26, 28, 38, '#86a0c4', '#45597c');
  }
  g.fillStyle = 'rgba(80,100,140,.18)'; g.fillRect(0, 126, 128, 2);
  return c;
}

// One photovoltaic module (1.7 m × 1.0 m): dark cells and light busbars.
function pvCanvas() {
  const [c, g] = createCanvas(136, 80);
  g.fillStyle = '#d5ddf0'; g.fillRect(0, 0, 136, 80);
  const cw = 136 / 6, ch = 80 / 4;
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
    const gr = g.createLinearGradient(i * cw, j * ch, (i + 1) * cw, (j + 1) * ch);
    gr.addColorStop(0, '#41579f'); gr.addColorStop(1, '#2a3c7a');
    g.fillStyle = gr; g.fillRect(i * cw + 1.5, j * ch + 1.5, cw - 3, ch - 3);
    g.fillStyle = 'rgba(190,205,245,.35)'; g.fillRect(i * cw + cw / 2 - 0.5, j * ch + 1.5, 1, ch - 3);
  }
  g.strokeStyle = '#eef2fb'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, 133, 77);
  return c;
}

// ---------- road geometry ----------
function roundPath(pts: number[][], r: number, steps = 10) {
  const out: number[][] = [pts[0].slice()];
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], [cx, cz] = pts[i + 1];
    const l1 = Math.hypot(ax - bx, az - bz), l2 = Math.hypot(cx - bx, cz - bz);
    const rr = Math.min(r, l1 / 2, l2 / 2);
    const p0 = [bx + ((ax - bx) / l1) * rr, bz + ((az - bz) / l1) * rr];
    const p2 = [bx + ((cx - bx) / l2) * rr, bz + ((cz - bz) / l2) * rr];
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, u = 1 - t;
      out.push([u * u * p0[0] + 2 * u * t * bx + t * t * p2[0], u * u * p0[1] + 2 * u * t * bz + t * t * p2[1]]);
    }
  }
  out.push(pts[pts.length - 1].slice());
  return out;
}
const ROADS: { pts: number[][]; r: number; w: number }[] = [
  { pts: [[-19, 56], [-19, 6], [-44, -6], [-44, -50]], r: 8, w: 5 },     // gate road → west side road
  { pts: [[-19, 19.5], [20, 20.5], [27.5, 15.5]], r: 6, w: 4.6 },        // south ring (inside the wall)
  { pts: [[-44, -27.5], [14, -27.5], [21, -50]], r: 8, w: 4 },           // north ring
  { pts: [[41, -50], [41, 58]], r: 1, w: 4.4 },                          // east boundary road
];

// ground plate (plan view painted once)
const GROUND = { x0: -64, x1: 64, z0: -48, z1: 56 };

function paintGround(ppu: number, aniso: number) {
  const W = Math.round((GROUND.x1 - GROUND.x0) * ppu), H = Math.round((GROUND.z1 - GROUND.z0) * ppu);
  const [c, g] = createCanvas(W, H);
  const X = (x: number) => (x - GROUND.x0) * ppu, Z = (z: number) => (z - GROUND.z0) * ppu;
  const rect = (x0: number, z0: number, x1: number, z1: number, col: string) => { g.fillStyle = col; g.fillRect(X(x0), Z(z0), (x1 - x0) * ppu, (z1 - z0) * ppu); };
  rect(GROUND.x0, GROUND.z0, GROUND.x1, GROUND.z1, '#e9eff8');
  rect(-47, -48, 43.5, 25.5, '#e3e9f4');                 // compound
  // pavements
  rect(-17, -5, 11, 17.4, '#d8dfeb');                    // courtyard
  rect(33.5, -24, 39.2, 17, '#d8dfeb');                  // east parking strip
  rect(-47, 12, -24, 25, '#dde3ee');                     // annex forecourt
  // lawns
  const lawn = '#d2e9d9';
  rect(-47, -4, -24.5, 6, lawn); rect(-14, 22.5, 41, 25.2, lawn); rect(0, 27.5, 41, 52, lawn); rect(-47, 27.5, -23, 52, lawn);
  // roads: casing first, then white fill (so junctions merge like a map)
  const paths = ROADS.map((r) => ({ ...r, poly: roundPath(r.pts, r.r) }));
  g.lineCap = 'butt'; g.lineJoin = 'round';
  for (const pass of ['case', 'fill', 'dash']) {
    for (const r of paths) {
      g.beginPath(); r.poly.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z))));
      if (pass === 'case') { g.strokeStyle = '#b9c3d3'; g.lineWidth = (r.w + 0.22) * ppu; g.setLineDash([]); }
      else if (pass === 'fill') { g.strokeStyle = '#ffffff'; g.lineWidth = r.w * ppu; g.setLineDash([]); }
      else { g.strokeStyle = '#dbe2ee'; g.lineWidth = 0.1 * ppu; g.setLineDash([1.6 * ppu, 1.6 * ppu]); }
      g.stroke();
    }
  }
  g.setLineDash([]);
  // gate threshold
  rect(FACTORY_FOOTPRINTS.gate.x0 + 0.3, 25.1, FACTORY_FOOTPRINTS.gate.x1 - 0.3, 25.9, '#ffffff');
  // parking bays
  g.strokeStyle = '#ffffff'; g.lineWidth = 0.13 * ppu;
  const line = (x0: number, z0: number, x1: number, z1: number) => { g.beginPath(); g.moveTo(X(x0), Z(z0)); g.lineTo(X(x1), Z(z1)); g.stroke(); };
  for (let x = -14; x <= 19; x += 2.6) line(x, 12.6, x, 17.2);
  line(-14, 12.6, 19.4, 12.6);
  for (let z = -18; z <= 14.6; z += 2.7) line(34.2, z, 38.8, z);
  line(34.2, -18, 34.2, 14.6);
  // zebra crossings
  const zebra = (cx: number, cz: number, len: number, wid: number, ang: number, n: number) => {
    g.save(); g.translate(X(cx), Z(cz)); g.rotate(ang); g.fillStyle = '#ffffff';
    for (let i = 0; i < n; i++) g.fillRect((-len / 2) * ppu, (-wid / 2 + (i * wid) / n) * ppu, len * ppu, (wid / n) * 0.55 * ppu);
    g.restore();
  };
  zebra(36.4, 8, 4.4, 3.4, Math.PI / 2, 6);
  zebra(-19, 14, 5, 2.6, 0, 6);
  const tex = canvasTex(c, aniso);
  return { tex, paths };
}

// ---------- the builder ----------
export function buildFactory({ anisotropy = 4, mobile = false }: { anisotropy?: number; mobile?: boolean } = {}) {
  const group = new THREE.Group();
  group.name = 'factory';
  const textures: THREE.Texture[] = [];

  // --- ground + backdrop ---
  const ppu = mobile ? 14 : 20;
  const { tex: groundTex, paths } = paintGround(ppu, anisotropy);
  textures.push(groundTex);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(GROUND.x1 - GROUND.x0, GROUND.z1 - GROUND.z0).rotateX(-Math.PI / 2).translate((GROUND.x0 + GROUND.x1) / 2, 0, (GROUND.z0 + GROUND.z1) / 2),
    new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.95, metalness: 0 }));
  ground.receiveShadow = true;
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2).translate(0, -0.06, 0), new THREE.MeshStandardMaterial({ color: '#e9eff8', roughness: 1 }));
  outer.receiveShadow = true;
  group.add(outer, ground);

  // soft green hills behind the plant
  const hillCols = ['#c3dfcc', '#b4d7bf', '#cde6d4'];
  [[-22, -64, 30, 15], [16, -72, 34, 17], [-58, -50, 24, 12], [52, -60, 26, 13], [-2, -88, 40, 20]].forEach(([x, z, r, h], i) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 14), new THREE.MeshStandardMaterial({ color: hillCols[i % 3], roughness: 1 }));
    m.scale.set(r, h, r * 0.75); m.position.set(x, -3, z);
    group.add(m);
  });

  // --- facade materials ---
  const baseTex: Record<string, THREE.CanvasTexture> = {};
  const matCache = new Map<string, THREE.MeshStandardMaterial>();
  const facade = (kind: string, cols: number, rows: number) => {
    const key = `${kind}|${cols}|${rows}`;
    let m = matCache.get(key);
    if (!m) {
      if (!baseTex[kind]) { baseTex[kind] = canvasTex(facadeCanvas(kind), anisotropy, true); textures.push(baseTex[kind]); }
      const t = baseTex[kind].clone(); t.repeat.set(cols, rows); t.needsUpdate = true;
      m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.88, metalness: 0 });
      matCache.set(key, m);
    }
    return m as THREE.MeshStandardMaterial;
  };
  const roofMats = new Map<string, THREE.MeshStandardMaterial>();
  const roofMat = (col: string) => {
    let material = roofMats.get(col);
    if (!material) {
      material = new THREE.MeshStandardMaterial({ color: col, roughness: 0.95 });
      roofMats.set(col, material);
    }
    return material;
  };

  const P: THREE.BufferGeometry[] = []; // merged vertex-coloured details
  function block({ x0, x1, z0, z1, y0 = 0, floors, fh = STOREY_HEIGHT, kind = 'main', bay = 2.2, roof = '#c5cddb' }: { x0: number; x1: number; z0: number; z1: number; y0?: number; floors: number; fh?: number; kind?: string; bay?: number; roof?: string }) {
    const w = x1 - x0, d = z1 - z0, h = floors * fh;
    const geo = new THREE.BoxGeometry(w, h, d);
    const sx = facade(kind, Math.max(1, Math.round(d / bay)), floors), sz = facade(kind, Math.max(1, Math.round(w / bay)), floors);
    const mesh = new THREE.Mesh(geo, [sx, sx, roofMat(roof), roofMat('#aab4c4'), sz, sz]);
    mesh.position.set((x0 + x1) / 2, y0 + h / 2, (z0 + z1) / 2);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return y0 + h;
  }
  const parapet = (x0: number, z0: number, x1: number, z1: number, y: number, col = '#f3f5f9', t = 0.32, hh = 0.5) => {
    P.push(boxE(x0 - 0.05, y, z0 - 0.05, x1 + 0.05, y + hh, z0 + t, col), boxE(x0 - 0.05, y, z1 - t, x1 + 0.05, y + hh, z1 + 0.05, col),
      boxE(x0 - 0.05, y, z0 + t, x0 + t, y + hh, z1 - t, col), boxE(x1 - t, y, z0 + t, x1 + 0.05, y + hh, z1 - t, col));
  };

  // --- main complex ---
  const { long: longBlock, wing, core, tower, annex } = FACTORY_FOOTPRINTS;
  const topLong = block({ ...longBlock, roof: '#c1c9d7' });
  const topWing = block({ ...wing, roof: '#c1c9d7' });
  const topCore = block({ ...core, kind: 'tower', bay: 1.6, roof: '#4a5160' });
  const topTower = block({ ...tower, kind: 'tower', bay: 1.6, roof: '#4a5160' });
  parapet(longBlock.x0, longBlock.z0, longBlock.x1, longBlock.z1, topLong);
  parapet(wing.x0 + 0.2, wing.z0 + 0.4, wing.x1, wing.z1 - 7.8, topWing);
  parapet(core.x0, core.z0, core.x1, core.z1, topCore, '#e3e7ee', 0.28, 0.4);
  parapet(tower.x0, tower.z0, tower.x1, tower.z1, topTower, '#e3e7ee', 0.28, 0.4);
  // blue-grey surrounds on the tower faces
  for (const [x, zf, top] of [[core.x0 + 0.9, core.z1, topCore], [tower.x0 + 1.1, tower.z1, topTower]]) {
    for (let k = 0; k < 2; k++) P.push(boxE(x + k * 2.4, 1.2, zf, x + k * 2.4 + 0.9, top - 0.8, zf + 0.14, '#b8c3d6'));
  }
  // entrance canopy + glass lobby at the foot of the long block
  P.push(boxE(-14, 0, -5.1, -8, 3.4, -3.4, '#f5f7fa'), boxE(-13.7, 0.2, -3.45, -8.3, 2.7, -3.3, '#7d96bb'), boxE(-14.5, 3.4, -5.1, -7.5, 3.65, -2.4, '#ffffff'));
  // --- rooftop solar: the whole roof is covered with rows of tilted tables on short stands ---
  // Each table leans south (north edge raised on taller legs) so rain runs off; rows are separated by a thin gap.
  const pvBase = canvasTex(pvCanvas(), anisotropy, true); textures.push(pvBase);
  const frameMat = new THREE.MeshStandardMaterial({ color: '#a9b4c8', roughness: 0.5, metalness: 0.3 });
  function solar(x0: number, x1: number, z0: number, z1: number, roofY: number, tilt = 0.24, rowDepth = 3.5, gap = 0.45) {
    const len = x1 - x0, D = z1 - z0, cosT = Math.cos(tilt), sinT = Math.sin(tilt);
    const rows = Math.max(1, Math.round((D + gap) / (rowDepth * cosT + gap)));
    const dh = (D - (rows - 1) * gap) / rows;         // plan depth of one table
    const depth = dh / cosT;                          // sloped depth
    const cols = Math.max(1, Math.round(len / 1.7)), rr = Math.max(1, Math.round(depth / 1.0));
    const t = pvBase.clone(); t.repeat.set(cols, rr); t.needsUpdate = true;
    const pv = new THREE.MeshStandardMaterial({ map: t, roughness: 0.32, metalness: 0.28 });
    const legs = Math.max(2, Math.ceil(len / 5.2) + 1);
    for (let r = 0; r < rows; r++) {
      const zc = z0 + dh / 2 + r * (dh + gap);
      const yc = roofY + 0.55 + (depth / 2) * sinT;
      const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.07, depth), [frameMat, frameMat, pv, frameMat, frameMat, frameMat]);
      m.position.set((x0 + x1) / 2, yc, zc); m.rotation.x = tilt; m.castShadow = true; m.receiveShadow = true;
      group.add(m);
      const hn = yc + (depth / 2) * sinT, hs = yc - (depth / 2) * sinT, dz = dh / 2;
      for (let k = 0; k < legs; k++) {
        const x = x0 + 0.25 + (k * (len - 0.5)) / (legs - 1);
        P.push(boxE(x - 0.05, roofY, zc - dz - 0.05, x + 0.05, hn, zc - dz + 0.05, '#8f9ab0'), boxE(x - 0.05, roofY, zc + dz - 0.05, x + 0.05, hs, zc + dz + 0.05, '#8f9ab0'));
      }
    }
  }
  // long block + wing share the roof level; the two taller cores carry their own arrays
  solar(longBlock.x0 + 0.5, longBlock.x1 - 0.5, longBlock.z0 + 0.5, longBlock.z1 - 0.75, topLong);
  solar(wing.x0 + 0.7, wing.x1 - 0.5, wing.z0 + 1.0, wing.z1 - 7.8 - 0.5, topWing);
  solar(wing.x0 + 0.7, tower.x0 - 0.4, wing.z1 - 7.8 + 0.5, wing.z1 - 0.6, topWing);
  solar(core.x0 + 0.5, core.x1 - 0.5, core.z0 + 0.5, core.z1 - 0.5, topCore);
  solar(tower.x0 + 0.5, tower.x1 - 0.5, tower.z0 + 0.5, tower.z1 - 0.5, topTower);
  // the wing roof west of the tower has no parapet of its own yet — close it so the array sits inside an edge
  P.push(boxE(wing.x0 + 0.2, topWing, wing.z1 - 7.8, wing.x0 + 0.52, topWing + 0.5, wing.z1, '#f3f5f9'), boxE(wing.x0 + 0.2, topWing, wing.z1 - 0.32, tower.x0, topWing + 0.5, wing.z1, '#f3f5f9'));

  // --- office annex: stacked slabs + glass bands (the lower stepped building by the gate) ---
  {
    const fh = annex.fh;
    for (let k = 0; k < annex.floors; k++) {
      const y = k * fh;
      P.push(boxE(annex.x0 + 0.2, y, annex.z0 + 0.2, annex.x1 - 0.2, y + fh - 0.5, annex.z1 - 0.2, '#86a0c8'));
      P.push(boxE(annex.x0 - 0.55, y + fh - 0.5, annex.z0 - 0.55, annex.x1 + 0.55, y + fh, annex.z1 + 0.55, '#f6f8fb'));
    }
    const top = annex.floors * fh;
    for (let x = annex.x0 + 1.5; x < annex.x1; x += 3.1) P.push(boxE(x - 0.07, 0, annex.z1 + 0.1, x + 0.07, top - 0.5, annex.z1 + 0.22, '#e8ecf3'));
    // entrance porch: the glass door panel stands 6 cm proud of the porch front (it used to share the same plane, which z-fought)
    P.push(boxE(annex.x0 + 3, 0, annex.z1 + 0.1, annex.x0 + 6.5, 2.4, annex.z1 + 1.9, '#f6f8fb'), boxE(annex.x0 + 3.2, 0.1, annex.z1 + 1.9, annex.x0 + 6.3, 2.0, annex.z1 + 1.96, '#6f89b4'));
    P.push(boxE(annex.x0 - 0.3, top, annex.z0 - 0.3, annex.x1 + 0.3, top + 0.3, annex.z1 + 0.3, '#eef1f6'));
    solar(annex.x0 + 0.5, annex.x1 - 0.5, annex.z0 + 0.5, annex.z1 - 0.5, top + 0.3, 0.2, 3);
    // paved walkway towards the main complex
    P.push(boxE(annex.x1 + 0.5, 0, 14.2, -17.2, 0.1, 16.6, '#dfe5ef'));
  }

  // --- gatehouse, gate, boundary wall ---
  const Gh = FACTORY_FOOTPRINTS.guard;
  P.push(boxE(Gh.x0, 0, Gh.z0, Gh.x1, 3.2, Gh.z1, '#f1f4f8'), boxE(Gh.x0 - 0.04, 0.9, Gh.z0 + 0.4, Gh.x0, 2.7, Gh.z1 - 0.4, '#6f89b4'), boxE(Gh.x0 + 0.5, 0.9, Gh.z0 - 0.04, Gh.x1 - 0.5, 2.6, Gh.z0, '#6f89b4'));
  P.push(boxE(Gh.x0 - 0.5, 3.2, Gh.z0 - 0.5, Gh.x1 + 0.4, 3.45, Gh.z1 + 0.4, '#ffffff'));
  const gx0 = FACTORY_FOOTPRINTS.gate.x0, gx1 = FACTORY_FOOTPRINTS.gate.x1, gz = FACTORY_FOOTPRINTS.gate.z;
  for (const px of [gx0 - 0.5, gx1 + 0.5]) {
    P.push(boxE(px - 0.55, 0, gz - 0.55, px + 0.55, 4.0, gz + 0.55, '#c9d1de'), boxE(px - 0.7, 4.0, gz - 0.7, px + 0.7, 4.25, gz + 0.7, '#f1f4f8'), boxE(px - 0.45, 1.6, gz + 0.55, px + 0.45, 3.2, gz + 0.62, '#dfe6f1'));
  }
  for (let x = gx0 + 0.2; x <= gx1 - 0.1; x += 0.55) P.push(boxE(x - 0.04, 0, gz - 0.06, x + 0.04, 2.3, gz + 0.06, '#8793a9'));
  for (const y of [0.25, 1.2, 2.2]) P.push(boxE(gx0, y, gz - 0.08, gx1, y + 0.1, gz + 0.08, '#6f7c94'));
  const wall = (x0: number, x1: number) => {
    P.push(boxE(x0, 0, gz - 0.3, x1, 1.15, gz + 0.3, '#e9edf4'), boxE(x0, 1.15, gz - 0.38, x1, 1.28, gz + 0.38, '#ffffff'));
    for (let x = x0; x <= x1 + 0.01; x += 4) P.push(boxE(x - 0.18, 0, gz - 0.4, x + 0.18, 1.5, gz + 0.4, '#d3dae6'));
  };
  wall(-47, gx0 - 1.1); wall(gx1 + 1.1, 40);
  // low fence along the east edge of the parking strip
  for (let z = -24; z <= 17; z += 3) P.push(boxE(39.4, 0, z - 0.05, 39.5, 0.9, z + 0.05, '#a8b3c7'));
  P.push(boxE(39.4, 0.85, -24, 39.5, 0.92, 17, '#a8b3c7'));

  // --- hedges ---
  const hedge = '#a4d4b0';
  P.push(boxE(-19.5, 0, -6.4, 4.4, 0.75, -5.4, hedge), boxE(11.6, 0, -6.4, 20.7, 0.75, -5.4, hedge));
  P.push(boxE(-13.5, 0, 17.6, 19.5, 0.7, 18.3, hedge), boxE(-6, 0, 24.2, 40, 0.8, 25.1, hedge));
  P.push(boxE(-46, 0, 24.3, annex.x0 + 2.4, 0.8, 25.1, hedge), boxE(annex.x0 + 7.1, 0, 24.3, -24.2, 0.8, 25.1, hedge));

  // --- merged details mesh ---
  const detail = new THREE.Mesh(merge(P), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.03 }));
  detail.castShadow = true; detail.receiveShadow = true;
  group.add(detail);

  // --- neighbouring blocks (context, flatter colours) ---
  block({ x0: -40, x1: -12, z0: -47, z1: -36, floors: 8, kind: 'neighbor', bay: 2.6, roof: '#b4bdcc' });
  block({ x0: 48, x1: 59, z0: -26, z1: 8, floors: 10, kind: 'neighbor', bay: 2.6, roof: '#b4bdcc' });
  block({ x0: 48, x1: 60, z0: 16, z1: 32, floors: 7, kind: 'neighbor', bay: 2.6, roof: '#b4bdcc' });

  // (no trees inside the plant; no vehicles or people anywhere on the factory site)

  // ---------- frame update ----------
  // The whole site is static now (no vehicles, people or steam), so there is nothing to animate.
  function update() {}

  const corners: THREE.Vector3[] = [];
  for (const x of [-46, 43]) for (const z of [-34, 34]) for (const y of [0, 13]) corners.push(new THREE.Vector3(x, y, z));
  group.visible = false;
  const dispose = () => {
    disposeObject(group);
    for (const texture of textures) texture.dispose();
    for (const texture of Object.values(baseTex)) texture.dispose();
    for (const material of matCache.values()) {
      material.map?.dispose();
      material.dispose();
    }
    for (const material of roofMats.values()) material.dispose();
    frameMat.dispose();
  };
  return { group, update, textures, homePts: corners, paths, dispose };
}
