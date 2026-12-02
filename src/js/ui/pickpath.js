// Pick-path optimiser: order-sheet sequence vs nearest-neighbour + 2-opt on shortest aisle distances,
// drawn in 3D and walked by a picker with a glowing trail.
import { h, icon, clear } from './dom.js';
import { t, tr, num, plural, hm } from './i18n.js';
import { store, setOrder, logEvent } from '../core/store.js';
import { BINS, NODES, DEPOT } from '../core/layout.js';
import { optimiseTour, tourLength, tourPoints } from '../core/graph.js';
import { openDrawer } from './overlay.js';

const WALK = 1.1; // m/s with a cart

export function planOrder(o) {
  const lines = o.lines.map((l, k) => ({ ...l, k, bin: store.skus[l.sku].pick }));
  const nodes = lines.map((l) => BINS[l.bin].node);
  const naive = [];
  for (const n of nodes) if (naive[naive.length - 1] !== n) naive.push(n);
  const opt = optimiseTour(DEPOT, nodes);
  const naiveLen = tourLength(DEPOT, naive), optLen = tourLength(DEPOT, opt);
  const stops = opt.map((n) => ({ node: n, lines: lines.filter((l) => BINS[l.bin].node === n) }));
  return { lines, naive, opt, naiveLen, optLen, stops, naivePts: tourPoints(DEPOT, naive), optPts: tourPoints(DEPOT, opt) };
}

export function openPick(app, orderId) {
  const pool = () => {
    const list = store.orders.filter((o) => o.status === 'waiting' || o.status === 'picking').sort((a, b) => a.cutoff - b.cutoff).slice(0, 8);
    const want = orderId && store.orders.find((o) => o.id === orderId);
    if (want && !list.includes(want)) list.unshift(want);
    return list;
  };
  let orders = pool();
  let cur = orderId || (orders[0] && orders[0].id);
  let plan = null, rib = null, ribNaive = null, walking = false, showNaive = true;
  const body = h('div.pickp');
  const listEl = h('div.olist');
  const result = h('div.presult');
  body.append(h('p.lead', t('pick.lead')), listEl, result);

  function renderList() {
    clear(listEl);
    if (!orders.length) { listEl.append(h('div.empty-note', t('pick.none'))); return; }
    for (const o of orders) {
      listEl.append(h('button.ocard', { class: o.id === cur ? 'is-on' : '', onclick: () => { if (walking) return; cur = o.id; renderList(); compute(); } },
        h('span.ocard-id', o.id), h('span.ocard-c', o.customer),
        h('span.ocard-m', plural(o.lines.length, 'line'), ' · ', t('pick.cutoff', { time: hm(o.cutoff) })),
        h('span.pill', { class: 'os-' + o.status }, t('os.' + o.status))));
    }
    const on = listEl.querySelector('.is-on');
    if (on) requestAnimationFrame(() => { listEl.scrollLeft = Math.max(0, on.offsetLeft - 18); });
  }
  function compute() {
    const o = store.orders.find((x) => x.id === cur);
    if (!o) return;
    app.clearFocus(true);
    plan = planOrder(o);
    const W = app.world;
    const binsSet = new Set(plan.lines.map((l) => l.bin));
    W.setDim((i) => binsSet.has(i));
    ribNaive = W.ribbon(plan.naivePts, { color: '#7f8fb0', width: 0.45, dash: true, opacity: showNaive ? 0.5 : 0, speed: 0, smooth: 1 });
    rib = W.ribbon(plan.optPts, { color: '#2f7cf6', width: 0.8, speed: 5, smooth: 2 });
    app.focus.ribbons.push(ribNaive, rib);
    W.stops(plan.stops.map((s) => ({ x: NODES[s.node].x, z: NODES[s.node].z })));
    const pins = plan.stops.map((s, i) => ({ x: NODES[s.node].x, y: 1.4, z: NODES[s.node].z, el: h('div.pin-n', String(i + 1)) }));
    const d = NODES[DEPOT];
    pins.push({ x: d.x, y: 1.6, z: d.z, el: h('div.pin-tag', icon('box'), t('pick.depot')) });
    app.setPins(pins);
    W.flyToPoints([...plan.optPts, ...plan.naivePts], { el: 1.0, pad: 1.12, maxZoom: 3 }).then(() => {});
    W.revealRibbon(ribNaive, 0.9);
    setTimeout(() => rib && W.revealRibbon(rib, 1.3), 350);
    renderResult(o);
  }
  function renderResult(o) {
    const { naiveLen, optLen, stops } = plan;
    const saved = Math.max(0, naiveLen - optLen);
    const pct = naiveLen ? Math.round((saved / naiveLen) * 100) : 0;
    const min = saved / WALK / 60;
    clear(result).append(
      h('div.cmp',
        h('div.cmp-row', h('span.lbl', t('pick.sheet')), h('div.cmp-bar.naive', h('i', { style: { width: '100%' } })), h('b', `${num(Math.round(naiveLen))} ${t('common.m')}`)),
        h('div.cmp-row', h('span.lbl', t('pick.opt')), h('div.cmp-bar.opt', h('i', { style: { width: ((optLen / naiveLen) * 100).toFixed(1) + '%' } })), h('b', `${num(Math.round(optLen))} ${t('common.m')}`))),
      h('div.saved',
        h('div.saved-big', `−${num(Math.round(saved))}`, h('small', ` ${t('common.m')}`)),
        h('div.saved-meta', h('b', t('pick.shorter', { pct })), h('span', t('pick.minutes', { min: num(min, 1) })), h('span.muted', t('pick.shift', { h: num((min * 60) / 60, 1) }))),
        h('div.muted.small', t('pick.saved'))),
      h('label.check', h('input', { type: 'checkbox', checked: showNaive, onchange: (e) => { showNaive = e.target.checked; if (ribNaive) ribNaive.u.uOpacity.value = showNaive ? 0.5 : 0; } }), h('span', t('pick.showSheet'))),
      h('div.actions',
        h('button.btn.primary#walkbtn', { onclick: walk }, icon('play'), t('pick.walk')),
        h('button.btn', { disabled: o.status !== 'waiting', onclick: (e) => { setOrder(o, { status: 'picking', picked: 0 }); logEvent('release', { order: o.id }); e.currentTarget.disabled = true; e.currentTarget.lastChild.textContent = t('pick.released'); app.toast(t('ev.release', { order: o.id })); renderList(); } },
          icon('arrow'), h('span', o.status === 'waiting' ? t('pick.release') : t('pick.released')))),
      h('div.lbl.mt', t('pick.stops')),
      h('ol.stops', stops.map((s, i) => h('li.stop', { dataset: { i } },
        h('span.stop-n', String(i + 1)),
        h('div.stop-b', s.lines.map((l) => h('div.stop-l', h('span.code', BINS[l.bin].code), h('span.stop-p', tr(store.skus[l.sku].name)), h('span.stop-q', '× ' + l.qty))))))));
  }
  async function walk(e) {
    if (walking || !rib) return;
    walking = true;
    const btn = e.currentTarget; btn.disabled = true; btn.lastChild.textContent = t('pick.walking');
    for (const li of result.querySelectorAll('.stop')) li.classList.remove('is-done');
    let from = 0;
    const ds = plan.stops.map((s) => (from = rib.project(NODES[s.node].x, NODES[s.node].z, from)));
    const pins = app.currentPins();
    for (const p of pins) p.el.classList.remove('is-done');
    await app.world.walk(rib, ds, {
      onStop: (i) => {
        const li = result.querySelector(`.stop[data-i="${i}"]`); if (li) li.classList.add('is-done');
        if (pins[i]) pins[i].el.classList.add('is-done');
        const s = plan.stops[i];
        app.world.pulse(NODES[s.node].x, NODES[s.node].z, { size: 3.5, dur: 1 });
      },
    });
    walking = false;
    if (btn.isConnected) { btn.disabled = false; btn.lastChild.textContent = t('pick.walk'); }
  }
  let off = () => {};
  openDrawer({ key: 'tool:pick', eyebrow: t('tools.pick'), title: t('pick.title'), body, onClose: () => { off(); app.world.stopWalk(); app.clearFocus(); app.toolClosed('pick'); } });
  renderList();
  compute();
  off = app.onOrders(() => { if (!walking) { orders = pool(); renderList(); } });
}
