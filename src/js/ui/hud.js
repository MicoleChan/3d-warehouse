// Glass HUD over the 3D view: KPI rail + live feed, mini dock timeline, colour legend with the heat switch,
// tool dock and camera buttons. Phones get a compact KPI strip instead of the rail.
import { h, icon, clear } from './dom.js';
import { t, tr, num, plural, onLang, hm, dur } from './i18n.js';
import { store, on, counters, capacity, setPref } from '../core/store.js';
import { apptStatus, MIN, HOUR, CARRIERS } from '../core/ops.js';
import { hourBars } from './charts.js';
import { STOCK_STOPS, HEAT_STOPS, cssGradient } from '../scene/palette.js';
import { rng } from '../core/rng.js';
import { yieldTask } from '../core/perf.js';

const EV_KIND = { truckIn: 'in', truckOut: 'out', pickDone: 'pick', packed: 'pick', shipped: 'out', putaway: 'in', repl: 'move', po: 'ai', ret: 'ai', clear: 'ai', swap: 'ai', count: 'move', order: 'pick', release: 'pick' };

export function evText(e) {
  const v = { ...e.v };
  if (typeof v.pallets === 'number') v.pallets = { n: v.pallets, w: 'pallet' };
  if (typeof v.lines === 'number') v.lines = { n: v.lines, w: 'line' };
  if (typeof v.sku === 'number') v.sku = tr(store.skus[v.sku].name);
  return t('ev.' + e.k, v);
}

export function buildHud(root, app) {
  const rail = h('section.rail.glass');
  const mstrip = h('section.mkpis');
  const strip = h('section.strip.glass');
  const legend = h('div.legend.glass');
  const tools = h('div.tooldock.glass');
  const cam = h('div.camctl');
  const hint = h('div.cam-hint');
  const pins = h('div.pins');
  root.append(pins, rail, mstrip, strip, legend, tools, cam, hint);

  // --------- KPIs ---------
  const hourly = (seed, total) => {
    const r = rng(seed);
    const hNow = new Date().getHours();
    const vals = Array.from({ length: 10 }, (_, k) => { const hh = (hNow - 9 + k + 24) % 24; const base = hh >= 6 && hh <= 22 ? 1 : 0.25; return base * r.range(0.55, 1.15); });
    const s = vals.reduce((a, b) => a + b, 0);
    return vals.map((v) => (v / s) * total);
  };
  function nextCutoff() {
    const now = Date.now();
    const c = store.cutoffs.find((x) => x.t > now);
    return c ? t('kpi.nextCutoff', { time: hm(c.t), carrier: c.carrier.name }) : '';
  }
  const refs = {};
  function renderRail() {
    const c = counters(), cap = capacity();
    const waiting = store.orders.filter((o) => o.status === 'waiting').length;
    const zone = (k) => { const [u, tot] = cap.zones[k]; const p = (u / tot) * 100; return h('div.capz', h('span.capz-l', t('zone.' + k)), h('span.capz-bar', h('i', { style: { width: p.toFixed(1) + '%' } })), h('span.capz-v', num(p, 0) + '%')); };
    clear(rail).append(
      h('div.rail-head', h('span.live-dot'), h('span', t('kpi.live')), h('span.rail-sep', '·'), h('span', t('app.site'))),
      h('div.kpi.kpi-cap',
        h('div.kpi-l', t('kpi.capacity')),
        refs.cap = h('div.kpi-v', h('span.big', num(cap.pct, 1)), h('span.unit', '%')),
        h('div.capzs', zone('pick'), zone('bulk')),
        h('div.kpi-foot', t('kpi.of', { used: cap.used, total: cap.total }))),
      h('div.kpi-grid',
        h('div.kpi', h('div.kpi-l', t('kpi.inbound')), h('div.kpi-v', h('span.mid', num(c.inbound)), h('span.unit', plural(c.inbound, 'pallet', false))), hourBars(hourly('in', c.inbound), { hi: 9 })),
        h('div.kpi', h('div.kpi-l', t('kpi.outbound')), h('div.kpi-v', h('span.mid', num(c.outbound)), h('span.unit', plural(c.outbound, 'order', false))), hourBars(hourly('out', c.outbound), { hi: 9 })),
        h('div.kpi', h('div.kpi-l', t('kpi.accuracy')), h('div.kpi-v', h('span.mid', num(c.accuracy, 2)), h('span.unit', '%')), h('div.kpi-foot', t('kpi.lines', { n: c.lines }))),
        h('div.kpi', h('div.kpi-l', t('kpi.waiting')), h('div.kpi-v', h('span.mid', num(waiting))), h('div.kpi-foot', nextCutoff()))),
      h('div.feed', h('div.feed-h', t('feed.title')), refs.feed = h('ul.feed-l', store.events.slice(0, 7).map((e) => feedItem(e)))));
    clear(mstrip).append(
      mk(t('kpi.capacity'), num(cap.pct, 1) + '%'), mk(t('kpi.inbound'), num(c.inbound)), mk(t('kpi.outbound'), num(c.outbound)),
      mk(t('kpi.accuracy'), num(c.accuracy, 2) + '%'), mk(t('kpi.waiting'), num(waiting)));
  }
  const mk = (l, v) => h('div.mkpi', h('b', v), h('span', l));
  function feedItem(e, fresh) {
    return h('li.ev', { class: fresh ? 'is-new' : '' }, h('span.ev-t', hm(e.t)), h('span.ev-dot', { class: 'k-' + (EV_KIND[e.k] || 'pick') }), h('span.ev-x', evText(e)));
  }
  let railT = 0;
  const railSoon = () => { clearTimeout(railT); railT = setTimeout(renderRail, 120); };
  on('event', (e) => {
    if (!refs.feed) return;
    const li = feedItem(e, true);
    refs.feed.prepend(li);
    while (refs.feed.children.length > 7) refs.feed.lastChild.remove();
    requestAnimationFrame(() => li.classList.remove('is-new'));
  });
  on('counters', railSoon); on('orders', railSoon); on('bins', railSoon);

  // --------- dock strip ---------
  function renderStrip() {
    const now = Date.now();
    const w0 = now - 3 * HOUR, w1 = now + 5 * HOUR;
    const pct = (x) => ((x - w0) / (w1 - w0)) * 100;
    const block = (a) => {
      const st = apptStatus(a, now);
      const l = Math.max(0, pct(a.start)), r = Math.min(100, pct(a.end));
      return h('i.gm-b', { class: `t-${a.type} s-${st}`, style: { left: l + '%', width: Math.max(0.6, r - l) + '%' }, title: `${a.door} · ${a.party} · ${hm(a.start)}–${hm(a.end)} · ${t('st.' + st)}` });
    };
    const lane = (type) => h('div.gm-lane',
      h('span.gm-d', type === 'in' ? t('docks.in') : t('docks.out')),
      h('div.gm-sub', ['D01', 'D02', 'D03', 'D04', 'D05', 'D06', 'D07', 'D08', 'D09', 'D10'].filter((d, k) => (type === 'in' ? k < 5 : k >= 5)).map((d) =>
        h('div.gm-track', { onclick: () => app.doorInfo(d), title: d }, store.appts.filter((a) => a.door === d && a.end > w0 && a.start < w1).map(block)))));
    const rows = [lane('in'), lane('out')];
    const ticks = [];
    for (let k = Math.ceil(w0 / HOUR) * HOUR; k < w1; k += HOUR) ticks.push(h('span.gm-tick', { style: { left: pct(k) + '%' } }, hm(k)));
    const todayCount = store.appts.length;
    clear(strip).append(
      h('div.strip-head',
        h('div.strip-t', icon('docks'), h('b', t('docks.title')), h('span.muted', t('docks.sub', { n: { n: todayCount, w: 'appt' } }))),
        h('div.strip-legend', h('span.lg.t-in', t('docks.in')), h('span.lg.t-out', t('docks.out')), h('span.lg.s-atDoor', t('st.atDoor')), h('span.lg.s-late', t('st.late'))),
        h('button.link-btn', { onclick: () => app.go('docks') }, t('docks.open'), icon('arrow'))),
      h('div.gm', h('div.gm-rows', rows, h('div.gm-now', { style: { left: `calc(70px + (100% - 70px) * ${pct(now) / 100})` } }, h('span', t('docks.now') + ' ' + hm(now)))), h('div.gm-axis', ticks)));
  }
  setInterval(renderStrip, 30000);
  on('appts', renderStrip);

  // --------- legend + heat switch ---------
  function renderLegend() {
    const heat = app.heat;
    clear(legend).append(
      h('div.legend-l', t('legend.title')),
      h('div.seg', { role: 'group', 'aria-label': t('legend.title') },
        h('button', { type: 'button', class: heat ? '' : 'is-on', 'aria-pressed': String(!heat), 'aria-label': t('legend.stock'), title: t('legend.stock'), onclick: () => app.setHeat(false) }, icon('layers'), h('span', t('legend.stock'))),
        h('button', { type: 'button', class: heat ? 'is-on' : '', 'aria-pressed': String(heat), 'aria-label': t('legend.heat'), title: t('legend.heat'), onclick: () => app.setHeat(true) }, icon('flame'), h('span', t('legend.heat')))),
      h('div.grad', { style: { background: cssGradient(heat ? HEAT_STOPS : STOCK_STOPS) } }),
      h('div.grad-l', heat ? [h('span', t('legend.rare')), h('span', t('legend.hot'))] : [h('span', t('legend.empty')), h('span', t('legend.healthy')), h('span', t('legend.full'))]));
  }

  // --------- tool dock ---------
  function renderTools() {
    const tool = (key, ic, label, extra) => h('button.tool', { dataset: { tool: key }, class: app.activeTool === key ? 'is-on' : '', onclick: () => app.toggleTool(key) }, icon(ic), h('span', label), extra || null);
    clear(tools).append(
      tool('locate', 'search', t('tools.locate'), h('kbd', '/')),
      tool('pick', 'route', t('tools.pick')),
      tool('scan', 'scan', t('tools.scan')),
      tool('insights', 'spark', t('tools.insights'), app.insightCount ? h('span.count', String(app.insightCount)) : null));
  }
  function renderCam() {
    const b = (ic, label, fn) => h('button.icon-btn', { onclick: fn, title: label, 'aria-label': label }, icon(ic));
    clear(cam).append(
      b('plus', t('cam.zoomIn'), () => app.cam('in')), b('minus', t('cam.zoomOut'), () => app.cam('out')),
      b('rotl', t('cam.rotL'), () => app.cam('left')), b('rotr', t('cam.rotR'), () => app.cam('right')),
      b('expand', t('cam.home'), () => app.cam('home')));
    hint.textContent = matchMedia('(pointer: coarse)').matches ? t('cam.hintTouch') : t('cam.hint');
  }
  const renderAll = () => { renderRail(); renderStrip(); renderLegend(); renderTools(); renderCam(); };
  // First paint in slices (the rail and the dock strip are the heavy parts).
  const ready = (async () => { renderRail(); await yieldTask(); renderStrip(); await yieldTask(); renderLegend(); renderTools(); renderCam(); })();
  onLang(renderAll);
  return { ready, renderTools, renderLegend, renderRail, renderStrip, pins, hideHint: () => hint.classList.add('is-gone') };
}
