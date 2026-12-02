// Docks view: a full gantt of the ten doors with a live "now" line, plus the at-door / arriving lists.
import { h, icon, clear } from '../ui/dom.js';
import { t, num, plural, hm, dur } from '../ui/i18n.js';
import { store, on } from '../core/store.js';
import { DOORS } from '../core/layout.js';
import { apptStatus, HOUR } from '../core/ops.js';

export function mountDocks(el, app) {
  const head = h('div.view-head'), wrap = h('div.docks-grid');
  el.append(head, wrap);
  let sel = null, gantt = null, first = true;
  function render() {
    const keep = gantt ? gantt.scrollLeft : null;
    const now = Date.now();
    const w0 = store.win0, w1 = store.win1;
    const pct = (x) => ((x - w0) / (w1 - w0)) * 100;
    clear(head).append(h('div', h('h1.view-title', t('docks.title')), h('p.view-sub', t('docks.sub', { n: { n: store.appts.length, w: 'appt' } }))),
      h('div.strip-legend', h('span.lg.t-in', t('docks.in')), h('span.lg.t-out', t('docks.out')), h('span.lg.s-atDoor', t('st.atDoor')), h('span.lg.s-late', t('st.late')), h('span.lg.s-done', t('st.done'))));
    const ticks = [];
    for (let k = Math.ceil(w0 / HOUR) * HOUR; k <= w1; k += HOUR) ticks.push(h('span.gt-tick', { style: { left: pct(k) + '%' } }, hm(k)));
    const rows = DOORS.map((d) => {
      const list = store.appts.filter((a) => a.door === d.id);
      const cur = list.find((a) => apptStatus(a, now) === 'atDoor');
      return h('div.gt-row',
        h('div.gt-door', h('b', d.id), h('span', { class: 't-' + d.type }, d.type === 'in' ? t('docks.in') : t('docks.out')), h('span.muted', cur ? t('st.atDoor') : t('docks.free'))),
        h('div.gt-track', list.map((a) => {
          const st = apptStatus(a, now);
          return h('button.gt-b', { class: `t-${a.type} s-${st}${sel === a.id ? ' is-sel' : ''}`, style: { left: pct(a.start) + '%', width: Math.max(1.2, pct(a.end) - pct(a.start)) + '%' }, onclick: () => { sel = a.id; render(); } },
            h('b', a.party), h('span', `${hm(a.start)} · ${plural(a.pallets, 'pallet')}`));
        })));
    });
    const at = store.appts.filter((a) => apptStatus(a, now) === 'atDoor');
    const next = store.appts.filter((a) => ['arriving', 'scheduled', 'late'].includes(apptStatus(a, now))).sort((a, b) => a.start - b.start).slice(0, 6);
    const item = (a) => { const st = apptStatus(a, now); return h('button.dl-item', { onclick: () => { sel = a.id; render(); } }, h('b.code', a.door), h('span', h('b', a.party), h('span.muted', `${hm(a.start)} · ${a.ref} · ${plural(a.pallets, 'pallet')}`)), h('span.pill', { class: 's-' + st }, t('st.' + st))); };
    const selA = store.appts.find((a) => a.id === sel);
    clear(wrap).append(
      gantt = h('div.gantt.glass-card', h('div.gt-inner', h('div.gt-axis', ticks), h('div.gt-rows', rows, h('div.gt-now', { style: { left: `calc(128px + (100% - 128px) * ${pct(now) / 100})` } }, h('span', hm(now)))))),
      h('div.docks-side',
        selA ? h('div.dcard.glass-card', h('div.eyebrow', `${selA.door} · ${selA.type === 'in' ? t('docks.in') : t('docks.out')}`), h('h2.dcard-t', selA.party), h('p.muted', `${selA.ref} · ${hm(selA.start)}–${hm(selA.end)} · ${plural(selA.pallets, 'pallet')}`), h('span.pill', { class: 's-' + apptStatus(selA, now) }, t('st.' + apptStatus(selA, now))),
          h('button.btn.primary', { onclick: () => { app.go('warehouse'); setTimeout(() => app.world && app.world.flyToDoor(selA.door), 60); } }, icon('warehouse'), t('docks.show3d'))) : null,
        h('div.glass-card', h('div.lbl', t('docks.atDoors'), ` · ${at.length}`), at.map(item)),
        h('div.glass-card', h('div.lbl', t('docks.next')), next.map(item))));
    requestAnimationFrame(() => {
      if (!gantt) return;
      if (first) { const inner = gantt.firstChild; gantt.scrollLeft = Math.max(0, 128 + (inner.scrollWidth - 128 - 32) * (pct(now) / 100) - gantt.clientWidth * 0.3); first = false; }
      else if (keep != null) gantt.scrollLeft = keep;
    });
  }
  render();
  const off = on('appts', render);
  const iv = setInterval(render, 30000);
  return () => { off(); clearInterval(iv); };
}
