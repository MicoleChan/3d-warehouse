// Factory tab HUD: a short intro card, a site guide with the two camera views (aerial / gate), and a live
// shift-status strip. All figures are made-up demo data. The cards only exist visually while #/factory is open
// (CSS keys off body[data-route='factory']).
import { h, icon, clear } from './dom.js';
import { t, num, onLang } from './i18n.js';
import { hourBars } from './charts.js';
import { live } from '../core/rng.js';

const SITES = [
  { id: 'main', color: '#2f7cf6' },
  { id: 'wing', color: '#6f5de6' },
  { id: 'annex', color: '#38a0e1' },
  { id: 'gate', color: '#14a05f' },
  { id: 'solar', color: '#e8a21e' },
];

// hourly solar generation (06–17h), shaped like a clear day
const SOLAR = Array.from({ length: 12 }, (_, i) => Math.max(0.04, Math.sin(((i + 0.5) / 12) * Math.PI)) * (0.9 + 0.1 * Math.sin(i * 2.1)));

export function buildFactoryUi(root, app) {
  const intro = h('section.fac-intro.glass');
  const sites = h('section.fac-sites.glass');
  const strip = h('section.fac-strip.glass');
  root.append(intro, sites, strip);

  let view = 'aerial', site = null;
  const L = { lines: 12, oee: 86.4, solar: 842, energy: 6.8 };
  const refs = {};

  const fly = (name) => { if (app.world && app.world.mode === 'factory') app.world.factoryView(name); };

  function renderIntro() {
    const fact = (k, v, u) => h('div.fac-fact', h('b', v, u ? h('span.unit', u) : null), h('span', t(k)));
    const hNow = new Date().getHours();
    clear(intro).append(
      h('div.fac-head', h('span.live-dot'), h('span', t('factory.eyebrow'))),
      h('h2.fac-title', t('factory.name')),
      h('div.fac-plant', t('factory.plant')),
      h('p.fac-blurb', t('factory.blurb')),
      h('div.fac-facts',
        fact('factory.f.founded', '1994'),
        fact('factory.f.staff', num(1860)),
        fact('factory.f.lines', '14'),
        fact('factory.f.site', num(46800), t('factory.u.m2')),
        fact('factory.f.built', num(58400), t('factory.u.m2')),
        fact('factory.f.output', '142k', t('factory.u.units'))),
      h('div.fac-solar',
        h('div.fac-solar-top', h('span.lbl', t('factory.solar')), h('b', '1.18', h('span.unit', 'MWp'))),
        hourBars(SOLAR, { w: 240, h: 28, hi: Math.min(11, Math.max(0, hNow - 6)) }),
        h('div.kpi-foot', t('factory.solar.today'), ' · ', h('b', '6.8 ' + t('factory.mwh')))),
      h('div.fac-hint', icon('expand'), h('span', matchMedia('(pointer: coarse)').matches ? t('cam.hintTouch') : t('cam.hint'))));
  }

  function renderSites() {
    const seg = h('div.seg.fac-seg', { role: 'group', 'aria-label': t('factory.view') },
      ['aerial', 'gate'].map((v) => h('button', {
        type: 'button', class: view === v ? 'is-on' : '', 'aria-pressed': String(view === v), dataset: { view: v },
        onclick: () => { view = v; site = null; renderSites(); fly(v); },
      }, icon(v === 'aerial' ? 'layers' : 'eye'), h('span', t('factory.view.' + v)))));
    clear(sites).append(
      h('div.fac-sites-head', h('span.lbl', t('factory.view')), seg),
      h('div.fac-sites-t', h('b', t('factory.sites')), h('span.muted', t('factory.sites.sub'))),
      h('ul.fac-list', SITES.map((s, i) => h('li', h('button.fac-site', {
        type: 'button', class: site === s.id ? 'is-on' : '', dataset: { site: s.id },
        onclick: () => { site = s.id; view = null; renderSites(); fly(s.id); },
      }, h('i.fac-chip', { style: { background: s.color } }, String(i + 1)),
        h('span.fac-site-t', h('b', t('factory.site.' + s.id)), h('span', t('factory.site.' + s.id + '.d'))), icon('chev'))))));
  }

  function renderStrip() {
    const cell = (key, k, big, unit, extra) => {
      const v = h('b.mid', big);
      refs[key] = v;
      return h('div.fac-m', h('div.lbl', t(k)), h('div.kpi-v', v, unit ? h('span.unit', unit) : null), extra || null);
    };
    clear(strip).append(
      h('div.fac-strip-h', h('span.live-dot'), h('b', t('factory.live'))),
      h('div.fac-ms',
        cell('lines', 'factory.live.lines', `${L.lines}/14`),
        cell('oee', 'factory.live.oee', num(L.oee, 1), '%'),
        cell('solar', 'factory.live.solar', num(L.solar), t('factory.kw')),
        cell('energy', 'factory.live.energy', num(L.energy, 1), t('factory.mwh'))));
  }

  function tick() {
    const j = (v, a, lo, hi) => Math.min(hi, Math.max(lo, v + (live.next() - 0.5) * a));
    L.oee = j(L.oee, 0.6, 82, 91);
    L.solar = Math.round(j(L.solar, 40, 700, 960));
    L.energy = Math.round((L.energy + 0.01) * 100) / 100;
    if (live.chance(0.2)) L.lines = Math.max(11, Math.min(14, L.lines + (live.chance(0.5) ? 1 : -1)));
    if (!refs.oee) return;
    refs.lines.textContent = `${L.lines}/14`; refs.oee.textContent = num(L.oee, 1); refs.solar.textContent = num(L.solar);
    refs.energy.textContent = num(L.energy, 1);
  }

  const renderAll = () => { renderIntro(); renderSites(); renderStrip(); };
  renderAll();
  setInterval(() => { if (app.route === 'factory') tick(); }, 3500);
  onLang(renderAll);
  return {
    // the camera "Overview" button returns to the aerial view
    reset() { if (view !== 'aerial' || site) { view = 'aerial'; site = null; renderSites(); } },
    enter() { view = 'aerial'; site = null; renderSites(); },
  };
}
