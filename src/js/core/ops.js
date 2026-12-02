// Today's outbound orders and the dock appointment book. Generated around the visitor's current time,
// so the timeline is always "live" no matter when the demo is opened.
import { rng, pad } from './rng.js';
import { DOORS } from './layout.js';

export const MIN = 60e3, HOUR = 60 * MIN;
export const CUSTOMERS = ['Quillfield', 'Ferrow & Daughters', 'Lanternfold', 'Tidewell Home', 'Brindlewood', 'Oakhollow Supply', 'Saltmere', 'Vellumine', 'Northlit Studio', 'Corvida', 'Emberlane', 'Pellwick', 'Marrowby', 'Juniperline', 'Halloway Row', 'Wrenfield'];
export const CARRIERS = [
  { id: 'ternway', name: 'Ternway Parcel', door: 'D06' },
  { id: 'voltrail', name: 'Voltrail Express', door: 'D07' },
  { id: 'kodra', name: 'Kodra Freight', door: 'D08' },
  { id: 'oxbow', name: 'Oxbow Haulage', door: 'D09' },
  { id: 'maribel', name: 'Maribel Cargo', door: 'D10' },
];
export const SUPPLIERS = [
  { name: 'Kalevo Ceramics', cats: ['kitchen'] },
  { name: 'Northmere Textiles', cats: ['textile'] },
  { name: 'Brightpeak Outdoor', cats: ['outdoor'] },
  { name: 'Lumenhaus Tech', cats: ['tech'] },
  { name: 'Papyrine', cats: ['paper', 'toys'] },
  { name: 'Fennick Pet', cats: ['pet'] },
  { name: 'Aurel Care', cats: ['beauty'] },
];
const q15 = (t) => Math.round(t / (15 * MIN)) * 15 * MIN;
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function generateOps(skus, now = Date.now()) {
  const r = rng('ops/' + dayKey(new Date(now)));
  const win0 = q15(now - 7 * HOUR), win1 = q15(now + 9 * HOUR);

  // --- carrier cut-offs (outbound waves) ---
  const cutoffs = [-4.2, -1.6, 0.9, 2.4, 4.1, 6.3].map((h, k) => ({ t: q15(now + h * HOUR), carrier: CARRIERS[k % CARRIERS.length] }));

  // --- orders ---
  const pickable = skus.filter((s) => !s.dead);
  const orders = [];
  let seq = 48100 + r.int(0, 80);
  for (let k = 0; k < 38; k++) {
    const wave = cutoffs[Math.min(cutoffs.length - 1, Math.floor(k / 6.4))];
    const n = r.int(5, 12);
    const lines = []; const used = new Set();
    // Most orders come from one "neighbourhood" of the catalogue plus a few popular items.
    while (lines.length < n) {
      const s = r.weighted(pickable, (x) => x.lines + 0.4);
      if (used.has(s.i)) continue;
      used.add(s.i);
      lines.push({ sku: s.i, qty: s.upl * r.int(1, 3) });
    }
    const created = q15(wave.t - r.range(1.5, 5) * HOUR);
    const dt = wave.t - now;
    let status;
    if (dt < -0.5 * HOUR) status = 'shipped';
    else if (dt < 0) status = r.chance(0.7) ? 'shipped' : 'packed';
    else if (dt < 1.2 * HOUR) status = r.pick(['picking', 'packed', 'picking', 'waiting']);
    else if (dt < 3 * HOUR) status = r.chance(0.3) ? 'picking' : 'waiting';
    else status = 'waiting';
    orders.push({
      id: 'SO-' + (seq += r.int(3, 17)), customer: r.pick(CUSTOMERS), lines, created: Math.min(created, now - 20 * MIN),
      cutoff: wave.t, carrier: wave.carrier.id, door: wave.carrier.door, status,
      picked: status === 'picking' ? r.int(1, n - 1) : status === 'waiting' ? 0 : n, prio: r.chance(0.12),
    });
  }

  // --- dock appointments ---
  const appts = []; let ap = 3100 + r.int(0, 60);
  for (const d of DOORS) {
    const forced = ['D01', 'D02', 'D06', 'D07', 'D09'].includes(d.id);
    const list = [];
    const mk = (start, dur) => {
      const a = { id: 'AP-' + (ap += r.int(1, 9)), door: d.id, type: d.type, start: q15(start), end: q15(start + dur) };
      if (a.end <= a.start) a.end = a.start + 30 * MIN;
      if (d.type === 'in') {
        const sup = r.pick(SUPPLIERS);
        Object.assign(a, { party: sup.name, cats: sup.cats, pallets: r.int(8, 26), ref: 'PO-' + r.int(20410, 29980) });
      } else {
        const c = CARRIERS.find((x) => x.door === d.id) || CARRIERS[0];
        Object.assign(a, { party: c.name, pallets: r.int(6, 22), ref: 'TR-' + r.int(1100, 9800) });
      }
      return a;
    };
    const anchorStart = forced || r.chance(0.5) ? now - r.range(12, 45) * MIN : now + r.range(20, 70) * MIN;
    const anchor = mk(anchorStart, r.range(65, 105) * MIN);
    if (anchor.start > now && forced) anchor.start = q15(now - 20 * MIN);
    if (anchor.end <= now + 10 * MIN) anchor.end = q15(now + r.range(25, 60) * MIN);
    list.push(anchor);
    let cur = anchor.end;
    while (cur < win1) { const a = mk(cur + r.range(15, 70) * MIN, r.range(45, 95) * MIN); if (a.start >= win1) break; list.push(a); cur = a.end; }
    cur = anchor.start;
    while (cur > win0) { const dur = r.range(45, 95) * MIN; const a = mk(cur - r.range(15, 70) * MIN - dur, dur); if (a.end <= win0) break; list.unshift(a); cur = a.start; }
    appts.push(...list);
  }
  // One inbound truck is running late — visible on the timeline.
  const lateCand = appts.filter((a) => a.type === 'in' && a.start > now + 30 * MIN && a.start < now + 3 * HOUR);
  if (lateCand.length) lateCand[0].late = 35 * MIN;
  appts.sort((a, b) => a.start - b.start);
  return { orders, appts, win0, win1, cutoffs };
}

export function apptStatus(a, now = Date.now()) {
  if (a.forced) return a.forced;
  if (a.end <= now) return 'done';
  if (a.start <= now) return a.late && now < a.start + a.late ? 'late' : 'atDoor';
  if (a.start - 40 * MIN <= now) return 'arriving';
  return 'scheduled';
}
