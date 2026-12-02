// Orders view: today's outbound queue with carrier cut-offs, progress and actions.
import { h, icon, clear } from '../ui/dom.js';
import { t, num, plural, hm, dur } from '../ui/i18n.js';
import { store, setOrder, logEvent } from '../core/store.js';
import { CARRIERS } from '../core/ops.js';

export function mountOrders(el, app) {
  let filter = 'all';
  const head = h('div.view-head'), banner = h('div'), tabs = h('div.seg.tabs'), list = h('div.olist-v');
  el.append(head, banner, tabs, list);
  const carrier = (id) => (CARRIERS.find((c) => c.id === id) || CARRIERS[0]).name;
  function render() {
    const now = Date.now();
    const cnt = { all: store.orders.length, waiting: 0, picking: 0, packed: 0, shipped: 0 };
    for (const o of store.orders) cnt[o.status]++;
    clear(head).append(h('div', h('h1.view-title', t('ord.title')), h('p.view-sub', t('ord.sub', { n: { n: store.orders.length, w: 'order' } }))));
    const next = store.cutoffs.find((c) => c.t > now);
    clear(banner);
    if (next) {
      const open = store.orders.filter((o) => o.cutoff === next.t && o.status !== 'packed' && o.status !== 'shipped').length;
      banner.append(h('div.banner', icon('clock'), h('span', t('ord.next', { time: hm(next.t), carrier: next.carrier.name, n: open })), h('b.count-down', t('ord.in', { d: dur(next.t - now) }))));
    }
    clear(tabs).append(...['all', 'waiting', 'picking', 'packed', 'shipped'].map((k) => h('button', { class: filter === k ? 'is-on' : '', onclick: () => { filter = k; render(); } }, k === 'all' ? t('ord.all') : t('os.' + k), h('span.count', String(cnt[k])))));
    const rows = store.orders.filter((o) => filter === 'all' || o.status === filter).sort((a, b) => (a.status === 'shipped') - (b.status === 'shipped') || a.cutoff - b.cutoff);
    clear(list).append(...rows.map((o) => {
      const units = o.lines.reduce((s, l) => s + l.qty, 0);
      const left = o.cutoff - now;
      const canPick = o.status === 'waiting' || o.status === 'picking';
      return h('div.orow', { class: 'r-' + o.status },
        h('div.orow-id', h('b.code', o.id), o.prio ? h('span.pill.prio', t('ord.prio')) : null, o.user ? h('span.pill.new', t('ord.new')) : null),
        h('div.orow-c', h('b', o.customer), h('span.muted', `${plural(o.lines.length, 'line')} · ${plural(units, 'unit')}`)),
        h('div.orow-car', h('span', carrier(o.carrier)), h('span.muted', o.door)),
        h('div.orow-cut', h('b', hm(o.cutoff)), h('span.muted', left > 0 ? t('ord.in', { d: dur(left) }) : t('ord.ago', { d: dur(left) }))),
        h('div.orow-prog', h('div.prog', h('i', { style: { width: ((o.picked / o.lines.length) * 100).toFixed(0) + '%' } })), h('span.muted', `${o.picked}/${o.lines.length}`)),
        h('div.orow-st', h('span.pill', { class: 'os-' + o.status }, t('os.' + o.status))),
        h('div.orow-a',
          canPick ? h('button.btn.sm.primary', { onclick: () => app.openTool('pick', o.id) }, icon('route'), t('ord.optimise')) : null,
          o.status === 'waiting' ? h('button.btn.sm', { onclick: () => { setOrder(o, { status: 'picking', picked: 0 }); logEvent('release', { order: o.id }); render(); } }, t('ord.release')) : null));
    }));
  }
  render();
  const off = app.onOrders(() => render());
  const iv = setInterval(render, 30000);
  return () => { off(); clearInterval(iv); };
}
