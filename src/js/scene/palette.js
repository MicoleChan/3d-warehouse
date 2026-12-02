// Colour ramps shared by the 3D scene and the UI (no three.js here, so the shell bundle stays lean).
const hexToRgb = (h) => { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
const ramp = (stops) => {
  const cs = stops.map(([t, hex]) => [t, hexToRgb(hex)]);
  return (v) => {
    v = Math.max(0, Math.min(1, v));
    for (let i = 1; i < cs.length; i++) {
      if (v <= cs[i][0]) { const [t0, a] = cs[i - 1], [t1, b] = cs[i]; const k = (v - t0) / (t1 - t0); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
    }
    return cs[cs.length - 1][1].slice();
  };
};
// Stock level: red (empty) → amber → soft blue (healthy) → pale ice (full).
export const STOCK_STOPS = [[0, '#ef4444'], [0.12, '#f97316'], [0.3, '#f5b54a'], [0.55, '#86aef3'], [0.8, '#a9c6f7'], [1, '#c4d8fa']];
export const stockRgb = ramp(STOCK_STOPS);
// Pick frequency: pale blue (rarely picked) → violet → pink → amber (hot).
export const HEAT_STOPS = [[0, '#dbe5f8'], [0.22, '#b4c6f2'], [0.48, '#9b8af4'], [0.72, '#f472b6'], [1, '#f59e0b']];
export const heatRgb = ramp(HEAT_STOPS);
export const CLEARANCE_HEX = '#8b7cf6';
export const toHex = ([r, g, b]) => '#' + [r, g, b].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
export const stockHex = (v) => toHex(stockRgb(v));
export const cssGradient = (stops) => `linear-gradient(90deg, ${stops.map(([t, c]) => `${c} ${Math.round(t * 100)}%`).join(', ')})`;
