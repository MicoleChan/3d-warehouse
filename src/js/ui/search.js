// Command palette: products (name / SKU / barcode / category), orders and bin codes.
import { h, icon, clear } from './dom.js';
import { t, tr, num, plural, hm } from './i18n.js';
import { store, onHand } from '../core/store.js';
import { BINS } from '../core/layout.js';
import { CATEGORIES } from '../core/catalog.js';
import { lowStock } from '../core/intel.js';

const norm = (s) => s.toLowerCase().replace(/ё/g, 'е').replace(/[—–]/g, ' ');
let index = null;
function buildIndex() {
  index = store.skus.map((s) => ({ s, hay: norm(`${s.code} ${s.bar} ${s.name.en} ${s.name.ru} ${CATEGORIES[s.cat].en} ${CATEGORIES[s.cat].ru}`), code: s.code.toLowerCase() }));
}

export function initSearch(root, app) {
  const input = h('input.pal-in', { type: 'text', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Search' });
  const list = h('div.pal-list');
  const foot = h('div.pal-foot');
  const box = h('div.pal.glass', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Search' }, h('div.pal-top', icon('search'), input, h('kbd', 'Esc')), list, foot);
  const wrap = h('div.pal-wrap', { onclick: (e) => { if (e.target === wrap) close(); } }, box);
  root.append(wrap);
  let items = [], sel = 0;

  function run(q) {
    if (!index) buildIndex();
    const qs = norm(q.trim());
    const groups = [];
    if (!qs) {
      const low = lowStock().filter((x) => x.kind === 'po').slice(0, 4).map((x) => ({ type: 'sku', s: x.sku, warn: true }));
      const ord = store.orders.filter((o) => o.status === 'waiting').slice(0, 3).map((o) => ({ type: 'order', o }));
      groups.push([t('search.suggest'), [...low, ...ord]]);
    } else {
      const toks = qs.split(/\s+/);
      const skus = [];
      for (const it of index) {
        if (!toks.every((k) => it.hay.includes(k))) continue;
        let sc = 0;
        for (const k of toks) sc += it.code.startsWith(k) || it.s.bar.startsWith(k) ? 100 : norm(tr(it.s.name)).startsWith(k) ? 60 : 20;
        skus.push([sc + it.s.lines * 0.1, it.s]);
      }
      skus.sort((a, b) => b[0] - a[0]);
      const ords = store.orders.filter((o) => norm(o.id).includes(qs) || norm(o.customer).includes(qs)).slice(0, 5);
      const bq = qs.replace(/[\s-]/g, '');
      const bins = bq.length >= 2 && /^[ac]\d/.test(bq) ? BINS.filter((b) => b.code.toLowerCase().replace(/-/g, '').startsWith(bq)).slice(0, 5) : [];
      if (skus.length) groups.push([t('search.skus'), skus.slice(0, 8).map(([, s]) => ({ type: 'sku', s }))]);
      if (ords.length) groups.push([t('search.orders'), ords.map((o) => ({ type: 'order', o }))]);
      if (bins.length) groups.push([t('search.bins'), bins.map((b) => ({ type: 'bin', b }))]);
    }
    items = groups.flatMap((g) => g[1]);
    sel = 0;
    clear(list);
    if (!items.length) { list.append(h('div.pal-empty', t('search.empty'))); return; }
    let k = 0;
    for (const [label, arr] of groups) {
      list.append(h('div.pal-g', label));
      for (const it of arr) list.append(row(it, k++));
    }
    mark();
  }
  function row(it, k) {
    let main, meta, side, ic;
    if (it.type === 'sku') {
      const s = it.s, b = BINS[s.pick];
      ic = 'box'; main = tr(s.name); meta = `${s.code} · ${s.bar}`;
      side = h('span.pal-side', h('span.code', b.code), h('span.muted', num(onHand(s.i))));
    } else if (it.type === 'order') {
      const o = it.o;
      ic = 'orders'; main = `${o.id} · ${o.customer}`; meta = `${plural(o.lines.length, 'line')} · ${t('pick.cutoff', { time: hm(o.cutoff) })}`;
      side = h('span.pal-side', h('span.pill', { class: 'os-' + o.status }, t('os.' + o.status)));
    } else {
      const b = it.b, s = store.binSku[b.i] >= 0 ? store.skus[store.binSku[b.i]] : null;
      ic = 'pallet'; main = b.code; meta = s ? tr(s.name) : t('bin.empty');
      side = h('span.pal-side', h('span.muted', t('zone.' + b.zone)));
    }
    return h('button.pal-row', { dataset: { k }, class: it.warn ? 'is-warn' : '', onmouseenter: () => { sel = k; mark(); }, onclick: () => pick(it) },
      h('span.pal-ic', icon(ic)), h('span.pal-txt', h('b', main), h('span', meta)), side);
  }
  function mark() {
    for (const el of list.querySelectorAll('.pal-row')) el.classList.toggle('is-sel', +el.dataset.k === sel);
    const cur = list.querySelector('.pal-row.is-sel');
    if (cur) cur.scrollIntoView({ block: 'nearest' });
  }
  function pick(it) {
    close();
    if (it.type === 'sku') app.locateSku(it.s.i);
    else if (it.type === 'order') app.openTool('pick', it.o.id);
    else app.locateBin(it.b.i);
  }
  input.addEventListener('input', () => run(input.value));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { sel = Math.min(items.length - 1, sel + 1); mark(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); mark(); e.preventDefault(); }
    else if (e.key === 'Enter' && items[sel]) pick(items[sel]);
    else if (e.key === 'Escape') close();
  });
  function open(q = '') {
    input.placeholder = t('search.placeholder');
    input.setAttribute('aria-label', t('common.search')); box.setAttribute('aria-label', t('common.search'));
    foot.textContent = t('search.hint');
    input.value = q;
    wrap.classList.add('is-open');
    run(q);
    setTimeout(() => input.focus(), 30);
  }
  function close() { wrap.classList.remove('is-open'); input.blur(); }
  document.addEventListener('keydown', (e) => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement && document.activeElement.tagName);
    if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) { e.preventDefault(); open(); }
  });
  return { open, close, isOpen: () => wrap.classList.contains('is-open') };
}
