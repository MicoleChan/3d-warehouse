// Live simulation: deliveries come and go on schedule, picks deplete pick faces, orders flow
// waiting → picking → packed → shipped, pallets are replenished and put away. Visible in 3D and in the feed.
import { store, setBin, setOrder, logEvent, bump, newOrder, addQty } from '../core/store.js';
import { apptStatus } from '../core/ops.js';
import { BINS, DOORS } from '../core/layout.js';
import { putawayTarget } from '../core/intel.js';
import { binsOf, fill } from '../core/store.js';
import { replenish } from './jobs.js';
import { live } from '../core/rng.js';

export function startSim(app) {
  const W = app.world;
  const last = new Map(store.appts.map((a) => [a.id, apptStatus(a)]));
  let jobs = 0;
  const busySku = new Set();
  setInterval(() => {
    const now = Date.now();
    for (const a of store.appts) {
      const st = apptStatus(a, now), prev = last.get(a.id);
      if (prev && prev !== st) {
        if (st === 'atDoor') logEvent('truckIn', { door: a.door, party: a.party, pallets: a.pallets });
        if (st === 'done' && prev === 'atDoor') logEvent('truckOut', { door: a.door, party: a.party });
      }
      last.set(a.id, st);
    }
    W.syncDocks();
  }, 5000);

  function pickProgress() {
    const list = store.orders.filter((o) => o.status === 'picking');
    if (!list.length) return releaseOne();
    const o = live.pick(list);
    const line = o.lines[o.picked];
    if (line) {
      const s = store.skus[line.sku];
      const q = store.binQty[s.pick];
      if (store.binSku[s.pick] === s.i && q > 0) setBin(s.pick, s.i, Math.max(0, q - line.qty));
    }
    const n = o.picked + 1;
    bump('lines', 1);
    if (n >= o.lines.length) { setOrder(o, { picked: o.lines.length, status: 'packed' }); logEvent('packed', { order: o.id, customer: o.customer }); }
    else { setOrder(o, { picked: n }); if (n % 3 === 0) logEvent('pickDone', { order: o.id, n, total: o.lines.length }); }
  }
  function releaseOne() {
    const o = store.orders.filter((x) => x.status === 'waiting').sort((a, b) => a.cutoff - b.cutoff)[0];
    if (!o) return newOne();
    setOrder(o, { status: 'picking', picked: 0 }); logEvent('release', { order: o.id });
  }
  function shipOne() {
    const now = Date.now();
    const o = store.orders.filter((x) => x.status === 'packed').sort((a, b) => a.cutoff - b.cutoff)[0];
    if (!o || o.cutoff - now > 50 * 60e3) return pickProgress();
    setOrder(o, { status: 'shipped' }); bump('outbound', 1); logEvent('shipped', { order: o.id, customer: o.customer });
  }
  function newOne() { const o = newOrder(); logEvent('order', { order: o.id, lines: o.lines.length }); }
  function autoRepl() {
    if (jobs >= 2) return pickProgress();
    const s = store.skus.find((x) => !busySku.has(x.i) && BINS[x.pick].zone !== 'bulk' && fill(x.pick) < 0.12 && binsOf(x.i).length > 1);
    if (!s) return putawayOne();
    const reserve = binsOf(s.i).filter((b) => b !== s.pick);
    jobs++; busySku.add(s.i);
    replenish(app, s, reserve[reserve.length - 1], null, { quiet: true }).finally(() => { jobs--; busySku.delete(s.i); });
  }
  function putawayOne() {
    if (jobs >= 2) return pickProgress();
    const now = Date.now();
    const a = store.appts.find((x) => x.type === 'in' && apptStatus(x, now) === 'atDoor' && x.cats);
    if (!a) return pickProgress();
    const door = DOORS.find((d) => d.id === a.door);
    const pool = store.skus.filter((s) => a.cats.includes(s.cat) && !s.dead);
    const s = live.pick(pool);
    const qty = Math.max(s.upl, Math.round((s.upp * live.range(0.4, 0.9)) / s.upl) * s.upl);
    const tg = putawayTarget(s, qty);
    if (!tg) return;
    jobs++;
    W.agents.job({ from: { node: door.node }, to: { bin: tg.bin }, color: '#e8dcc4', speed: 7,
      onDrop: () => { addQty(tg.bin, s.i, qty); bump('inbound', 1); logEvent('putaway', { sku: s.i, bin: BINS[tg.bin].code }); } })
      .finally(() => { jobs--; });
  }
  const step = () => {
    const r = live.next();
    if (r < 0.4) pickProgress(); else if (r < 0.52) releaseOne(); else if (r < 0.64) shipOne(); else if (r < 0.72) newOne(); else if (r < 0.86) autoRepl(); else putawayOne();
  };
  const loop = () => { if (!document.hidden) step(); setTimeout(loop, live.range(4200, 8200)); };
  setTimeout(loop, 3500);
}
