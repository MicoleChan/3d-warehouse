// Drawer (right panel / bottom sheet on phones), hover tooltip and toasts.
import { h, icon, clear } from './dom.js';
import { t } from './i18n.js';

let drawer, dBody, dHead, current = null, onChange = null;
export function initOverlay(root, { onDrawer }) {
  onChange = onDrawer;
  drawer = h('aside.drawer', { 'aria-hidden': 'true' },
    h('div.drawer-grip', { onclick: () => drawer.classList.toggle('is-min') }),
    dHead = h('div.drawer-head'),
    dBody = h('div.drawer-body'));
  root.append(drawer, h('div.toasts#toasts'), h('div.tip#tip'));
}
export function openDrawer({ key, eyebrow, title, sub, body, onClose, wide = false }) {
  if (current && current.key !== key && current.onClose) current.onClose();
  current = { key, onClose };
  clear(dHead).append(
    h('div.drawer-titles', eyebrow ? h('div.eyebrow', eyebrow) : null, h('h2.drawer-title', title), sub ? h('div.drawer-sub', sub) : null),
    h('button.icon-btn.drawer-x', { 'aria-label': t('common.close'), title: t('common.close'), onclick: () => closeDrawer() }, icon('close')));
  clear(dBody).append(body);
  dBody.scrollTop = 0;
  drawer.classList.toggle('is-wide', wide);
  drawer.classList.remove('is-min');
  drawer.classList.add('is-open'); drawer.setAttribute('aria-hidden', 'false');
  document.body.classList.add('has-drawer');
  onChange && onChange(true, key);
  return dBody;
}
export function drawerKey() { return current && current.key; }
export function closeDrawer() {
  if (!current) return;
  const c = current; current = null;
  drawer.classList.remove('is-open'); drawer.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('has-drawer');
  c.onClose && c.onClose();
  onChange && onChange(false, null);
}
export function drawerEl() { return drawer; }

export function tip(content, x, y) {
  const el = document.getElementById('tip');
  if (!content) { el.classList.remove('is-on'); return; }
  if (typeof content === 'string') el.innerHTML = content; else clear(el).append(content);
  el.classList.add('is-on');
  const r = el.getBoundingClientRect();
  let nx = x + 18, ny = y + 18;
  if (nx + r.width > innerWidth - 12) nx = x - r.width - 18;
  if (ny + r.height > innerHeight - 12) ny = y - r.height - 18;
  el.style.transform = `translate(${Math.round(nx)}px, ${Math.round(ny)}px)`;
}
export function toast(text, kind = 'ok') {
  const box = document.getElementById('toasts');
  const el = h('div.toast', { class: 'k-' + kind }, icon(kind === 'err' ? 'alert' : 'check'), h('span', text));
  box.append(el);
  requestAnimationFrame(() => el.classList.add('is-in'));
  setTimeout(() => { el.classList.remove('is-in'); setTimeout(() => el.remove(), 400); }, 3200);
}
