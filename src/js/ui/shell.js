// App frame: top bar with navigation, clock and language toggle, the phone tab bar, the honesty badge
// and a tiny hash router (#/factory, #/warehouse, #/inventory, #/orders, #/docks).
import { h, icon, logo, clear } from './dom.js';
import { t, getLang, setLang, onLang, hm, dayLabel } from './i18n.js';
import { store, on, resetSandbox } from '../core/store.js';

export const ROUTES = ['factory', 'warehouse', 'inventory', 'orders', 'docks'];
const NAV_ICON = { factory: 'factory', warehouse: 'warehouse', inventory: 'inventory', orders: 'orders', docks: 'docks' };

export function buildShell(root, app) {
  const top = h('header.topbar');
  const tabbar = h('nav.tabbar');
  const badge = h('div.badge');
  root.append(top, tabbar, badge);

  const waiting = () => store.orders.filter((o) => o.status === 'waiting').length;
  function navItems(cls) {
    return ROUTES.map((r) => h('a.' + cls, { href: '#/' + r, dataset: { r }, class: app.route === r ? 'is-on' : '' },
      icon(NAV_ICON[r]), h('span', t('nav.' + r)), r === 'orders' ? h('span.count', String(waiting())) : null));
  }
  const clock = h('div.clock');
  const tick = () => { clock.innerHTML = `<b>${hm(Date.now())}</b><span>${dayLabel()} · ${t('app.shift')}</span>`; };
  function render() {
    clear(top).append(
      h('a.brand', { href: '#/warehouse' }, logo(), h('div.brand-txt', h('b', 'MANTIS'), h('span', t('app.site')))),
      h('nav.nav', navItems('nav-a')),
      h('div.top-right',
        h('button.search-btn', { onclick: () => app.openSearch() }, icon('search'), h('span', t('search.btn')), h('kbd', navigator.platform && /Mac/.test(navigator.platform) ? '⌘K' : 'Ctrl K')),
        clock,
        h('div.lang-btn', { role: 'group', 'aria-label': t('common.language') },
          ['en', 'ru'].map((l) => h('button', { type: 'button', lang: l, class: getLang() === l ? 'is-on' : '', 'aria-pressed': String(getLang() === l), title: l === 'en' ? 'English' : 'Русский', onclick: () => setLang(l) }, l.toUpperCase())))));
    clear(tabbar).append(...navItems('tab-a'));
    clear(badge).append(
      h('button.badge-reset', { onclick: () => { if (confirm(t('reset.confirm'))) resetSandbox(); }, title: t('badge.reset') }, icon('refresh'), h('span', t('badge.reset'))));
    tick();
  }
  render();
  setInterval(tick, 15000);
  onLang(render);
  on('orders', () => { for (const c of root.querySelectorAll('[data-r="orders"] .count')) c.textContent = String(waiting()); });
  return {
    setRoute(r) { for (const a of root.querySelectorAll('[data-r]')) a.classList.toggle('is-on', a.dataset.r === r); },
  };
}

export function initRouter(app, onRoute) {
  const parse = () => { const r = (location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] || 'warehouse'); return ROUTES.includes(r) ? r : 'warehouse'; };
  window.addEventListener('hashchange', () => onRoute(parse()));
  app.go = (r) => { if (parse() !== r || !location.hash) location.hash = '#/' + r; else onRoute(r); };
  return parse();
}
