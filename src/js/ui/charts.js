// Lightweight SVG charts (sparklines, demand + forecast, hourly bars).
const NS = 'http://www.w3.org/2000/svg';
const svg = (w, h, cls) => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', `0 0 ${w} ${h}`); s.setAttribute('preserveAspectRatio', 'none'); s.setAttribute('class', cls); return s; };
const ma = (a, k) => a.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - k + 1); j <= i; j++) { s += a[j]; n++; } return s / n; });

export function sparkline(series, fc, { w = 120, h = 28, color = 'var(--text-2)' } = {}) {
  const hist = ma(series, 7);
  const f = fc ? ma([...series.slice(-6), ...fc.slice(0, 21)], 7).slice(6) : [];
  const all = [...hist, ...f];
  const max = Math.max(1e-6, ...all) * 1.1;
  const n = all.length;
  const x = (i) => (i / (n - 1)) * w, y = (v) => h - 1 - (v / max) * (h - 3);
  const s = svg(w, h, 'spark');
  const pts = hist.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = `0,${h} ${pts} ${x(hist.length - 1).toFixed(1)},${h}`;
  s.innerHTML = `<polygon points="${area}" fill="${color}" opacity=".10"/><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.3" vector-effect="non-scaling-stroke"/>` +
    (f.length ? `<polyline points="${[hist.length - 1, ...f.map((_, i) => hist.length + i)].map((i, k) => `${x(i).toFixed(1)},${y(k === 0 ? hist[hist.length - 1] : f[k - 1]).toFixed(1)}`).join(' ')}" fill="none" stroke="var(--accent)" stroke-width="1.3" stroke-dasharray="2 2" vector-effect="non-scaling-stroke"/>` : '');
  return s;
}

export function demandChart(series, fc, { w = 340, h = 120 } = {}) {
  const f = fc.daily;
  const n = series.length + f.length;
  const max = Math.max(1, ...series, ...f.map((v) => v + fc.sd)) * 1.08;
  const bw = w / n;
  const x = (i) => i * bw, y = (v) => h - (v / max) * (h - 6);
  const s = svg(w, h, 'demand');
  let bars = '';
  series.forEach((v, i) => { const yy = y(v); bars += `<rect x="${(x(i) + bw * 0.18).toFixed(2)}" y="${yy.toFixed(1)}" width="${(bw * 0.64).toFixed(2)}" height="${(h - yy).toFixed(1)}" rx="0.6" fill="var(--bar)"/>`; });
  const m = ma(series, 7);
  const line = m.map((v, i) => `${(x(i) + bw / 2).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const o = series.length;
  const band = [...f.map((v, i) => `${(x(o + i) + bw / 2).toFixed(1)},${y(v + fc.sd).toFixed(1)}`), ...f.map((v, i) => `${(x(o + i) + bw / 2).toFixed(1)},${y(Math.max(0, v - fc.sd)).toFixed(1)}`).reverse()].join(' ');
  const fl = [`${(x(o - 1) + bw / 2).toFixed(1)},${y(m[m.length - 1]).toFixed(1)}`, ...f.map((v, i) => `${(x(o + i) + bw / 2).toFixed(1)},${y(v).toFixed(1)}`)].join(' ');
  s.innerHTML = `<rect x="${x(o).toFixed(1)}" y="0" width="${(w - x(o)).toFixed(1)}" height="${h}" fill="var(--accent)" opacity=".05"/>${bars}` +
    `<polyline points="${line}" fill="none" stroke="var(--text)" stroke-width="1.4" vector-effect="non-scaling-stroke" opacity=".85"/>` +
    `<polygon points="${band}" fill="var(--accent)" opacity=".16"/>` +
    `<polyline points="${fl}" fill="none" stroke="var(--accent)" stroke-width="1.6" stroke-dasharray="3 2.5" vector-effect="non-scaling-stroke"/>` +
    `<line x1="${x(o).toFixed(1)}" x2="${x(o).toFixed(1)}" y1="0" y2="${h}" stroke="var(--accent)" stroke-width="1" vector-effect="non-scaling-stroke" opacity=".6"/>`;
  return s;
}

export function hourBars(values, { w = 110, h = 26, hi = -1 } = {}) {
  const max = Math.max(1, ...values);
  const bw = w / values.length;
  const s = svg(w, h, 'hbars');
  s.innerHTML = values.map((v, i) => { const bh = Math.max(1.5, (v / max) * (h - 2)); return `<rect x="${(i * bw + bw * 0.2).toFixed(1)}" y="${(h - bh).toFixed(1)}" width="${(bw * 0.6).toFixed(1)}" height="${bh.toFixed(1)}" rx="1" fill="${i === hi ? 'var(--accent)' : 'var(--bar-2)'}"/>`; }).join('');
  return s;
}
