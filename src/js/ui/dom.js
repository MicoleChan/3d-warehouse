// Tiny hyperscript + icon set.
export function h(sel, props, ...kids) {
  if (props == null || typeof props !== 'object' || props instanceof Node || Array.isArray(props)) { if (props != null) kids.unshift(props); props = {}; }
  const m = sel.match(/^([a-z0-9-]+)?((?:[.#][\w-]+)*)$/i);
  const el = document.createElement((m && m[1]) || 'div');
  if (m && m[2]) for (const part of m[2].match(/[.#][\w-]+/g)) { if (part[0] === '.') el.classList.add(part.slice(1)); else el.id = part.slice(1); }
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className += (el.className ? ' ' : '') + v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'text') el.textContent = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, kids);
  return el;
}
function append(el, kids) {
  for (const k of kids) {
    if (k == null || k === false) continue;
    if (Array.isArray(k)) append(el, k);
    else el.appendChild(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}
export const $ = (s, r = document) => r.querySelector(s);
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

const P = {
  factory: '<path d="M3.5 20.5V9.6l5 3.1V9.6l5 3.1V4.5H17v16"/><path d="M3 20.5h18"/><path d="M7 16.5h1.5M11.5 16.5H13M15.2 8h.1"/>',
  eye: '<path d="M2.8 12S6.2 5.8 12 5.8 21.2 12 21.2 12 17.8 18.2 12 18.2 2.8 12 2.8 12z"/><circle cx="12" cy="12" r="2.8"/>',
  warehouse: '<path d="M3 20V9.2l9-5 9 5V20"/><path d="M7 20v-7h10v7"/><path d="M7 16.5h10"/>',
  inventory: '<rect x="3.5" y="3.5" width="7" height="7" rx="1"/><rect x="13.5" y="3.5" width="7" height="7" rx="1"/><rect x="3.5" y="13.5" width="7" height="7" rx="1"/><rect x="13.5" y="13.5" width="7" height="7" rx="1"/>',
  orders: '<rect x="5" y="4.5" width="14" height="16" rx="1.5"/><path d="M9 3.5h6v3H9z"/><path d="M8.5 11h7M8.5 14.5h7M8.5 18h4"/>',
  docks: '<path d="M3.5 20V8.5L12 4l8.5 4.5V20"/><path d="M7.5 20v-7h9v7"/><path d="M7.5 15.5h9M7.5 18h9"/>',
  search: '<circle cx="11" cy="11" r="6.2"/><path d="M20 20l-4.6-4.6"/>',
  route: '<circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="6" r="2.2"/><path d="M8.2 18H14a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h5.8"/>',
  scan: '<path d="M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3"/><path d="M8 8.5v7M10.5 8.5v7M13 8.5v7M16 8.5v7"/>',
  spark: '<path d="M11 3.5l1.9 5.1 5.1 1.9-5.1 1.9L11 17.5l-1.9-5.1L4 10.5l5.1-1.9z"/><path d="M18.5 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
  flame: '<path d="M12 21c-3.6 0-6.2-2.5-6.2-5.8 0-3.2 2.5-5.2 3.7-7.6.3 1.7 1.2 2.7 2.3 3.3.2-3.1 1.6-5.8 4.1-7.4-.4 2.7.6 4.7 1.6 6.3 1 1.5 1.7 3 1.7 5 0 3.5-3.1 6.2-7.2 6.2z"/>',
  layers: '<path d="M12 4l8.5 4.6L12 13.2 3.5 8.6z"/><path d="M3.5 13l8.5 4.6 8.5-4.6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  chev: '<path d="M9 6l6 6-6 6"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
  rotl: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.5v4h4"/>',
  rotr: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/>',
  expand: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  pallet: '<path d="M4.5 5.5h15v10h-15z"/><path d="M3 17.5h18M5 17.5v2.5M12 17.5v2.5M19 17.5v2.5"/><path d="M12 5.5v10"/>',
  ext: '<path d="M14 4h6v6M20 4l-8.5 8.5"/><path d="M18 14v5.5H4.5V6H10"/>',
  alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4.5M12 17.2v.3"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
  play: '<path d="M8 5.5l11 6.5-11 6.5z"/>',
  refresh: '<path d="M19.5 7.5A8 8 0 1 0 20 13"/><path d="M20 3.5v4.5h-4.5"/>',
  box: '<path d="M12 3.5l8 4.2v8.6l-8 4.2-8-4.2V7.7z"/><path d="M4 7.7l8 4.2 8-4.2M12 11.9v8.6"/>',
  dot: '<circle cx="12" cy="12" r="3.5"/>',
  globe: '<circle cx="12" cy="12" r="8.2"/><path d="M3.8 12h16.4M12 3.8c2.3 2.3 3.4 5 3.4 8.2s-1.1 5.9-3.4 8.2c-2.3-2.3-3.4-5-3.4-8.2S9.7 6.1 12 3.8z"/>',
};
export function icon(name, cls = '') {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  s.setAttribute('class', 'ic ' + cls);
  s.innerHTML = P[name] || P.dot;
  return s;
}
export const iconHTML = (name, cls = '') => `<svg viewBox="0 0 24 24" aria-hidden="true" class="ic ${cls}">${P[name] || P.dot}</svg>`;

// Logo mark: three rack uprights and a beam of light.
export function logo() {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 32 32'); s.setAttribute('class', 'logo-mark'); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = '<rect x="1" y="1" width="30" height="30" rx="8" fill="#ffffff" stroke="rgba(60,90,160,.22)"/><path d="M9 24V9M16 24V9M23 24V9" stroke="#8da2c7" stroke-width="1.6"/><path d="M8 14h16M8 19h16" stroke="#7fa6f5" stroke-width="1.6"/><rect x="17.3" y="15.2" width="4.4" height="3" rx=".6" fill="#2f7cf6"/><path d="M19.5 15V4" stroke="url(#rlg)" stroke-width="2.4" stroke-linecap="round"/><defs><linearGradient id="rlg" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#2f7cf6"/><stop offset="1" stop-color="#2f7cf6" stop-opacity="0"/></linearGradient></defs>';
  return s;
}
