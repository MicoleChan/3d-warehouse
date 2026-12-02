// Bin panel: what is in a location, how it moves, where else it lives, and quick actions.
import { h, icon, clear } from './dom.js';
import { t, tr, num, plural } from './i18n.js';
import { store, onHand, binsOf, fill, setBin, logEvent, bump } from '../core/store.js';
import { BINS } from '../core/layout.js';
import { CATEGORIES } from '../core/catalog.js';
import { skuStats } from '../core/intel.js';
import { demandChart } from './charts.js';
import { stockHex } from '../scene/palette.js';
import { live } from '../core/rng.js';
import { openDrawer } from './overlay.js';
import { replenish } from './jobs.js';
export { replenish };


export function openBin(app, bi) {
  const b = BINS[bi];
  const si = store.binSku[bi];
  const s = si >= 0 ? store.skus[si] : null;
  const body = h('div.binp');
  const render = () => {
    clear(body);
    if (!s || store.binSku[bi] !== s.i) {
      body.append(h('div.empty-bin', icon('pallet'), h('b', t('bin.empty')), h('p', t('bin.emptyText', { dist: Math.round(b.dist) }))));
      return;
    }
    const st = skuStats(s);
    const f = fill(bi);
    const col = stockHex(f);
    const locs = binsOf(s.i);
    const isPick = s.pick === bi;
    const reserve = locs.filter((x) => x !== s.pick);
    body.append(
      h('div.prod',
        h('div.prod-cat', tr(CATEGORIES[s.cat]), store.binTag[bi] === 1 ? h('span.pill.os-clear', t('bin.clearance')) : null),
        h('div.prod-name', tr(s.name)),
        h('div.prod-ids', h('span.code', s.code), h('span.muted', `${t('bin.barcode')} ${s.bar}`)),
        h('div.chips', h('span.vel', { class: 'v-' + s.velocity }, t('vel.' + s.velocity)), h('span.pill', { class: 'st-' + st.status }, t('status.' + st.status)))),
      h('div.fillcard',
        h('div.fill-top', h('span.lbl', t('bin.here')), h('span.fill-v', h('b', num(store.binQty[bi])), ` / ${num(s.upp)}`)),
        h('div.fillbar', h('i', { style: { width: (f * 100).toFixed(1) + '%', background: col } })),
        h('div.fill-foot', h('span', t('bin.fill', { pct: Math.round(f * 100) })), h('span.muted', isPick ? t('bin.pickFace') : t('bin.reserve')))),
      h('div.stats3',
        stat(t('bin.total'), num(st.qty)), stat(t('bin.rop'), num(st.rop)), stat(t('bin.cover'), isFinite(st.cover) ? num(st.cover, st.cover < 10 ? 1 : 0) : '∞')),
      h('div.chartcard', h('div.lbl', t('bin.demand')), demandChart(s.series, st.fc), h('div.chart-axis', h('span', t('bin.ago')), h('span', t('bin.today')), h('span', t('bin.ahead')))),
      h('div.lbl.mt', t('bin.locations'), h('span.muted', ' · ' + plural(locs.length, 'loc'))),
      h('div.locs', locs.map((x) => {
        const xf = fill(x);
        return h('button.loc', { class: x === bi ? 'is-on' : '', onclick: () => app.locateBin(x) },
          h('span.loc-sw', { style: { background: stockHex(xf) } }), h('span.code', BINS[x].code), h('span.muted', t('zone.' + BINS[x].zone)), h('span.loc-q', num(store.binQty[x])));
      })),
      h('div.actions',
        h('button.btn.primary', { onclick: () => app.locateBin(bi, { panel: false }) }, icon('route'), t('bin.route')),
        isPick && reserve.length && f < 0.85 ? h('button.btn', { onclick: (e) => replenish(app, s, reserve[reserve.length - 1], e.currentTarget) }, icon('pallet'), t('bin.replenish')) : null,
        h('button.btn.ghost', { onclick: () => count() }, icon('check'), t('bin.count'))),
      app.pathInfo ? h('div.pathinfo', icon('route'), app.pathInfo) : null);
  };
  const stat = (l, v) => h('div.stat', h('span.lbl', l), h('b', v));
  function count() {
    const q = store.binQty[bi];
    const d = live.chance(0.7) ? 0 : live.pick([-2, -1, 1]);
    setBin(bi, s.i, Math.max(1, q + d));
    logEvent('count', { bin: b.code, qty: Math.max(1, q + d) });
    if (d) bump('errors', 1);
    app.world.pulseBin(bi, '#10b981');
    app.toast(t('bin.counted', { qty: Math.max(1, q + d), d: d > 0 ? '+' + d : String(d) }));
    render();
  }
  render();
  const off = app.onBins((list) => { if (!list || list.includes(bi)) render(); });
  openDrawer({ key: 'bin:' + bi, eyebrow: `${t('bin.location')} · ${t('zone.' + b.zone)}`, title: b.code, sub: t('bin.meta', { aisle: b.aisle, bay: String(b.bay).padStart(2, '0'), level: 'ABCDE'[b.level] }), body, onClose: () => { off(); app.clearFocus(); } });
  app.refreshBinPanel = render;
}
