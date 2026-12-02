// Inventory view: every SKU with filters, sorting and a 90-day sparkline + forecast.
import { h, icon, clear } from '../ui/dom.js';
import { t, tr, num, plural } from '../ui/i18n.js';
import { store, capacity } from '../core/store.js';
import { BINS } from '../core/layout.js';
import { CATEGORIES } from '../core/catalog.js';
import { skuStats } from '../core/intel.js';
import { sparkline } from '../ui/charts.js';
import { yieldTask } from '../core/perf.js';

export function mountInventory(el, app) {
  const f = { q: '', status: 'all', vel: new Set(), cat: 'all', sort: 'status', dir: 1 };
  const stats = new Map();
  const S = (s) => { let v = stats.get(s.i); if (!v) { v = skuStats(s); stats.set(s.i, v); } return v; };
  const head = h('div.view-head');
  const cards = h('div.statcards');
  const filters = h('div.filters');
  const table = h('div.table-wrap');
  el.append(head, cards, filters, table);
  const ORDER = { low: 0, dead: 1, over: 2, ok: 3 };
  let renderToken = 0;

  function renderHead() {
    const cap = capacity();
    let units = 0; const cnt = { low: 0, over: 0, dead: 0, ok: 0 }; const covers = [];
    for (const s of store.skus) { const st = S(s); units += st.qty; cnt[st.status]++; if (isFinite(st.cover)) covers.push(st.cover); }
    covers.sort((a, b) => a - b);
    clear(head).append(h('div', h('h1.view-title', t('inv.title')), h('p.view-sub', t('inv.sub', { skus: { n: store.skus.length, w: 'sku' }, used: num(cap.used), total: num(cap.total) }))));
    const c = (l, v, cls, st) => h('button.statcard', { class: (cls || '') + (f.status === st ? ' is-on' : ''), onclick: st ? () => { f.status = f.status === st ? 'all' : st; renderAll(); } : null }, h('span.lbl', l), h('b', v));
    clear(cards).append(
      c(t('inv.units'), num(units)), c(t('status.low'), num(cnt.low), 'st-low', 'low'), c(t('status.over'), num(cnt.over), 'st-over', 'over'),
      c(t('status.dead'), num(cnt.dead), 'st-dead', 'dead'), c(t('inv.cover'), `${num(covers[Math.floor(covers.length / 2)] || 0, 0)} ${t('inv.days')}`));
  }
  function renderFilters() {
    const q = h('div.search-field', icon('search'), h('input', { type: 'search', placeholder: t('inv.search'), 'aria-label': t('inv.search'), value: f.q, oninput: (e) => { f.q = e.target.value; renderTable(); } }));
    const seg = h('div.seg.sm', ['all', 'low', 'ok', 'over', 'dead'].map((k) => h('button', { class: f.status === k ? 'is-on' : '', onclick: () => { f.status = k; renderAll(); } }, k === 'all' ? t('inv.all') : t('status.' + k))));
    const vel = h('div.chips', ['A', 'B', 'C'].map((v) => h('button.chip.vel-chip', { class: (f.vel.has(v) ? 'is-on ' : '') + 'v-' + v, onclick: () => { f.vel.has(v) ? f.vel.delete(v) : f.vel.add(v); renderFilters(); renderTable(); } }, v)));
    const cat = h('select.select', { 'aria-label': t('inv.allCats'), onchange: (e) => { f.cat = e.target.value; renderTable(); } },
      h('option', { value: 'all' }, t('inv.allCats')), Object.entries(CATEGORIES).map(([k, c]) => h('option', { value: k, selected: f.cat === k }, tr(c))));
    clear(filters).append(q, seg, vel, cat);
  }
  function rows() {
    const qs = f.q.trim().toLowerCase();
    let list = store.skus.filter((s) => {
      const st = S(s);
      if (f.status !== 'all' && st.status !== f.status) return false;
      if (f.vel.size && !f.vel.has(s.velocity)) return false;
      if (f.cat !== 'all' && s.cat !== f.cat) return false;
      if (qs && !`${s.code} ${s.bar} ${s.name.en} ${s.name.ru}`.toLowerCase().includes(qs)) return false;
      return true;
    });
    const key = {
      status: (s) => ORDER[S(s).status] * 1e6 + S(s).cover,
      qty: (s) => S(s).qty, cover: (s) => (isFinite(S(s).cover) ? S(s).cover : 1e9), demand: (s) => S(s).daily, sku: (s) => s.code, product: (s) => tr(s.name), abc: (s) => s.velocity, loc: (s) => BINS[s.pick].code, rop: (s) => S(s).rop,
    }[f.sort];
    list.sort((a, b) => { const x = key(a), y = key(b); return (x > y ? 1 : x < y ? -1 : 0) * f.dir; });
    return list;
  }
  function renderTable() {
    const list = rows();
    const th = (k, label, cls = '') => h('button.th', { class: cls + (f.sort === k ? ' is-sort' + (f.dir < 0 ? ' desc' : '') : ''), onclick: () => { if (f.sort === k) f.dir *= -1; else { f.sort = k; f.dir = k === 'qty' || k === 'demand' ? -1 : 1; } renderTable(); } }, label);
    const grid = h('div.tbl');
    grid.append(h('div.tr.thead',
      th('sku', t('col.sku')), th('product', t('col.product')), th('abc', t('col.abc'), 'c'), th('loc', t('col.loc')), th('qty', t('col.qty'), 'r'),
      th('rop', t('col.rop'), 'r'), th('cover', t('col.cover'), 'r'), th('demand', t('col.demand')), th('status', t('col.status'))));
    const row = (s) => {
      const st = S(s);
      return h('div.tr', { onclick: () => app.locateSku(s.i) },
        h('span.td.code', s.code),
        h('span.td.prod', h('b', tr(s.name)), h('span.muted', tr(CATEGORIES[s.cat]))),
        h('span.td.c', h('span.vel', { class: 'v-' + s.velocity }, s.velocity)),
        h('span.td', h('span.loc-chip', BINS[s.pick].code)),
        h('span.td.r.num', num(st.qty)),
        h('span.td.r.num.muted', num(st.rop)),
        h('span.td.r.num', isFinite(st.cover) ? `${num(st.cover, st.cover < 10 ? 1 : 0)} ${t('inv.days')}` : '—'),
        h('span.td.sp', sparkline(s.series, st.fc.daily, { w: 120, h: 26, color: st.status === 'low' ? 'var(--crit)' : st.status === 'dead' ? 'var(--violet)' : 'var(--text-2)' })),
        h('span.td', h('span.pill', { class: 'st-' + st.status }, t('status.' + st.status))));
    };
    // First screenful now, the rest in slices so a 400-row table never blocks the main thread.
    const token = ++renderToken;
    const first = document.createDocumentFragment();
    for (const s of list.slice(0, 40)) first.append(row(s));
    grid.append(first);
    (async () => {
      for (let i = 40; i < list.length; i += 60) {
        await yieldTask();
        if (token !== renderToken || !grid.isConnected) return;
        const frag = document.createDocumentFragment();
        for (const s of list.slice(i, i + 60)) frag.append(row(s));
        grid.append(frag);
      }
    })();
    clear(table).append(h('div.tcount', t('inv.shown', { n: list.length })), grid);
  }
  const renderAll = () => { renderHead(); renderFilters(); renderTable(); };
  // Forecast stats for 400 SKUs are computed in slices before the first render.
  let alive = true;
  const prime = async () => { for (let i = 0; i < store.skus.length; i += 50) { for (const s of store.skus.slice(i, i + 50)) S(s); await yieldTask(); if (!alive) return false; } return true; };
  (async () => { if (await prime()) renderAll(); })();
  const off = app.onBins(() => { clearTimeout(tm); tm = setTimeout(async () => { stats.clear(); if (await prime()) { renderHead(); renderTable(); } }, 400); });
  let tm = 0;
  return () => { alive = false; renderToken++; off(); };
}
