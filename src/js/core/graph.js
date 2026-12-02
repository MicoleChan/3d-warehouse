// Shortest paths on the aisle graph + a small TSP (nearest neighbour, then 2-opt) for pick routes.
import { NODES, ADJ } from './layout.js';

export function dijkstra(src) {
  const n = NODES.length;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const heap = [[0, src]];
  dist[src] = 0;
  const push = (it) => {
    heap.push(it);
    let i = heap.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
  };
  const pop = () => {
    const top = heap[0]; const last = heap.pop();
    if (heap.length) {
      heap[0] = last; let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1; let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
      }
    }
    return top;
  };
  while (heap.length) {
    const [d, u] = pop();
    if (d > dist[u]) continue;
    for (const e of ADJ[u]) {
      const nd = d + e.w;
      if (nd < dist[e.to]) { dist[e.to] = nd; prev[e.to] = u; push([nd, e.to]); }
    }
  }
  return { dist, prev };
}

const cache = new Map();
export function sp(src) {
  let r = cache.get(src);
  if (!r) { r = dijkstra(src); cache.set(src, r); if (cache.size > 400) cache.delete(cache.keys().next().value); }
  return r;
}
export const distance = (a, b) => sp(a).dist[b];
export function pathNodes(a, b) {
  const { prev } = sp(a);
  const out = [];
  for (let u = b; u !== -1; u = prev[u]) { out.push(u); if (u === a) break; }
  return out.reverse();
}
export const pathPoints = (a, b) => pathNodes(a, b).map((id) => ({ x: NODES[id].x, z: NODES[id].z }));

export function nearestNode(x, z) {
  let best = 0, bd = Infinity;
  for (const n of NODES) { const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; best = n.id; } }
  return best;
}

// Route through `stops` (node ids) starting and ending at `depot`.
export function tourLength(depot, seq) {
  let d = 0, cur = depot;
  for (const s of seq) { d += distance(cur, s); cur = s; }
  return d + distance(cur, depot);
}
export function optimiseTour(depot, stops) {
  const uniq = [...new Set(stops)];
  // nearest neighbour
  const left = new Set(uniq); const seq = []; let cur = depot;
  while (left.size) {
    let best = null, bd = Infinity;
    for (const s of left) { const d = distance(cur, s); if (d < bd) { bd = d; best = s; } }
    seq.push(best); left.delete(best); cur = best;
  }
  // 2-opt on the closed tour
  const full = [depot, ...seq, depot];
  let improved = true, guard = 0;
  while (improved && guard++ < 60) {
    improved = false;
    for (let i = 1; i < full.length - 2; i++) {
      for (let k = i + 1; k < full.length - 1; k++) {
        const a = full[i - 1], b = full[i], c = full[k], d = full[k + 1];
        const delta = distance(a, c) + distance(b, d) - distance(a, b) - distance(c, d);
        if (delta < -1e-6) { full.splice(i, k - i + 1, ...full.slice(i, k + 1).reverse()); improved = true; }
      }
    }
  }
  return full.slice(1, -1);
}
export function tourPoints(depot, seq) {
  const pts = []; let cur = depot;
  for (const s of [...seq, depot]) {
    const p = pathPoints(cur, s);
    if (pts.length) p.shift();
    pts.push(...p); cur = s;
  }
  return pts;
}
