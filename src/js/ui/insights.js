// Inventory intelligence ("demo AI" = rules + statistics): low stock, overstock, dead stock and slotting,
// each with an action that visibly changes the 3D warehouse.
import { h, icon, clear } from './dom.js';
import { t, tr, num, plural } from './i18n.js';
import { store, setBin, addQty, setTag, setPick, logEvent, bump, addAppt } from '../core/store.js';
import { BINS, DOORS } from '../core/layout.js';
import { lowStock, overStock, deadStock, slotting, putawayTarget, freeBulkFar, skuStats } from '../core/intel.js';
import { SUPPLIERS, MIN, apptStatus } from '../core/ops.js';
import { sparkline } from './charts.js';
import { replenish } from './jobs.js';
import { openDrawer } from './overlay.js';
import { live } from '../core/rng.js';



export function openInsights(app, tab = 'low') {
  const body = h('div.aip');
  const tabsEl = h('div.aitabs');
  const listEl = h('div.ailist');
  const done = new Map();
  const prevHeat = app.heat;
  body.append(h('div.aitag', icon('spark'), t('ai.tag')), h('p.lead', t('ai.lead')), tabsEl, listEl);
  let data = {}, total = {};
  function load() {
    const all = { low: lowStock(), over: overStock(), dead: deadStock(), slot: slotting() };
    total = Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v.length]));
    data = { low: all.low.slice(0, 10), over: all.over.slice(0, 8), dead: all.dead.slice(0, 8), slot: all.slot.slice(0, 8) };
  }
  function renderTabs() {
    clear(tabsEl).append(...['low', 'over', 'dead', 'slot'].map((k) => h('button.aitab', { class: tab === k ? 'is-on' : '', onclick: () => setTab(k) }, h('b', String(total[k])), h('span', t('ai.' + k)))));
  }
  function setTab(k) {
    tab = k; renderTabs(); renderList();
    if (k === 'slot') { if (!app.heat) app.setHeat(true, true); }
    else if (app.heat !== prevHeat) app.setHeat(prevHeat, true);
    focusTab();
  }
  function focusTab() {
    app.clearFocus(true);
    const bins = new Set();
    for (const it of data[tab]) { if (it.sku) bins.add(it.sku.pick); if (it.from != null) bins.add(it.from); if (it.to != null) bins.add(it.to); if (it.bins) it.bins.forEach((b) => bins.add(b)); }
    // Slotting reads best on the raw heat map; the other lists dim everything but their bins.
    if (tab === 'slot') { app.world.home(); return; }
    if (bins.size) {
      app.world.setDim((i) => bins.has(i));
      app.world.flyToPoints([...bins].map((b) => BINS[b]), { el: 0.78, pad: 1.15, maxZoom: 2.4 });
    }
  }
  function renderList() {
    clear(listEl);
    const doneHere = [...done.values()].filter((d) => d.tab === tab);
    for (const d of doneHere) listEl.append(d.el);
    const items = data[tab].filter((it) => !done.has(keyOf(it)));
    if (!items.length && !doneHere.length) { listEl.append(h('div.empty-note', icon('check'), t('ai.empty'))); return; }
    for (const it of items) listEl.append(card(it));
  }
  const keyOf = (it) => `${tab}:${it.sku.i}:${it.kind || ''}`;
  function card(it) {
    const s = it.sku, st = it.st || skuStats(s);
    const bin = it.from != null && tab === 'slot' ? it.from : s.pick;
    let text, btnLabel, act;
    if (tab === 'low' && it.kind === 'po') { text = t('ai.po', { pallets: { n: it.pallets, w: 'pallet' }, units: { n: it.units, w: 'unit' }, lead: s.lead }); btnLabel = t('ai.poBtn'); act = () => doPO(it); }
    else if (tab === 'low') { text = t('ai.repl', { pct: Math.round(st.pickFill * 100), bin: BINS[it.from].code }); btnLabel = t('ai.replBtn'); act = () => doRepl(it); }
    else if (tab === 'over') { text = t('ai.overText', { cover: Math.round(st.cover), pallets: { n: it.pallets, w: 'pallet' } }); btnLabel = t('ai.overBtn'); act = () => doReturn(it); }
    else if (tab === 'dead') { text = t('ai.deadText', { qty: { n: st.qty, w: 'unit' }, dist: Math.round(BINS[s.pick].dist) }); btnLabel = t('ai.deadBtn'); act = () => doClear(it); }
    else { text = t('ai.slotText', { far: Math.round(BINS[it.from].dist), near: Math.round(BINS[it.to].dist), other: it.other ? tr(it.other.name) : t('ai.slotEmpty') }); btnLabel = it.other ? t('ai.slotBtn') : t('ai.slotMove'); act = () => doSlot(it); }
    const res = h('div.icard-res');
    const btn = h('button.btn.sm.primary', { onclick: async (e) => {
      e.stopPropagation();
      btn.disabled = true; btn.classList.add('is-busy'); btn.textContent = t('ai.working');
      const msg = await act();
      el.classList.add('is-done');
      clear(res).append(icon('check'), h('span', msg));
      btn.remove();
      done.set(keyOf(it), { tab, el });
      app.refreshInsights();
      setTimeout(() => { load(); renderTabs(); }, 400);
    } }, btnLabel);
    const el = h('div.icard', { onclick: () => { app.world.select(bin); app.world.flyToBin(bin); } },
      h('div.icard-h', h('b', tr(s.name)), h('span.code', BINS[bin].code)),
      h('div.icard-m', t('ai.onHand', { qty: num(st.qty), rop: num(st.rop), cover: isFinite(st.cover) ? num(st.cover, st.cover < 10 ? 1 : 0) : '∞' })),
      h('div.icard-c', sparkline(s.series, st.fc.daily, { w: 220, h: 30 }), h('span.muted.small', t('ai.fc', { n: num(Math.round(st.fc.daily.slice(0, 14).reduce((a, b) => a + b, 0))) }))),
      h('div.icard-s', icon('spark'), h('span', text), tab === 'slot' ? h('em', t('ai.slotGain', { km: num(it.gain / 1000, 1) })) : null),
      h('div.icard-f', h('span.vel', { class: 'v-' + s.velocity }, s.velocity), btn),
      res);
    return el;
  }
  const W = () => app.world;
  async function doPO(it) {
    const s = it.sku;
    const doors = DOORS.filter((d) => d.type === 'in');
    const busyNow = Date.now();
    const door = doors.find((d) => !store.appts.some((a) => a.door === d.id && apptStatus(a, busyNow) === 'atDoor')) || doors[doors.length - 1];
    const sup = SUPPLIERS.find((x) => x.cats.includes(s.cat)) || SUPPLIERS[0];
    const ref = 'PO-' + live.int(30100, 39800);
    logEvent('po', { sku: s.i, pallets: it.pallets });
    W().flyToDoor(door.id);
    const now = Date.now();
    addAppt({ id: 'AP-' + live.int(4100, 4999), door: door.id, type: 'in', start: now, end: now + 45 * MIN, party: sup.name, cats: sup.cats, pallets: it.pallets, ref, user: true });
    W().openDoor(door.id, true);
    logEvent('truckIn', { door: door.id, party: sup.name, pallets: it.pallets });
    const jobs = [];
    let left = it.pallets;
    for (let k = 0; k < Math.min(2, it.pallets); k++) {
      const target = k === 0 ? null : putawayTarget(s, s.upp * 2);
      const dest = k === 0 ? s.pick : target && target.bin;
      if (dest == null) break;
      left--;
      jobs.push(new Promise((r) => setTimeout(r, k * 900)).then(() => W().agents.job({ from: { node: door.node }, to: { bin: dest }, color: '#bfcadb', speed: 16,
        onDrop: () => { if (k === 0) addQty(dest, s.i, s.upp - store.binQty[dest]); else setBin(dest, s.i, s.upp); W().pulseBin(dest); bump('inbound', 1); } })));
    }
    if (jobs.length) W().flyToPoints([{ x: door.x, z: 31 }, BINS[s.pick]], { el: 0.8, pad: 1.2, maxZoom: 3 });
    await Promise.all(jobs);
    for (; left > 0; left--) { const tg = putawayTarget(s, s.upp * 2); if (!tg) break; setBin(tg.bin, s.i, s.upp); W().pulseBin(tg.bin); bump('inbound', 1); }
    return t('ai.poDone', { ref, door: door.id });
  }
  async function doRepl(it) { await replenish(app, it.sku, it.from); return t('ai.replDone', { bin: BINS[it.from].code }); }
  async function doReturn(it) {
    const s = it.sku;
    const out = DOORS.find((d) => d.id === 'D10');
    W().flyToPoints([...it.bins.map((b) => BINS[b]), { x: out.x, z: 29 }], { el: 0.85, pad: 1.2, maxZoom: 3 });
    const jobs = it.bins.slice(0, 5).map((b, k) => new Promise((r) => setTimeout(r, k * 700)).then(() => W().agents.job({ from: { bin: b }, to: { node: out.node }, color: '#bfcadb', speed: 16, onPick: () => setBin(b, s.i, 0) })));
    await Promise.all(jobs);
    logEvent('ret', { sku: s.i, pallets: it.bins.length });
    return t('ai.overDone', { pallets: { n: it.bins.length, w: 'pallet' }, n: it.bins.length });
  }
  async function doClear(it) {
    const s = it.sku, from = s.pick;
    const [to] = freeBulkFar(1);
    if (to == null) return t('scan.full');
    const qty = store.binQty[from];
    W().flyToPoints([BINS[from], BINS[to]], { el: 0.8, pad: 1.2, maxZoom: 3 });
    await W().agents.job({ from: { bin: from }, to: { bin: to }, color: '#8b7cf6', speed: 16,
      onPick: () => setBin(from, s.i, 0),
      onDrop: () => { setBin(to, s.i, qty); setTag(to, 1); setPick(s.i, to); W().pulseBin(to, '#8b7cf6'); } });
    logEvent('clear', { sku: s.i, bin: BINS[to].code });
    return t('ai.deadDone', { bin: BINS[to].code });
  }
  async function doSlot(it) {
    const A = it.sku, B = it.other, from = it.from, to = it.to;
    const qA = store.binQty[from], qB = B ? store.binQty[to] : 0;
    W().flyToPoints([BINS[from], BINS[to]], { el: 0.85, pad: 1.25, maxZoom: 3 });
    const jobs = [W().agents.job({ from: { bin: from }, to: { bin: to }, color: '#ffd07a', speed: 16,
      onPick: () => setBin(from, A.i, 0), onDrop: () => { setBin(to, A.i, qA); setPick(A.i, to); W().pulseBin(to); } })];
    if (B) jobs.push(new Promise((r) => setTimeout(r, 500)).then(() => W().agents.job({ from: { bin: to }, to: { bin: from }, color: '#6b3a78', speed: 16,
      onPick: () => { if (store.binSku[to] === B.i) setBin(to, B.i, 0); }, onDrop: () => { setBin(from, B.i, qB); setPick(B.i, from); } })));
    await Promise.all(jobs);
    logEvent('swap', { sku: A.i, bin: BINS[to].code });
    return t('ai.slotDone', { bin: BINS[to].code, m: Math.round(BINS[from].dist - BINS[to].dist) });
  }
  load(); renderTabs(); renderList();
  if (tab === 'slot' && !app.heat) app.setHeat(true, true);
  openDrawer({ key: 'tool:insights', eyebrow: t('tools.insights'), title: t('ai.title'), body, onClose: () => { if (app.heat !== prevHeat) app.setHeat(prevHeat, true); app.clearFocus(); app.toolClosed('insights'); } });
  focusTab();
}
