// Deterministic randomness: every visitor sees the same warehouse on the same day.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
export function rng(seed) {
  const r = mulberry32(typeof seed === 'string' ? hashStr(seed) : seed);
  const api = {
    next: r,
    range: (a, b) => a + (b - a) * r(),
    int: (a, b) => Math.floor(a + (b - a + 1) * r()),
    pick: (arr) => arr[Math.floor(r() * arr.length)],
    chance: (p) => r() < p,
    gauss() { let u = 0, v = 0; while (u === 0) u = r(); while (v === 0) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); },
    shuffle(arr) { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; },
    weighted(items, w) { const tot = items.reduce((s, x) => s + w(x), 0); let k = r() * tot; for (const x of items) { k -= w(x); if (k <= 0) return x; } return items[items.length - 1]; },
  };
  return api;
}
// Non-deterministic helper for the live simulation.
export const live = rng((Date.now() ^ (Math.random() * 1e9)) >>> 0);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sum = (a, f = (x) => x) => a.reduce((s, x) => s + f(x), 0);
export const avg = (a, f) => (a.length ? sum(a, f) / a.length : 0);
export const pad = (n, w = 2) => String(n).padStart(w, '0');
