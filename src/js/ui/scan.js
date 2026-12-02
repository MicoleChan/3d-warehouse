// Inbound scan: barcode → SKU → putaway rule → the pallet is moved from the dock into its slot.
import { h, icon, clear } from './dom.js';
import { t, tr, num, plural } from './i18n.js';
import { store, addQty, logEvent, bump, onHand } from '../core/store.js';
import { BINS, DOORS } from '../core/layout.js';
import { putawayTarget } from '../core/intel.js';
import { apptStatus } from '../core/ops.js';
import { stockHex } from '../scene/palette.js';
import { live } from '../core/rng.js';
import { openDrawer } from './overlay.js';

const session = [];

function currentTruck() {
  const now = Date.now();
  const at = store.appts.filter((a) => a.type === 'in' && apptStatus(a, now) === 'atDoor');
  return at[0] || store.appts.find((a) => a.type === 'in' && a.end > now) || store.appts.find((a) => a.type === 'in');
}

export function openScan(app) {
  const truck = currentTruck();
  const door = DOORS.find((d) => d.id === truck.door) || DOORS[0];
  const pool = store.skus.filter((s) => truck.cats.includes(s.cat) && !s.dead);
  const samples = live.shuffle(pool.slice()).slice(0, 3);
  const body = h('div.scanp');
  const input = h('input.scan-in', { type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: t('scan.placeholder'), 'aria-label': t('scan.placeholder'), onkeydown: (e) => { if (e.key === 'Enter') go(input.value); } });
  const out = h('div.scan-out');
  const recent = h('div.recent');
  body.append(
    h('p.lead', t('scan.lead')),
    h('div.truckcard', icon('docks'), h('div', h('b', `${truck.door} · ${truck.party}`), h('span.muted', `${truck.ref} · ${plural(truck.pallets, 'pallet')}`)), h('span.pill.s-atDoor', t('scan.unloading'))),
    h('div.scanner', h('div.scan-line'), icon('scan'), input, h('button.btn.primary', { onclick: () => go(input.value) }, t('scan.btn'))),
    h('div.samples', h('span.lbl', t('scan.try')), samples.map((s) => h('button.chip', { onclick: () => { input.value = s.bar; go(s.bar); } }, h('span.code', s.bar), h('span', tr(s.name))))),
    h('button.btn.ghost.wide', { onclick: () => { const s = live.pick(pool.length ? pool : store.skus); input.value = s.bar; go(s.bar); } }, icon('refresh'), t('scan.random')),
    out, recent);
  const renderRecent = () => {
    clear(recent);
    if (!session.length) return;
    recent.append(h('div.lbl.mt', t('scan.recent')), ...session.slice(0, 6).map((r) => h('button.rscan', { onclick: () => app.locateBin(r.bin) }, h('span.code', BINS[r.bin].code), h('span', tr(store.skus[r.sku].name)), h('span.muted', '+' + num(r.qty)))));
  };
  renderRecent();
  let busy = false;
  async function go(code) {
    code = String(code || '').trim().toUpperCase();
    if (!code || busy) return;
    const s = store.skus.find((x) => x.bar === code || x.code === code);
    if (!s) {
      clear(out).append(h('div.scan-err', icon('alert'), t('scan.unknown')));
      input.classList.remove('shake'); void input.offsetWidth; input.classList.add('shake');
      return;
    }
    const qty = Math.max(s.upl, Math.round((s.upp * live.range(0.45, 0.95)) / s.upl) * s.upl);
    const target = putawayTarget(s, qty);
    if (!target) { clear(out).append(h('div.scan-err', icon('alert'), t('scan.full'))); return; }
    busy = true;
    const b = BINS[target.bin];
    const col = stockHex(Math.min(1, qty / s.upp));
    const status = h('div.scan-status', h('span.spin'), t('scan.enroute'));
    clear(out).append(h('div.scan-res',
      h('div.scan-prod', h('b', tr(s.name)), h('span.muted', `${s.code} · ${t('scan.pallet', { units: { n: qty, w: 'unit' } })}`), h('span.vel', { class: 'v-' + s.velocity }, t('vel.' + s.velocity))),
      h('div.scan-arrow', icon('arrow')),
      h('div.scan-target', h('span.lbl', t('scan.target')), h('b.code.big', b.code), h('span', t('zone.' + b.zone) + ' · ' + t('scan.dist', { m: Math.round(b.dist) })), h('span.rule', icon('spark'), t('scan.rule.' + target.rule))),
      status));
    const W = app.world;
    app.clearFocus(true);
    W.select(target.bin);
    W.setDim((i) => store.binSku[i] === s.i || i === target.bin);
    const pts = W.pathPoints(door.node, b.node);
    const r = W.ribbon(pts, { color: '#2f7cf6', width: 0.6 });
    app.focus.ribbons.push(r);
    W.revealRibbon(r, 1.1);
    app.setPins([{ x: b.x, y: b.y + b.slotH + 0.4, z: b.z, el: h('div.pin-tag.accent', icon('pallet'), b.code) }]);
    W.flyToPoints([{ x: door.x, z: 31 }, ...pts, { x: b.x, z: b.z, y: b.y + 2 }], { el: 0.82, pad: 1.18, maxZoom: 3.2 });
    await W.agents.job({
      from: { node: door.node }, to: { bin: target.bin }, color: col, speed: 14,
      onDrop: () => {
        addQty(target.bin, s.i, qty);
        W.pulseBin(target.bin);
        bump('inbound', 1);
        logEvent('putaway', { sku: s.i, bin: b.code });
      },
    });
    session.unshift({ sku: s.i, bin: target.bin, qty });
    clear(status).append(icon('check'), t('scan.done', { qty: num(onHand(s.i)) }));
    status.classList.add('is-done');
    renderRecent();
    busy = false;
    input.value = ''; input.focus({ preventScroll: true });
  }
  openDrawer({ key: 'tool:scan', eyebrow: t('tools.scan'), title: t('scan.title'), body, onClose: () => { app.clearFocus(); app.toolClosed('scan'); } });
  app.world.flyToPoints([{ x: door.x - 10, z: 14 }, { x: door.x + 10, z: 38 }], { el: 0.8, pad: 1.3, maxZoom: 2.6 });
  setTimeout(() => { if (!matchMedia('(pointer: coarse)').matches) input.focus({ preventScroll: true }); }, 80);
}
