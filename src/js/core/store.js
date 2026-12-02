// In-memory state + a per-visitor sandbox in localStorage. All mutations go through here and emit events.
import { generateCatalog } from './catalog.js';
import { generateOps, apptStatus, dayKey, MIN } from './ops.js';
import { BINS } from './layout.js';
import { live } from './rng.js';
import { maybeYield } from './perf.js';

const KEY = 'warehouse:v1';
const listeners = new Map();
export function on(evt, fn) {
  if (!listeners.has(evt)) listeners.set(evt, new Set());
  listeners.get(evt).add(fn);
  return () => listeners.get(evt).delete(fn);
}
export function emit(evt, data) { const s = listeners.get(evt); if (s) for (const fn of [...s]) fn(data); }

export const store = {
  skus: [], binSku: null, binQty: null, binTag: null, orders: [], appts: [], events: [], extra: [],
  counters: { inbound: 0, outbound: 0, lines: 0, scans: 0, errors: 0 }, base: {}, win0: 0, win1: 0, cutoffs: [],
  prefs: { heat: false, lang: null }, day: dayKey(),
};

let saveT = 0;
export function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    try {
      const data = {
        v: 1, day: store.day,
        bins: { sku: Array.from(store.binSku), qty: Array.from(store.binQty), tag: Array.from(store.binTag) },
        pick: store.skus.map((s) => s.pick),
        orders: Object.fromEntries(store.orders.map((o) => [o.id, [o.status, o.picked]])),
        user: store.orders.filter((o) => o.user),
        extra: store.extra, events: store.events.slice(0, 40), counters: store.counters, prefs: store.prefs,
      };
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch (e) { /* private mode: the sandbox just lives in memory */ }
  }, 400);
}
export function resetSandbox() {
  try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
  location.reload();
}

export async function initStore() {
  const cat = await generateCatalog();
  await maybeYield();
  store.skus = cat.skus;
  store.binSku = cat.binSku; store.binQty = cat.binQty; store.binTag = new Uint8Array(BINS.length);
  const ops = generateOps(store.skus);
  await maybeYield();
  Object.assign(store, { orders: ops.orders, appts: ops.appts, win0: ops.win0, win1: ops.win1, cutoffs: ops.cutoffs });

  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { saved = null; }
  if (saved && saved.v === 1 && saved.bins && saved.bins.sku.length === BINS.length) {
    store.binSku.set(saved.bins.sku); store.binQty.set(saved.bins.qty);
    if (saved.bins.tag) store.binTag.set(saved.bins.tag);
    idxDirty = true;
    if (saved.pick) saved.pick.forEach((b, i) => { if (store.skus[i] && b >= 0) store.skus[i].pick = b; });
    if (saved.prefs) Object.assign(store.prefs, saved.prefs);
    if (saved.day === store.day) {
      for (const o of store.orders) { const st = saved.orders && saved.orders[o.id]; if (st) { o.status = st[0]; o.picked = st[1]; } }
      if (saved.user) store.orders.unshift(...saved.user);
      store.extra = saved.extra || [];
      store.appts.push(...store.extra); store.appts.sort((a, b) => a.start - b.start);
      store.events = saved.events || [];
      Object.assign(store.counters, saved.counters || {});
    }
  }
  // Baseline "today" numbers from the generated day, user/sim activity is added on top.
  const now = Date.now();
  const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
  store.base = {
    inbound: store.appts.filter((a) => a.type === 'in' && a.start >= dayStart && apptStatus(a, now) === 'done').reduce((s, a) => s + a.pallets, 0) + 46,
    outbound: store.orders.filter((o) => o.status === 'shipped').length + 212,
    lines: store.orders.reduce((s, o) => s + o.picked, 0) + 1840,
  };
  if (!store.events.length) seedEvents(now);
  return store;
}

function seedEvents(now) {
  const ev = [];
  const done = store.appts.filter((a) => a.type === 'in' && a.start < now).slice(-3);
  for (const a of done) ev.push({ t: Math.min(now - 3 * MIN, a.start + 4 * MIN), k: 'truckIn', v: { door: a.door, party: a.party, pallets: a.pallets } });
  const shipped = store.orders.filter((o) => o.status === 'shipped').slice(-3);
  for (const o of shipped) ev.push({ t: Math.min(now - 2 * MIN, o.cutoff - 12 * MIN), k: 'shipped', v: { order: o.id, customer: o.customer } });
  const picking = store.orders.filter((o) => o.status === 'picking').slice(0, 3);
  for (const [k, o] of picking.entries()) ev.push({ t: now - (k + 1) * 95e3, k: 'pickDone', v: { order: o.id, n: o.picked, total: o.lines.length } });
  store.events = ev.sort((a, b) => b.t - a.t);
}

// ---------- selectors ----------
export const counters = () => ({
  inbound: store.base.inbound + store.counters.inbound,
  outbound: store.base.outbound + store.counters.outbound,
  lines: store.base.lines + store.counters.lines,
  accuracy: 99.72 - Math.min(0.4, store.counters.errors * 0.03),
});
let idxDirty = true, qtyIdx = null, binIdx = null;
function reindex() {
  qtyIdx = new Float64Array(store.skus.length); binIdx = store.skus.map(() => []);
  for (let b = 0; b < BINS.length; b++) { const s = store.binSku[b]; if (s >= 0) { qtyIdx[s] += store.binQty[b]; binIdx[s].push(b); } }
  idxDirty = false;
}
export function onHand(skuI) { if (idxDirty) reindex(); return qtyIdx[skuI]; }
export function binsOf(skuI) {
  if (idxDirty) reindex();
  const pick = store.skus[skuI].pick;
  return binIdx[skuI].slice().sort((a, b) => (a === pick ? -1 : b === pick ? 1 : BINS[a].cost - BINS[b].cost));
}
export function capacity() {
  const z = { pick: [0, 0], bulk: [0, 0] };
  let used = 0;
  for (const b of BINS) { z[b.zone][1]++; if (store.binSku[b.i] >= 0 && store.binQty[b.i] > 0) { z[b.zone][0]++; used++; } }
  return { used, total: BINS.length, pct: (used / BINS.length) * 100, zones: z };
}
export const fill = (b) => { const s = store.binSku[b]; return s < 0 ? 0 : Math.min(1, store.binQty[b] / store.skus[s].upp); };
export const skuAt = (b) => (store.binSku[b] >= 0 ? store.skus[store.binSku[b]] : null);

// ---------- mutations ----------
export function logEvent(k, v = {}) {
  store.events.unshift({ t: Date.now(), k, v });
  if (store.events.length > 60) store.events.length = 60;
  emit('event', store.events[0]); save();
}
export function setBin(b, sku, qty) {
  idxDirty = true;
  store.binSku[b] = qty > 0 ? sku : -1; store.binQty[b] = Math.max(0, Math.round(qty));
  if (qty <= 0) store.binTag[b] = 0;
  emit('bins', [b]); save();
}
export function addQty(b, sku, dq) {
  const q = (store.binSku[b] === sku ? store.binQty[b] : 0) + dq;
  setBin(b, sku, q);
}
export function bump(key, n = 1) { store.counters[key] = (store.counters[key] || 0) + n; emit('counters'); save(); }
export function setOrder(o, patch) { Object.assign(o, patch); emit('orders', o); save(); }
export function addAppt(a) {
  store.extra.push(a); store.appts.push(a); store.appts.sort((x, y) => x.start - y.start);
  emit('appts', a); save();
}
export function setTag(b, tag) { store.binTag[b] = tag; emit('bins', [b]); save(); }
export function setPref(k, v) { store.prefs[k] = v; emit('pref:' + k, v); save(); }
export function setPick(skuI, bin) { store.skus[skuI].pick = bin; idxDirty = true; save(); }

// New customer order (the live sim sends these in).
export function newOrder() {
  const pickable = store.skus.filter((s) => !s.dead);
  const n = live.int(5, 11); const used = new Set(); const lines = [];
  while (lines.length < n) {
    const s = live.weighted(pickable, (x) => x.lines + 0.4);
    if (used.has(s.i)) continue; used.add(s.i); lines.push({ sku: s.i, qty: s.upl * live.int(1, 3) });
  }
  const now = Date.now();
  const next = store.cutoffs.find((c) => c.t > now + 45 * MIN) || store.cutoffs[store.cutoffs.length - 1];
  const o = { id: 'SO-' + live.int(49100, 49990), customer: live.pick(['Quillfield', 'Lanternfold', 'Saltmere', 'Corvida', 'Emberlane', 'Wrenfield', 'Vellumine']), lines, created: now, cutoff: next.t, carrier: next.carrier.id, door: next.carrier.door, status: 'waiting', picked: 0, user: true };
  store.orders.unshift(o);
  emit('orders', o); save();
  return o;
}
