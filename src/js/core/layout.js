// Physical layout of the fictional DC: zones, aisles, bins (bay x level locations), dock doors and the
// walking/driving graph used for every route in the app. Units are metres; x → east, z → south (docks).
import { pad } from './rng.js';

export const BAY = 2.7;          // bay width along the aisle
export const RACK_D = 1.1;       // rack depth
export const UNIT = 5.5;         // rack + 3 m aisle + rack + flue
// Compact layout: roughly half the floor area of the original building, no cold room, no truck yard.
export const BUILDING = { x0: -38.5, x1: 38.5, z0: -26, z1: 31 };
export const APRON = { z0: 31, z1: 37 };
export const Z = { front: 10, mid: -5.8, back: -20.6, depot: 14.2, dock: 26 };
export const X = { west: -35.4, east: 35.3, depot: -8 };

export const SECTIONS = {
  pick: { levels: 3, pitch: 1.5, bays: 4, z0: 7, maxH: 1.1 },
  bulk: { levels: 5, pitch: 1.7, bays: 4, z0: -7.8, maxH: 1.3 },
};

export const ZONES = [
  { id: 'receiving', x0: -36.5, x1: -10.8, z0: 13.8, z1: 29.6, tint: '#3b82f6' },
  { id: 'bulk', x0: -33.6, x1: 33.4, z0: -19.2, z1: -6.4, tint: '#7c8db5' },
  { id: 'pick', x0: -33.6, x1: 33.4, z0: -4.6, z1: 7.6, tint: '#f59e0b' },
  { id: 'packing', x0: -9.5, x1: 10.5, z0: 13.8, z1: 29.6, tint: '#2563eb' },
  { id: 'shipping', x0: 10.8, x1: 36.5, z0: 13.8, z1: 29.6, tint: '#10b981' },
];

export const AISLES = [];
for (let i = 0; i < 12; i++) {
  const x0 = -33 + UNIT * i;
  AISLES.push({ id: 'A' + pad(i + 1), kind: 'main', x: x0 + 2.6, rows: [x0 + 0.55, x0 + 4.65], x0 });
}

export const BINS = [];
export const RACK_ROWS = [];
function section(aisle, ai, key, bayOffset) {
  const s = SECTIONS[key];
  for (let side = 0; side < 2; side++) {
    RACK_ROWS.push({ x: aisle.rows[side], z0: s.z0, bays: s.bays, levels: s.levels, pitch: s.pitch, zone: key, aisle: aisle.id, side });
    for (let k = 0; k < s.bays; k++) {
      const z = s.z0 - 2.7 * (k + 0.5);
      const bay = bayOffset + 2 * k + side + 1;
      for (let l = 0; l < s.levels; l++) {
        BINS.push({
          i: BINS.length, code: `${aisle.id}-${pad(bay)}-${'ABCDE'[l]}`, aisle: aisle.id, ai, side, bay, level: l, zone: key,
          x: aisle.rows[side], z, y: l * s.pitch, w: 2.5, d: 1.0, maxH: s.maxH, slotH: s.pitch,
          face: side === 0 ? 1 : -1, ax: aisle.x, node: -1, dist: 0, cost: 0,
        });
      }
    }
  }
}
AISLES.forEach((a, ai) => {
  section(a, ai, 'pick', 0); section(a, ai, 'bulk', 8);
});

export const DOORS = [
  ...[-33.5, -28.5, -23.5, -18.5, -13.5].map((x, i) => ({ id: 'D' + pad(i + 1), x, type: 'in' })),
  ...[13.5, 18.5, 23.5, 28.5, 33.5].map((x, i) => ({ id: 'D' + pad(i + 6), x, type: 'out' })),
];

// ---------- graph ----------
export const NODES = [];
export const ADJ = [];
const keyMap = new Map();
export function N(x, z) {
  const k = x.toFixed(2) + ',' + z.toFixed(2);
  let id = keyMap.get(k);
  if (id === undefined) { id = NODES.length; NODES.push({ id, x, z }); ADJ.push([]); keyMap.set(k, id); }
  return id;
}
function E(a, b) {
  if (a === b || ADJ[a].some((e) => e.to === b)) return;
  const w = Math.hypot(NODES[a].x - NODES[b].x, NODES[a].z - NODES[b].z);
  ADJ[a].push({ to: b, w }); ADJ[b].push({ to: a, w });
}
const chain = (ids) => { for (let i = 1; i < ids.length; i++) E(ids[i - 1], ids[i]); };
const row = (xs, z) => chain([...new Set(xs)].sort((a, b) => a - b).map((x) => N(x, z)));
const col = (x, zs) => chain([...new Set(zs)].sort((a, b) => b - a).map((z) => N(x, z)));

const main = AISLES.filter((a) => a.kind === 'main');
const bayZ = (key) => Array.from({ length: SECTIONS[key].bays }, (_, k) => SECTIONS[key].z0 - 2.7 * (k + 0.5));
for (const a of main) col(a.x, [Z.front, ...bayZ('pick'), Z.mid, ...bayZ('bulk'), Z.back]);
row([...DOORS.map((d) => d.x), X.west, ...main.map((a) => a.x), X.depot, X.east], Z.front);
row([X.west, ...main.map((a) => a.x), X.east], Z.mid);
row([X.west, ...main.map((a) => a.x), X.east], Z.back);
col(X.west, [Z.front, Z.mid, Z.back]);
col(X.east, [Z.front, Z.mid, Z.back]);
for (const d of DOORS) { col(d.x, [Z.front, Z.dock]); d.node = N(d.x, Z.dock); }
col(X.depot, [Z.front, Z.depot]);
export const DEPOT = N(X.depot, Z.depot);
for (const b of BINS) b.node = N(b.ax, b.z);

// Packing stations (visual + picker homes) and floor staging lanes.
export const PACK_STATIONS = Array.from({ length: 8 }, (_, i) => ({ x: -6 + (i % 4) * 4.8, z: 19 + Math.floor(i / 4) * 6 }));
