// Boot-time helpers: cooperative yielding (keeps every task short on slow phones) and optional phase timings (?perf).
const ON = typeof location !== 'undefined' && /[?&]perf\b/.test(location.search);
let last = typeof performance !== 'undefined' ? performance.now() : 0;
export function mark(label) {
  if (!ON) return;
  const n = performance.now();
  (window.__perf || (window.__perf = [])).push([label, Math.round((n - last) * 10) / 10, Math.round(n)]);
  last = n;
}
// Give the browser a chance to paint / handle input between chunks of work.
export function yieldTask() {
  if (typeof scheduler !== 'undefined' && scheduler.yield) return scheduler.yield();
  return new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
}
// Yield only if the current slice has run for more than `budget` ms.
let sliceStart = typeof performance !== 'undefined' ? performance.now() : 0;
export async function maybeYield(budget = 30) {
  if (performance.now() - sliceStart < budget) return;
  await yieldTask();
  sliceStart = performance.now();
}
export function resetSlice() { sliceStart = performance.now(); }
