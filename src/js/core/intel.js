// "Demo AI" = transparent rules + statistics that run in the browser:
// seasonal-naive forecast with a damped linear trend, safety stock, days of cover, ABC slotting.
import { BINS } from './layout.js';
import { store, onHand, binsOf, fill } from './store.js';
import { avg } from './rng.js';
import { yieldTask } from './perf.js';

export function forecast(series, h = 14) {
  const n = series.length;
  const last = series.slice(n - 56);
  const m = avg(last);
  if (m < 1e-3) return { daily: new Array(h).fill(0), total: 0, mean: 0, sd: 0, trend: 0 };
  const idx = new Array(7).fill(0), cnt = new Array(7).fill(0);
  for (let i = 0; i < 56; i++) { const k = (n - 56 + i) % 7; idx[k] += last[i]; cnt[k]++; }
  for (let k = 0; k < 7; k++) idx[k] = Math.max(0.25, idx[k] / cnt[k] / m);
  const ys = []; for (let i = n - 28; i < n; i++) ys.push(series[i] / idx[i % 7]);
  const xm = 13.5, ym = avg(ys);
  let sxy = 0, sxx = 0;
  ys.forEach((y, x) => { sxy += (x - xm) * (y - ym); sxx += (x - xm) ** 2; });
  const b = sxy / sxx, a = ym - b * xm;
  const level = 0.6 * (a + b * 27) + 0.4 * avg(ys.slice(-14));
  let rss = 0; ys.forEach((y, x) => { rss += (y - (a + b * x)) ** 2; });
  const sd = Math.sqrt(rss / 26);
  const daily = [];
  for (let k = 1; k <= h; k++) daily.push(Math.max(0, (level + b * k * 0.7) * idx[(n - 1 + k) % 7]));
  const total = daily.reduce((s, x) => s + x, 0);
  return { daily, total, mean: total / h, sd, trend: b / Math.max(level, 0.1) };
}

const fcCache = new Map();
export function skuStats(s) {
  let fc = fcCache.get(s.i);
  if (!fc) { fc = forecast(s.series, 28); fcCache.set(s.i, fc); }
  const qty = onHand(s.i);
  const daily = fc.mean;
  const ss = Math.round(1.65 * Math.max(fc.sd, Math.sqrt(daily)) * Math.sqrt(s.lead));
  const rop = Math.round(daily * s.lead + ss);
  const cover = daily > 0.01 ? qty / daily : Infinity;
  const last60 = s.series.slice(-60).reduce((a, x) => a + x, 0);
  const pickFill = fill(s.pick);
  const reserve = binsOf(s.i).length - 1;
  const keep = Math.ceil((daily * 60) / s.upp) + 1;
  const excess = Math.max(0, reserve - keep);
  let status = 'ok';
  if (s.dead || (last60 === 0 && qty > 0)) status = 'dead';
  else if (qty < rop) status = 'low';
  else if (excess >= 2 && cover > 120) status = 'over';
  return { fc, qty, daily, ss, rop, cover, status, pickFill, last60, heat: s.lines, reserve, keep, excess };
}

// Low stock: order more (PO) or replenish the pick face from reserve.
export function lowStock() {
  const out = [];
  for (const s of store.skus) {
    const st = skuStats(s);
    const reserve = binsOf(s.i).filter((b) => b !== s.pick);
    if (st.status === 'low') {
      const need = st.fc.daily.slice(0, s.lead + 14).reduce((a, x) => a + x, 0) + st.ss - st.qty;
      const pallets = Math.max(1, Math.ceil(need / s.upp));
      out.push({ kind: 'po', sku: s, st, pallets, units: pallets * s.upp, urgency: st.qty / Math.max(1, st.rop) });
    } else if (st.status !== 'dead' && st.pickFill < 0.18 && reserve.length) {
      out.push({ kind: 'repl', sku: s, st, from: reserve[reserve.length - 1], urgency: 0.5 + st.pickFill });
    }
  }
  return out.sort((a, b) => a.urgency - b.urgency);
}
export function overStock() {
  return store.skus.map((s) => ({ sku: s, st: skuStats(s) })).filter((x) => x.st.status === 'over')
    .map((x) => { const reserve = binsOf(x.sku.i).filter((b) => b !== x.sku.pick); return { ...x, bins: reserve.slice(x.st.keep), pallets: x.st.excess }; })
    .filter((x) => x.pallets > 0).sort((a, b) => b.st.cover - a.st.cover);
}
export function deadStock() {
  return store.skus.map((s) => ({ sku: s, st: skuStats(s) })).filter((x) => x.st.status === 'dead' && store.binTag[x.sku.pick] !== 1 && BINS[x.sku.pick].zone === 'pick')
    .sort((a, b) => b.st.qty - a.st.qty);
}

// Slotting: fast movers far from packing ↔ slow movers (or empty slots) close to packing.
export function slotting() {
  const pick = BINS.filter((b) => b.zone === 'pick');
  const costs = pick.map((b) => b.cost).sort((a, b) => a - b);
  const p = (q) => costs[Math.floor(q * (costs.length - 1))];
  const far = p(0.55), near = p(0.3);
  const used = new Set(); const out = [];
  const fast = store.skus.filter((s) => s.velocity === 'A' && BINS[s.pick].zone === 'pick' && BINS[s.pick].cost > far).sort((a, b) => b.lines * BINS[b.pick].cost - a.lines * BINS[a.pick].cost);
  for (const s of fast) {
    const from = BINS[s.pick];
    let best = null, bestGain = 0;
    for (const b of pick) {
      if (b.cost > near || used.has(b.i) || b.i === from.i) continue;
      const other = store.binSku[b.i];
      const o = other >= 0 ? store.skus[other] : null;
      if (o && (o.velocity === 'A' || o.pick !== b.i)) continue;
      const d = (from.cost - b.cost) * 2;
      const gain = d * s.lines - (o ? d * o.lines : 0) - (o ? 6 : 0);
      if (gain > bestGain) { bestGain = gain; best = { b, o }; }
    }
    if (best && bestGain > 60) {
      used.add(best.b.i); used.add(from.i);
      out.push({ sku: s, from: from.i, to: best.b.i, other: best.o, gain: bestGain, metres: Math.round(from.cost - best.b.cost) });
    }
    if (out.length >= 8) break;
  }
  return out;
}

// Putaway rule used by the scanner: velocity → distance to packing.
export function putawayTarget(s, qty) {
  const pickFree = s.upp - (store.binSku[s.pick] === s.i ? store.binQty[s.pick] : 0);
  if (qty <= pickFree) return { bin: s.pick, rule: 'topup' };
  const home = BINS[s.pick];
  const free = BINS.filter((b) => store.binSku[b.i] < 0 && true);
  if (!free.length) return null;
  let score;
  if (s.velocity === 'A') score = (b) => b.cost;
  else if (s.velocity === 'B') score = (b) => (b.zone === 'bulk' ? 0 : 60) + Math.abs(b.ai - home.ai) * 5.5 + b.level * 2;
  else score = (b) => (b.zone === 'bulk' ? 0 : 200) - b.level * 6 + Math.abs(b.ai - home.ai) * 2 - b.cost * 0.05;
  free.sort((a, b) => score(a) - score(b));
  return { bin: free[0].i, rule: 'vel' + s.velocity };
}
export function freeBulkFar(n) {
  return BINS.filter((b) => b.zone === 'bulk' && store.binSku[b.i] < 0).sort((a, b) => b.level * 10 + b.dist - (a.level * 10 + a.dist)).slice(0, n).map((b) => b.i);
}

// Badge count for the insights tool, computed in four slices so it never costs a long task.
export async function insightCountAsync() {
  let n = lowStock().length; await yieldTask();
  n += overStock().length; await yieldTask();
  n += deadStock().length; await yieldTask();
  return n + slotting().length;
}
