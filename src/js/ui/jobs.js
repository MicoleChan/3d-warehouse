// Pallet-move jobs shared by the bin panel, the insights panel and the live simulation.
import { store, setBin, logEvent } from '../core/store.js';
import { BINS } from '../core/layout.js';

export async function replenish(app, s, from, btn, { quiet = false } = {}) {
  if (btn) { btn.disabled = true; btn.classList.add('is-busy'); }
  const to = s.pick;
  const qty = store.binQty[from];
  if (!quiet) app.world.flyToPoints([BINS[from], BINS[to]], { maxZoom: 3.4, el: 0.8 });
  await app.world.agents.job({
    from: { bin: from }, to: { bin: to }, color: '#e8dcc4', speed: quiet ? 7 : 14,
    onPick: () => { setBin(from, s.i, 0); },
    onDrop: () => {
      const room = s.upp - store.binQty[to];
      const moved = Math.min(room, qty);
      setBin(to, s.i, store.binQty[to] + moved);
      if (qty - moved > 0) setBin(from, s.i, qty - moved);
      if (!quiet) app.world.pulseBin(to);
      logEvent('repl', { bin: BINS[to].code });
    },
  });
  if (btn) { btn.disabled = false; btn.classList.remove('is-busy'); }
}
