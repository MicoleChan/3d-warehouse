// Procedural floor: concrete, zone tints, safety markings, painted labels, baked contact shadows under racks,
// the dock apron — all drawn into one canvas texture. A second canvas holds soft light pools (additive).
import { BUILDING, APRON, ZONES, AISLES, RACK_ROWS, DOORS, Z, X, PACK_STATIONS } from '../core/layout.js';
import { rng } from '../core/rng.js';
import { maybeYield } from '../core/perf.js';

export const FLOOR = { x0: -45, x1: 45, z0: -33, z1: 41 };
const W = FLOOR.x1 - FLOOR.x0, H = FLOOR.z1 - FLOOR.z0;

export async function drawFloor(size, labels) {
  const c = document.createElement('canvas');
  c.width = size; c.height = Math.round(size * (H / W));
  const g = c.getContext('2d');
  const s = c.width / W;
  const px = (x) => (x - FLOOR.x0) * s, pz = (z) => (z - FLOOR.z0) * s;
  const rect = (x0, z0, x1, z1) => [px(x0), pz(z0), (x1 - x0) * s, (z1 - z0) * s];
  const r = rng('floor');
  const Z1 = BUILDING.z1;
  const ink = (a) => `rgba(98,118,158,${a})`;      // soft slate-blue ink for markings
  const blue = 'rgba(79,140,247,0.6)';

  // outside ground + dock apron
  g.fillStyle = '#e9eff9'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#e1e9f6'; g.fillRect(...rect(BUILDING.x0 - 2, Z1, BUILDING.x1 + 2, APRON.z1));
  // building slab
  g.fillStyle = '#f5f8fd'; g.fillRect(...rect(BUILDING.x0, BUILDING.z0, BUILDING.x1, BUILDING.z1));
  // soft mottling
  for (let i = 0; i < 70; i++) {
    const x = r.range(BUILDING.x0, BUILDING.x1), z = r.range(BUILDING.z0, BUILDING.z1), rad = r.range(4, 14) * s;
    const gr = g.createRadialGradient(px(x), pz(z), 0, px(x), pz(z), rad);
    const light = r.chance(0.5);
    gr.addColorStop(0, light ? 'rgba(255,255,255,0.55)' : 'rgba(150,170,215,0.07)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(px(x) - rad, pz(z) - rad, rad * 2, rad * 2);
  }
  await maybeYield(20);
  for (let i = 0; i < 16000; i++) {
    if ((i & 2047) === 0) await maybeYield(20);
    g.fillStyle = r.chance(0.5) ? 'rgba(255,255,255,0.5)' : 'rgba(120,140,190,0.05)';
    g.fillRect(r.range(px(BUILDING.x0), px(BUILDING.x1)), r.range(pz(BUILDING.z0), pz(BUILDING.z1)), 1, 1);
  }
  // slab joints every 6 m
  g.strokeStyle = 'rgba(120,140,190,0.16)'; g.lineWidth = 1;
  for (let x = BUILDING.x0 + 6; x < BUILDING.x1; x += 6) { g.beginPath(); g.moveTo(px(x), pz(BUILDING.z0)); g.lineTo(px(x), pz(BUILDING.z1)); g.stroke(); }
  for (let z = BUILDING.z0 + 6; z < BUILDING.z1; z += 6) { g.beginPath(); g.moveTo(px(BUILDING.x0), pz(z)); g.lineTo(px(BUILDING.x1), pz(z)); g.stroke(); }

  await maybeYield(20);
  // zone tints + borders
  for (const zn of ZONES) {
    g.fillStyle = hexA(zn.tint, 0.075); g.fillRect(...rect(zn.x0, zn.z0, zn.x1, zn.z1));
    g.strokeStyle = hexA(zn.tint, 0.4); g.lineWidth = Math.max(1, 0.12 * s);
    g.setLineDash(zn.id === 'bulk' || zn.id === 'pick' ? [0.8 * s, 0.6 * s] : []);
    g.strokeRect(...rect(zn.x0, zn.z0, zn.x1, zn.z1));
  }
  g.setLineDash([]);

  await maybeYield(20);
  // baked contact shadows under racks (drawn as blurred shadows of off-canvas rects)
  g.save();
  g.shadowColor = 'rgba(70,95,150,0.5)'; g.shadowBlur = 1.1 * s; g.shadowOffsetX = 10000;
  g.fillStyle = '#000';
  for (const row of RACK_ROWS) {
    await maybeYield(20);
    const len = row.bays * 2.7;
    g.fillRect(px(row.x - 0.75) - 10000, pz(row.z0 - len - 0.2), 1.5 * s, (len + 0.4) * s);
  }
  g.restore();
  // rack footprint plates
  g.fillStyle = 'rgba(110,135,190,0.28)';
  for (const row of RACK_ROWS) { const len = row.bays * 2.7; g.fillRect(...rect(row.x - 0.58, row.z0 - len, row.x + 0.58, row.z0)); }

  await maybeYield(20);
  // aisle edges, cross aisles, walkways
  const line = (x0, z0, x1, z1, col = blue, w = 0.12, dash = null) => {
    g.strokeStyle = col; g.lineWidth = w * s; g.setLineDash(dash ? dash.map((d) => d * s) : []);
    g.beginPath(); g.moveTo(px(x0), pz(z0)); g.lineTo(px(x1), pz(z1)); g.stroke(); g.setLineDash([]);
  };
  const lx0 = BUILDING.x0 + 1.5, lx1 = BUILDING.x1 - 1.5;
  line(lx0, Z.front - 2.1, lx1, Z.front - 2.1); line(lx0, Z.front + 2.8, lx1, Z.front + 2.8);
  line(X.west + 1.6, BUILDING.z0 + 2, X.west + 1.6, Z.front - 2.1, blue, 0.1, [1.2, 0.8]);
  line(-34, Z.mid + 1.6, 34, Z.mid + 1.6, blue, 0.1, [1.2, 0.8]); line(-34, Z.mid - 1.6, 34, Z.mid - 1.6, blue, 0.1, [1.2, 0.8]);
  line(-34, Z.back + 1, 34, Z.back + 1, blue, 0.1, [1.2, 0.8]);
  line(X.east - 2.2, BUILDING.z0 + 2, X.east - 2.2, Z.front - 2.1, blue, 0.1, [1.2, 0.8]);
  // pedestrian zebra from packing to the pick face
  for (let k = 0; k < 7; k++) { g.fillStyle = ink(0.2); g.fillRect(...rect(X.depot - 3.2 + k * 0.9, Z.front - 1.7, X.depot - 2.7 + k * 0.9, Z.front + 2.4)); }
  // direction arrows on the main aisle
  g.fillStyle = ink(0.22);
  for (let x = -30; x < 36; x += 14) { arrow(g, px(x), pz(Z.front - 0.8), s, 1); arrow(g, px(x + 7), pz(Z.front + 1.6), s, -1); }

  await maybeYield(20);
  // dock plates, door labels, staging lanes
  for (const d of DOORS) {
    g.save();
    g.beginPath(); g.rect(...rect(d.x - 1.8, Z1 - 3.2, d.x + 1.8, Z1 - 0.1)); g.clip();
    const tone = d.type === 'in' ? '79,140,247' : '16,185,129';
    g.fillStyle = `rgba(${tone},0.12)`; g.fillRect(...rect(d.x - 1.8, Z1 - 3.2, d.x + 1.8, Z1 - 0.1));
    g.strokeStyle = `rgba(${tone},0.4)`; g.lineWidth = 0.28 * s;
    for (let k = -6; k < 6; k++) { g.beginPath(); g.moveTo(px(d.x + k * 0.9), pz(Z1 - 0.1)); g.lineTo(px(d.x + k * 0.9 + 3), pz(Z1 - 3.2)); g.stroke(); }
    g.restore();
    g.strokeStyle = ink(0.28); g.lineWidth = 0.08 * s;
    for (let k = -1; k <= 1; k += 2) g.strokeRect(...rect(d.x + k * 1.25 - 1.0, 17, d.x + k * 1.25 + 1.0, Z1 - 4.8));
    labels.push({ text: d.id, x: d.x, z: Z1 - 5.9, size: 1.2, font: 'mono', alpha: 0.55 });
  }

  await maybeYield(20);
  // packing: station pads
  g.fillStyle = 'rgba(37,99,235,0.06)';
  for (const p of PACK_STATIONS) g.fillRect(...rect(p.x - 2.2, p.z - 1.6, p.x + 2.2, p.z + 2.2));

  // painted aisle codes at the aisle mouths
  for (const a of AISLES) {
    labels.push({ text: a.id, x: a.x, z: Z.front - 1.1, size: 1.2, font: 'mono', alpha: 0.7 });
    labels.push({ text: a.id, x: a.x, z: Z.back - 0.1, size: 1.0, font: 'mono', alpha: 0.4 });
  }
  return { canvas: c, ctx: g, s, px, pz };
}

export function paintLabels(f, labels, zoneNames) {
  const { ctx: g, s, px, pz } = f;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const l of labels) {
    g.font = `${l.font === 'mono' ? '500' : '700'} ${l.size * s}px ${l.font === 'mono' ? '"Martian Mono Variable", ui-monospace, monospace' : '"Sofia Sans Condensed Variable", "Arial Narrow", sans-serif'}`;
    g.fillStyle = `rgba(66,88,140,${l.alpha})`;
    g.fillText(l.text, px(l.x), pz(l.z));
  }
  // zone names: large, spaced, bottom-left of each zone
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  for (const zn of ZONES) {
    const name = zoneNames[zn.id];
    const size = zn.id === 'pick' || zn.id === 'bulk' ? 1.5 : 1.9;
    g.font = `700 ${size * s}px "Sofia Sans Condensed Variable", "Arial Narrow", sans-serif`;
    if ('letterSpacing' in g) g.letterSpacing = `${0.32 * s}px`;
    g.fillStyle = hexA(zn.tint, 0.7);
    const POS = { receiving: [zn.x0 + 0.9, 16.0], bulk: [-32.9, -5.5], pick: [14, -5.5], packing: [zn.x0 + 0.9, zn.z1 - 1.0], shipping: [zn.x0 + 0.9, 16.0] };
    const [x, z] = POS[zn.id];
    g.fillText(name.toUpperCase(), px(x), pz(z));
    if ('letterSpacing' in g) g.letterSpacing = '0px';
  }
}

export function drawLights(size) {
  const c = document.createElement('canvas');
  c.width = size; c.height = Math.round(size * (H / W));
  const g = c.getContext('2d');
  const s = c.width / W;
  const px = (x) => (x - FLOOR.x0) * s, pz = (z) => (z - FLOOR.z0) * s;
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  const pool = (x, z, rad, a) => {
    const gr = g.createRadialGradient(px(x), pz(z), 0, px(x), pz(z), rad * s);
    gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(0.45, `rgba(255,255,255,${a * 0.4})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(px(x) - rad * s, pz(z) - rad * s, rad * 2 * s, rad * 2 * s);
  };
  for (const a of AISLES) for (const z of [6, 0, -9, -15, -19]) pool(a.x, z, 3.2, 0.55);
  for (let x = -36; x <= 36; x += 8) { pool(x, Z.front, 5, 0.5); }
  for (let x = -36; x <= 36; x += 8) for (const z of [19, 25]) pool(x, z, 5.5, 0.45);
  return c;
}

function arrow(g, x, y, s, dir) {
  g.beginPath();
  g.moveTo(x + dir * 1.2 * s, y); g.lineTo(x - dir * 0.2 * s, y - 0.55 * s); g.lineTo(x - dir * 0.2 * s, y - 0.2 * s);
  g.lineTo(x - dir * 1.2 * s, y - 0.2 * s); g.lineTo(x - dir * 1.2 * s, y + 0.2 * s); g.lineTo(x - dir * 0.2 * s, y + 0.2 * s);
  g.lineTo(x - dir * 0.2 * s, y + 0.55 * s); g.closePath(); g.fill();
}
function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
