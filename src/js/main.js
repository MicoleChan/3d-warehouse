// MANTIS — 3D warehouse operating system. A fictional product, a concept by VITON13.
// Boot: data → shell/HUD → (lazy) three.js world → intro → live simulation.
import { initStore, store, on, setPref } from './core/store.js';
import { BINS, DOORS, NODES } from './core/layout.js';
import { pathPoints } from './core/graph.js';
import { apptStatus } from './core/ops.js';
import { setLang, getLang, onLang, t, tr, num, plural, hm } from './ui/i18n.js';
import { h, icon, clear, logo } from './ui/dom.js';
import { buildShell, initRouter } from './ui/shell.js';
import { buildHud } from './ui/hud.js';
import { initOverlay, openDrawer, closeDrawer, drawerKey, tip, toast } from './ui/overlay.js';
import { initSearch } from './ui/search.js';
import { buildFactoryUi } from './ui/factory.js';
import * as intel from './core/intel.js';
import { insightCountAsync } from './core/intel.js';
import { startSim } from './ui/sim.js';
import { stockHex } from './scene/palette.js';
import { fill } from './core/store.js';
import { mark, maybeYield, yieldTask } from './core/perf.js';

// Panels and views load on first use (and are prefetched when the browser is idle) to keep the boot bundle small.
const lazy = (f) => { let p = null; return () => p || (p = f()); };
const LOAD = {
  bin: lazy(() => import('./ui/binpanel.js')),
  pick: lazy(() => import('./ui/pickpath.js')),
  scan: lazy(() => import('./ui/scan.js')),
  insights: lazy(() => import('./ui/insights.js')),
  inventory: lazy(() => import('./views/inventory.js')),
  orders: lazy(() => import('./views/orders.js')),
  docks: lazy(() => import('./views/docks.js')),
};
const openBin = (app, bi) => LOAD.bin().then((m) => m.openBin(app, bi));

const params = new URLSearchParams(location.search);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobileQ = matchMedia('(max-width: 760px)');
const ROUTE0 = (location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] || 'warehouse');
mark('app:start');

const app = {
  route: 'warehouse', world: null, activeTool: null, insightCount: 0, heat: false,
  fast: params.has('fast'), still: params.has('still'), reduced, mobile: mobileQ.matches,
  focus: { ribbons: [] }, pathInfo: null,
  onBins: (fn) => on('bins', fn), onOrders: (fn) => on('orders', fn),
  toast,
};
window.__rl = { app, store, intel, BINS };

// The intro only plays when the visitor lands on the 3D view; deep links to Inventory / Orders / Docks boot straight in.
const doIntro = !app.fast && !reduced && (ROUTE0 === '' || ROUTE0 === 'warehouse');
const root = document.body;
root.classList.add('is-booting');
if (reduced) root.classList.add('reduced');
// The splash is static markup in index.html, so it paints before any script runs.
let introEl = document.getElementById('intro');
let shell, hud, search, stage, sheet;

async function buildUi() {
  const qLang = params.get('lang');
  const navRu = (navigator.language || 'en').toLowerCase().startsWith('ru');
  setLang(qLang === 'ru' || qLang === 'en' ? qLang : store.prefs.lang || (navRu ? 'ru' : 'en'));
  onLang((l) => setPref('lang', l));
  app.heat = !!store.prefs.heat;
  stage = h('div.stage#stage');
  sheet = h('main.sheet', h('div.sheet-inner'));
  root.prepend(stage, h('div.vignette'), sheet);
  shell = buildShell(root, app);
  await maybeYield(20);
  hud = buildHud(root, app);
  await hud.ready;
  initOverlay(root, { onDrawer: () => updateSafe() });
  search = initSearch(root, app);
  app.openSearch = () => search.open();
  app.factoryUi = buildFactoryUi(root, app);
  mark('shell+hud');
  if (introEl) {
    const tg = introEl.querySelector('.intro-tag'); if (tg) tg.textContent = t('app.tagline');
    if (doIntro) introEl.append(h('button.intro-skip', { onclick: () => skipIntro() }, t('intro.skip'), icon('arrow')));
  }
}

// ---------- safe area for the camera ----------
function updateSafe() {
  const W = app.world; if (!W) return;
  const mob = mobileQ.matches;
  const drawer = !!drawerKey();
  const wh = innerHeight;
  let s;
  if (app.route === 'factory') s = mob ? { l: 0, r: 0, t: 176, b: 200 } : { l: 324, r: 12, t: 70, b: 48 + 84 + 40 };
  else if (mob) s = { l: 0, r: 0, t: 124, b: drawer ? Math.round(wh * 0.58) : 158 };
  else s = { l: app.route === 'warehouse' ? 324 : 0, r: drawer ? 16 + 404 + 12 : 12, t: 70, b: 48 + 112 + 70 };
  W.setSafe(s);
}
addEventListener('resize', () => { app.mobile = mobileQ.matches; updateSafe(); });

// ---------- focus helpers ----------
let pins = [];
app.setPins = (list) => { clear(hud.pins); pins = list; for (const p of list) { p.wrap = h('div.pin', p.el); hud.pins.append(p.wrap); } };
app.currentPins = () => pins;
app.clearFocus = () => {
  const W = app.world; if (!W) return;
  W.select(null); W.setDim(null);
  for (const r of app.focus.ribbons) W.removeRibbon(r);
  app.focus.ribbons = [];
  W.stops([]); W.stopWalk(); app.setPins([]); app.pathInfo = null;
};
app.setHeat = (on, temp = false) => {
  app.heat = on;
  if (!temp) setPref('heat', on);
  if (app.world) app.world.setHeat(on);
  hud.renderLegend();
};
app.cam = (cmd) => {
  const W = app.world; if (!W) return;
  hud.hideHint();
  if (cmd === 'in') W.rig.zoomAt(1.45); else if (cmd === 'out') W.rig.zoomAt(1 / 1.45);
  else if (cmd === 'left') W.rig.rotate(Math.PI / 4); else if (cmd === 'right') W.rig.rotate(-Math.PI / 4);
  else { W.home(); if (app.route === 'factory' && app.factoryUi) app.factoryUi.reset(); }
};
app.toolClosed = (key) => { if (app.activeTool === key) { app.activeTool = null; hud.renderTools(); } };
app.toggleTool = (key) => { if (app.activeTool === key && key !== 'locate') closeDrawer(); else app.openTool(key); };
app.openTool = (key, arg) => {
  tip(null);
  if (key === 'locate') return search.open();
  if (app.route !== 'warehouse') app.go('warehouse');
  if (!app.world) return;
  app.activeTool = key; hud.renderTools();
  if (key === 'pick') LOAD.pick().then((m) => { if (app.activeTool === key) m.openPick(app, arg); });
  else if (key === 'scan') LOAD.scan().then((m) => { if (app.activeTool === key) m.openScan(app); });
  else if (key === 'insights') LOAD.insights().then((m) => { if (app.activeTool === key) m.openInsights(app, arg); });
};
let insT = 0;
app.refreshInsights = () => { clearTimeout(insT); insT = setTimeout(async () => { app.insightCount = await insightCountAsync(); hud.renderTools(); }, 600); };
on('bins', (list) => { if (app.world) app.world.refreshBins(list); app.refreshInsights(); });

app.locateSku = (i) => app.locateBin(store.skus[i].pick);
app.locateBin = async (bi, { panel = true, path = true } = {}) => {
  tip(null);
  if (app.route !== 'warehouse') app.go('warehouse');
  const W = app.world; if (!W) return;
  app.clearFocus();
  app.activeTool = null; hud.renderTools();
  const b = BINS[bi], si = store.binSku[bi];
  W.select(bi);
  W.setDim(si >= 0 ? (i) => store.binSku[i] === si : (i) => i === bi);
  let pts = null;
  const np = path ? W.nearestPicker(b.node) : null;
  if (np) {
    pts = [{ x: np.x, z: np.z }, ...pathPoints(np.node, b.node)];
    const n = W.agents.list.filter((a) => a.kind === 'picker').indexOf(np.a) + 1;
    app.pathInfo = t('bin.pathInfo', { picker: t('bin.picker', { n }), dist: Math.round(np.d), sec: Math.round(np.d / 1.2) });
    app.setPins([
      { x: b.x, y: b.y + b.slotH + 0.3, z: b.z, el: h('div.pin-tag.accent', icon('pallet'), b.code) },
      { x: np.x, y: 2.4, z: np.z, el: h('div.pin-tag', t('bin.picker', { n }), h('span.muted', ` · ${Math.round(np.d)} ${t('common.m')}`)) },
    ]);
  } else app.setPins([{ x: b.x, y: b.y + b.slotH + 0.3, z: b.z, el: h('div.pin-tag.accent', icon('pallet'), b.code) }]);
  if (panel) openBin(app, bi); else if (app.refreshBinPanel && drawerKey() === 'bin:' + bi) app.refreshBinPanel();
  updateSafe();
  const r = pts && pts.length > 1 ? W.ribbon(pts, { color: '#2f7cf6', width: 0.7 }) : null;
  if (r) { r.u.uProgress.value = 0; app.focus.ribbons.push(r); }
  const az = b.face > 0 ? 0.62 : -0.62;
  const fly = pts ? W.flyToPoints([...pts, { x: b.x, z: b.z, y: b.y + 2 }], { az, el: 0.8, maxZoom: 3.6, pad: 1.35 }) : W.flyToBin(bi);
  setTimeout(() => { if (r && app.focus.ribbons.includes(r)) W.revealRibbon(r, 1.2); }, reduced ? 0 : 500);
  await fly;
  W.pulseBin(bi);
};
app.doorInfo = (id) => {
  tip(null);
  if (app.route !== 'warehouse') app.go('warehouse');
  const W = app.world; if (!W) return;
  const d = DOORS.find((x) => x.id === id);
  const now = Date.now();
  const list = store.appts.filter((a) => a.door === id);
  const cur = list.find((a) => apptStatus(a, now) === 'atDoor');
  const next = list.filter((a) => a.start > now).slice(0, 4);
  app.clearFocus();
  const body = h('div.doorp',
    cur ? h('div.dcard', h('div.eyebrow', t('st.atDoor')), h('h3.dcard-t', cur.party), h('p.muted', `${cur.ref} · ${hm(cur.start)}–${hm(cur.end)} · ${plural(cur.pallets, 'pallet')}`)) : h('p.muted', t('door.none')),
    next.length ? h('div.lbl.mt', t('docks.next')) : null,
    h('div.dl', next.map((a) => h('div.dl-item', h('b.code', hm(a.start)), h('span', h('b', a.party), h('span.muted', `${a.ref} · ${plural(a.pallets, 'pallet')}`)), h('span.pill', { class: 's-' + apptStatus(a, now) }, t('st.' + apptStatus(a, now)))))),
    h('div.actions', d.type === 'in' ? h('button.btn.primary', { onclick: () => app.openTool('scan') }, icon('scan'), t('tools.scan')) : null, h('button.btn', { onclick: () => app.go('docks') }, icon('docks'), t('docks.open'))));
  openDrawer({ key: 'door:' + id, eyebrow: d.type === 'in' ? t('docks.in') : t('docks.out'), title: t('door.title', { door: id }), body, onClose: () => app.clearFocus() });
  updateSafe();
  W.flyToDoor(id);
  W.pulse(d.x, 29, { size: 5, repeat: 2 });
};

// ---------- hover tooltip ----------
function onHover(hv, x, y) {
  if (!hv || app.route !== 'warehouse') return tip(null);
  if (hv.door) {
    const now = Date.now();
    const a = store.appts.find((q) => q.door === hv.door && apptStatus(q, now) === 'atDoor');
    return tip(`<div class="tt"><div class="tt-h"><b class="code">${hv.door}</b><span>${a ? t('st.atDoor') : ''}</span></div>${a ? `<div class="tt-n">${a.party}</div><div class="tt-f"><span>${a.ref} · ${plural(a.pallets, 'pallet')}</span><span>${hm(a.start)}–${hm(a.end)}</span></div>` : ''}</div>`, x, y);
  }
  const b = hv.bin, si = store.binSku[b.i];
  if (si < 0) return tip(`<div class="tt"><div class="tt-h"><b class="code">${b.code}</b><span>${t('zone.' + b.zone)}</span></div><div class="tt-n muted">${t('bin.empty')}</div></div>`, x, y);
  const s = store.skus[si];
  const f = fill(b.i);
  const col = stockHex(f);
  const heatLine = app.heat ? `<div class="tt-f"><span>≈ ${num(s.pick === b.i ? s.lines : 0, 1)} ${getLang() === 'ru' ? 'отборов/день' : 'picks / day'}</span></div>` : '';
  tip(`<div class="tt"><div class="tt-h"><b class="code">${b.code}</b><span>${t('zone.' + b.zone)}</span></div><div class="tt-n">${tr(s.name)}</div>` +
    `<div class="tt-q"><span><b>${num(store.binQty[b.i])}</b> / ${num(s.upp)}</span><span>${Math.round(f * 100)}%</span></div><div class="tt-bar"><i style="width:${(f * 100).toFixed(1)}%;background:${col}"></i></div>` +
    `<div class="tt-f"><span class="vel v-${s.velocity}">${s.velocity}</span><span>${s.code}</span></div>${heatLine}</div>`, x, y);
}

// ---------- views ----------
let unmount = null;
const VIEWS = { inventory: (el, a) => LOAD.inventory().then((m) => m.mountInventory(el, a)), orders: (el, a) => LOAD.orders().then((m) => m.mountOrders(el, a)), docks: (el, a) => LOAD.docks().then((m) => m.mountDocks(el, a)) };
let routeSeq = 0;
// Warehouse and Factory share one renderer: switching tabs flips which scene is visible and re-homes the camera.
function switchScene(r) {
  const W = app.world; if (!W) return;
  const want = r === 'factory' ? 'factory' : 'warehouse';
  if (W.mode === want) return;
  closeDrawer(); app.clearFocus();
  app.activeTool = null; hud.renderTools();
  W.setActive(true);
  W.setMode(want);
  if (want === 'factory') app.factoryUi.enter();
  updateSafe();
  W.home(reduced ? 0 : 1.1);
}
function onRoute(r) {
  app.route = r;
  shell.setRoute(r);
  root.dataset.route = r;
  tip(null);
  routeSeq++;
  if (unmount) { unmount(); unmount = null; }
  const inner = sheet.firstChild;
  if (r !== 'warehouse' && r !== 'factory') {
    if (introEl && app.world) skipIntro();
    closeDrawer();
    clear(inner);
    const back = h('button.back-btn', { onclick: () => app.go('warehouse') }, icon('warehouse'), t('common.back'));
    const body = h('div.view');
    inner.append(back, body);
    const seq = ++routeSeq;
    VIEWS[r](body, app).then((un) => { if (seq === routeSeq && app.route === r) unmount = un; else if (un) un(); });
    sheet.classList.add('is-open');
    sheet.scrollTop = 0;
    if (app.world) setTimeout(() => { if (app.route !== 'warehouse' && app.route !== 'factory') app.world.setActive(false); }, 380);
  } else {
    sheet.classList.remove('is-open');
    if (r === 'factory' && introEl && app.world) skipIntro();
    if (app.world) { app.world.setActive(true); switchScene(r); }
  }
  updateSafe();
}
function wire() {
  app.route = initRouter(app, onRoute);
  root.dataset.route = app.route;
  shell.setRoute(app.route);
  if (app.route !== 'warehouse') onRoute(app.route);
  onLang(() => {
    if (app.route !== 'warehouse' && app.route !== 'factory') onRoute(app.route);
    if (app.world) app.world.relabel(zoneNames());
    // re-open the current drawer in the new language
    const k = drawerKey();
    if (k) {
      if (k.startsWith('bin:')) openBin(app, +k.slice(4));
      else if (k === 'tool:pick' || k === 'tool:scan' || k === 'tool:insights') { closeDrawer(); app.openTool(k.slice(5)); }
      else if (k.startsWith('door:')) app.doorInfo(k.slice(5));
    }
    if (introEl) { const tg = introEl.querySelector('.intro-tag'); if (tg) tg.textContent = t('app.tagline'); }
  });
  document.addEventListener('keydown', (e) => {
    if (search.isOpen()) return;
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement && document.activeElement.tagName);
    if (e.key === 'Escape') { if (drawerKey()) closeDrawer(); else if (app.route !== 'warehouse') app.go('warehouse'); }
    else if (!typing && (e.key === 'h' || e.key === 'H') && app.route === 'warehouse') app.setHeat(!app.heat);
  });
}
const zoneNames = () => Object.fromEntries(['receiving', 'bulk', 'pick', 'packing', 'shipping'].map((k) => [k, t('zone.' + k)]));

// ---------- boot ----------
let introDone = null;
function skipIntro() {
  if (!introEl) return;
  if (app.world) app.world.finishIntro();
  finishIntro();
}
function finishIntro() {
  if (!introEl) return;
  const el = introEl; introEl = null;
  el.classList.add('is-out');
  setTimeout(() => el.remove(), 700);
  root.classList.remove('is-booting');
  if (introDone) introDone();
}

async function boot() {
  const fontWait = Promise.race([
    Promise.all([
      document.fonts.load('700 40px "Sofia Sans Condensed Variable"', 'MANTIS Приёмка'),
      document.fonts.load('500 40px "Martian Mono Variable"', 'A01 D02'),
      document.fonts.load('400 16px "Sofia Sans Variable"', 'Warehouse Склад'),
    ]),
    new Promise((r) => setTimeout(r, 1800)),
  ]).catch(() => {});
  const [{ createWorld }] = await Promise.all([import('./scene/world.js'), fontWait]);
  mark('world chunk + fonts');
  await yieldTask();
  const W = await createWorld(stage, {
    mobile: app.mobile, reduced, zoneNames: zoneNames(),
    onHover, onSelect: (bi) => { if (bi == null) { if (drawerKey() && drawerKey().startsWith('bin:')) closeDrawer(); return; } app.locateBin(bi, { path: false }); },
    onDoor: (id) => app.doorInfo(id),
  });
  app.world = W;
  window.__rl.world = W;
  W.rig.onInteract = () => { hud.hideHint(); };
  W.onFrame(() => {
    for (const p of pins) {
      const q = W.project(p.x, p.y, p.z);
      p.wrap.style.transform = `translate(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px)`;
      p.wrap.style.opacity = q.on ? '' : '0';
    }
  });
  W.setHeat(app.heat);
  if (app.route === 'factory') { W.setMode('factory'); app.factoryUi.enter(); }
  updateSafe();
  W.rig.safe = { ...W.rig.safeGoal };
  W.rig.jump(W.homeGoal());
  if (app.route !== 'warehouse' && app.route !== 'factory') W.setActive(false);
  mark('world created');
  (window.requestIdleCallback || ((f) => setTimeout(f, 200)))(async () => { app.insightCount = await insightCountAsync(); hud.renderTools(); });
  mark('insights');
  if (doIntro && introEl && app.route === 'warehouse') {
    introEl.classList.add('is-live');
    const done = new Promise((r) => { introDone = r; });
    W.intro(2.5).then(() => finishIntro());
    setTimeout(() => { if (introEl) introEl.classList.add('is-fading'); }, 1500);
    await done;
  } else {
    finishIntro();
    root.classList.remove('is-booting');
  }
  if (!app.still) startSim(app);
  (window.requestIdleCallback || ((f) => setTimeout(f, 1500)))(() => { for (const k of Object.keys(LOAD)) LOAD[k](); });
  setTimeout(() => { window.__ready = true; }, doIntro ? 400 : 60);
}

async function start() {
  await yieldTask(); // let the static splash paint first
  await initStore();
  mark('store');
  await maybeYield(0);
  await buildUi();
  wire();
  if (!doIntro) {
    // No intro: reveal the shell right away; the 3D view streams in behind it.
    finishIntro();
  }
  await boot();
}
start().catch((e) => { console.error(e); });
