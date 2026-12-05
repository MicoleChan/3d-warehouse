import { warehouseDataset } from './dataset';
import type { DeliveryView, DispatchView, PickJobView } from './dataset';
import type { NavGrid, RackLevel, WarehouseLayout } from './warehouseLayout';
import type {
  InventoryLedgerBalance,
  PickItemStatus,
  QualityGrade,
  StockStatus,
  UnitOfMeasurement,
  WarehouseCode,
  WarehousePickJobItem,
} from './types';

// ---------------------------------------------------------------------------------------------
// Labels (English UI chrome; business data is displayed as-is)
// ---------------------------------------------------------------------------------------------
export const PICK_ITEM_STATUS_LABEL: Record<PickItemStatus, string> = {
  PLANNED: 'Planned',
  PICKED: 'Picked',
  DISPATCH_RECEIVED: 'Dispatch received',
  DISPATCH_VERIFIED: 'Dispatch verified',
  DISPATCHED: 'Dispatched',
  CANCELLED: 'Cancelled',
};
export const QUALITY_GRADE_LABEL: Record<QualityGrade, string> = {
  GOOD: 'Good',
  DEFECTIVE: 'Defective',
  UNCLASSIFIED: 'Unclassified',
  REWORKED: 'Reworked',
  PENDING_REWORK: 'Pending rework',
  RUINED: 'Ruined',
  BRAND_NEW: 'Brand new',
};
export const STOCK_STATUS_LABEL: Record<StockStatus, string> = {
  empty: 'Empty',
  low: 'Low stock',
  healthy: 'Healthy',
  reserved: 'Reserved',
};
export const STOCK_STATUS_COLOR: Record<StockStatus, string> = {
  empty: '#c3cde0',
  low: '#f59e0b',
  healthy: '#c6ab82',
  reserved: '#8b6cf0',
};
export const humanize = (value: string) => value.toLowerCase().replace(/_/g, ' ').replace(/^\w/, (char) => char.toUpperCase());
export const formatQuantity = (value: number) =>
  Number.isInteger(value) ? value.toLocaleString('en-US') : value.toLocaleString('en-US', { maximumFractionDigits: 2 });
export const pluralize = (count: number, singular: string, plural = `${singular}s`) =>
  `${count} ${count === 1 ? singular : plural}`;
export const formatRemark = (remark: string | null | undefined) =>
  (remark ?? '').replace(/[（(]\s*(?:ZONE_DIRECT|INTEGRATED)\s*[）)]/gi, '').trim();
export const formatDateTime = (iso: string | null | undefined) => {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' }) + ' UTC';
};

// ---------------------------------------------------------------------------------------------
// Level stock / reservation / pick activity
// ---------------------------------------------------------------------------------------------
export interface LevelStockInfo {
  spaceId: string;
  balances: InventoryLedgerBalance[];
  quantity: number;
  reservedQuantity: number;
  availableQuantity: number;
  unitOfMeasurement: UnitOfMeasurement | null;
  status: StockStatus;
  pickItems: WarehousePickJobItem[];
  /** 0…1 pick-activity heat (planned lines hottest, dispatched history coolest). */
  pickHeat: number;
}

const RESERVED_RATIO_THRESHOLD = 0.2;
const lowQuantityThreshold = (() => {
  const byUnit = new Map<UnitOfMeasurement, number[]>();
  for (const balance of warehouseDataset.balances) {
    if (balance.quantity <= 0) continue;
    const list = byUnit.get(balance.unitOfMeasurement) ?? [];
    list.push(balance.quantity);
    byUnit.set(balance.unitOfMeasurement, list);
  }
  const thresholds = new Map<UnitOfMeasurement, number>();
  for (const [unit, values] of byUnit) {
    values.sort((a, b) => a - b);
    thresholds.set(unit, values[Math.floor(values.length * 0.25)] ?? 0);
  }
  return thresholds;
})();

const PICK_HEAT_BY_STATUS: Record<PickItemStatus, number> = {
  PLANNED: 1,
  PICKED: 0.8,
  DISPATCH_RECEIVED: 0.7,
  DISPATCH_VERIFIED: 0.7,
  DISPATCHED: 0.35,
  CANCELLED: 0,
};

const levelStockCache = new Map<string, LevelStockInfo>();
export function getLevelStock(spaceId: string): LevelStockInfo {
  const cached = levelStockCache.get(spaceId);
  if (cached) return cached;
  const balances = warehouseDataset.balancesBySpaceId.get(spaceId) ?? [];
  const quantity = balances.reduce((sum, balance) => sum + balance.quantity, 0);
  const reservedQuantity = balances.reduce((sum, balance) => sum + balance.reservedQuantity, 0);
  const unit = balances[0]?.unitOfMeasurement ?? null;
  let status: StockStatus = 'empty';
  if (quantity > 0) {
    if (reservedQuantity / quantity >= RESERVED_RATIO_THRESHOLD) status = 'reserved';
    else if (unit && quantity <= (lowQuantityThreshold.get(unit) ?? 0)) status = 'low';
    else status = 'healthy';
  }
  const pickItems = warehouseDataset.pickJobItemsBySpaceId.get(spaceId) ?? [];
  const pickHeat = pickItems.reduce((max, item) => Math.max(max, PICK_HEAT_BY_STATUS[item.pickItemStatus]), 0);
  const info: LevelStockInfo = {
    spaceId,
    balances,
    quantity,
    reservedQuantity,
    availableQuantity: Math.max(0, quantity - reservedQuantity),
    unitOfMeasurement: unit,
    status,
    pickItems,
    pickHeat,
  };
  levelStockCache.set(spaceId, info);
  return info;
}

// ---------------------------------------------------------------------------------------------
// Aisle-graph path finding (A* on the occupancy grid) and pick-path optimisation
// ---------------------------------------------------------------------------------------------
export interface Point2 {
  x: number;
  z: number;
}
/** Strictly orthogonal 4-neighbor walking keeps routes clean and parallel to rack aisles. */
const ORTHO_NEIGHBORS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

class MinHeap {
  private costs: number[] = [];
  private values: number[] = [];
  get size() {
    return this.values.length;
  }
  push(cost: number, value: number) {
    let index = this.values.length;
    this.costs.push(cost);
    this.values.push(value);
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (this.costs[parent] <= this.costs[index]) break;
      this.swap(parent, index);
      index = parent;
    }
  }
  pop(): { cost: number; value: number } {
    const top = { cost: this.costs[0], value: this.values[0] };
    const lastCost = this.costs.pop() as number;
    const lastValue = this.values.pop() as number;
    if (this.values.length) {
      this.costs[0] = lastCost;
      this.values[0] = lastValue;
      let index = 0;
      for (;;) {
        const left = index * 2 + 1;
        const right = left + 1;
        let smallest = index;
        if (left < this.values.length && this.costs[left] < this.costs[smallest]) smallest = left;
        if (right < this.values.length && this.costs[right] < this.costs[smallest]) smallest = right;
        if (smallest === index) break;
        this.swap(smallest, index);
        index = smallest;
      }
    }
    return top;
  }
  private swap(a: number, b: number) {
    [this.costs[a], this.costs[b]] = [this.costs[b], this.costs[a]];
    [this.values[a], this.values[b]] = [this.values[b], this.values[a]];
  }
}

const cellIndexOf = (nav: NavGrid, point: Point2) => {
  const col = Math.min(nav.cols - 1, Math.max(0, Math.floor((point.x - nav.minX) / nav.cell)));
  const row = Math.min(nav.rows - 1, Math.max(0, Math.floor((point.z - nav.minZ) / nav.cell)));
  return row * nav.cols + col;
};
const cellCenter = (nav: NavGrid, index: number): Point2 => ({
  x: nav.minX + ((index % nav.cols) + 0.5) * nav.cell,
  z: nav.minZ + (Math.floor(index / nav.cols) + 0.5) * nav.cell,
});

/** Gentle wall-hugging penalty so paths stay centred down the aisle rather than grazing racks. */
function stepPenalty(nav: NavGrid, neighbor: number): number {
  const clr = nav.clearance[neighbor];
  if (clr <= 1) return nav.cell * 0.45;
  if (clr === 2) return nav.cell * 0.15;
  return 0;
}

/** Nearest walkable cell (breadth-first ring search) to a world point. */
export function nearestWalkableCell(nav: NavGrid, point: Point2): number {
  const start = cellIndexOf(nav, point);
  if (!nav.blocked[start]) return start;
  const seen = new Set<number>([start]);
  let frontier = [start];
  while (frontier.length) {
    const next: number[] = [];
    for (const index of frontier) {
      const col = index % nav.cols;
      const row = Math.floor(index / nav.cols);
      for (const [dc, dr] of ORTHO_NEIGHBORS) {
        const nc = col + dc;
        const nr = row + dr;
        if (nc < 0 || nr < 0 || nc >= nav.cols || nr >= nav.rows) continue;
        const neighbor = nr * nav.cols + nc;
        if (seen.has(neighbor)) continue;
        seen.add(neighbor);
        if (!nav.blocked[neighbor]) return neighbor;
        next.push(neighbor);
      }
    }
    frontier = next;
  }
  return start;
}

function dijkstraFrom(nav: NavGrid, source: number): Float64Array {
  const dist = new Float64Array(nav.cols * nav.rows).fill(Infinity);
  const heap = new MinHeap();
  dist[source] = 0;
  heap.push(0, source);
  while (heap.size) {
    const { cost, value } = heap.pop();
    if (cost > dist[value]) continue;
    const col = value % nav.cols;
    const row = Math.floor(value / nav.cols);
    for (const [dc, dr] of ORTHO_NEIGHBORS) {
      const nc = col + dc;
      const nr = row + dr;
      if (nc < 0 || nr < 0 || nc >= nav.cols || nr >= nav.rows) continue;
      const neighbor = nr * nav.cols + nc;
      if (nav.blocked[neighbor]) continue;
      const next = cost + nav.cell + stepPenalty(nav, neighbor);
      if (next < dist[neighbor]) {
        dist[neighbor] = next;
        heap.push(next, neighbor);
      }
    }
  }
  return dist;
}

function aStarCells(nav: NavGrid, from: number, to: number): number[] | null {
  if (from === to) return [from];
  const total = nav.cols * nav.rows;
  const gScore = new Float64Array(total).fill(Infinity);
  const closed = new Uint8Array(total);
  const parent = new Int32Array(total).fill(-1);
  const dirFrom = new Int8Array(total).fill(-1);
  const goalCol = to % nav.cols;
  const goalRow = Math.floor(to / nav.cols);
  const heuristic = (index: number) => {
    const dx = Math.abs((index % nav.cols) - goalCol);
    const dz = Math.abs(Math.floor(index / nav.cols) - goalRow);
    return (dx + dz) * nav.cell;
  };
  const heap = new MinHeap();
  gScore[from] = 0;
  heap.push(heuristic(from), from);
  while (heap.size) {
    const { value } = heap.pop();
    if (closed[value]) continue;
    closed[value] = 1;
    if (value === to) {
      const cells = [to];
      let cursor = to;
      let guard = 0;
      while (parent[cursor] !== -1 && guard++ < total) {
        cursor = parent[cursor];
        cells.push(cursor);
      }
      return cells.reverse();
    }
    const col = value % nav.cols;
    const row = Math.floor(value / nav.cols);
    const prevDir = dirFrom[value];
    for (let dir = 0; dir < ORTHO_NEIGHBORS.length; dir++) {
      const [dc, dr] = ORTHO_NEIGHBORS[dir];
      const nc = col + dc;
      const nr = row + dr;
      if (nc < 0 || nr < 0 || nc >= nav.cols || nr >= nav.rows) continue;
      const neighbor = nr * nav.cols + nc;
      if (nav.blocked[neighbor] || closed[neighbor]) continue;
      const turnPenalty = prevDir !== -1 && prevDir !== dir ? nav.cell * 0.2 : 0;
      const tentative = gScore[value] + nav.cell + stepPenalty(nav, neighbor) + turnPenalty;
      if (tentative < gScore[neighbor]) {
        gScore[neighbor] = tentative;
        parent[neighbor] = value;
        dirFrom[neighbor] = dir;
        heap.push(tentative + heuristic(neighbor), neighbor);
      }
    }
  }
  return null;
}

/** Merges consecutive collinear grid steps into clean orthogonal segments without cutting corners across racks. */
function compressOrthogonal(nav: NavGrid, cells: number[]): Point2[] {
  if (!cells.length) return [];
  const points = cells.map((cell) => cellCenter(nav, cell));
  if (points.length <= 2) return points;
  const out: Point2[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = out[out.length - 1];
    const curr = points[i];
    const next = points[i + 1];
    const dx1 = Math.sign(curr.x - prev.x);
    const dz1 = Math.sign(curr.z - prev.z);
    const dx2 = Math.sign(next.x - curr.x);
    const dz2 = Math.sign(next.z - curr.z);
    if (dx1 !== dx2 || dz1 !== dz2) out.push(curr);
  }
  out.push(points[points.length - 1]);
  return out;
}

/** Walkable orthogonal polyline between two aisle points; falls back to the nearest connected aisle cell, never piercing walls. */
export function findWalkPath(nav: NavGrid, from: Point2, to: Point2): Point2[] {
  const start = nearestWalkableCell(nav, from);
  const goal = nearestWalkableCell(nav, to);
  let cells = aStarCells(nav, start, goal);
  if (!cells) {
    // Goal fell in a disconnected pocket: walk to the closest reachable cell on the start component.
    const dist = dijkstraFrom(nav, start);
    const target = cellCenter(nav, goal);
    let bestCell = start;
    let bestScore = Infinity;
    for (let i = 0; i < dist.length; i++) {
      if (!Number.isFinite(dist[i])) continue;
      const p = cellCenter(nav, i);
      const d = Math.hypot(p.x - target.x, p.z - target.z);
      if (d < bestScore) {
        bestScore = d;
        bestCell = i;
      }
    }
    cells = aStarCells(nav, start, bestCell) ?? [start];
  }
  return compressOrthogonal(nav, cells);
}

const polylineLength = (points: Point2[]) =>
  points.reduce((sum, point, index) => (index ? sum + Math.hypot(point.x - points[index - 1].x, point.z - points[index - 1].z) : 0), 0);

export interface PickStop {
  item: WarehousePickJobItem;
  level: RackLevel;
  point: Point2;
  /** 1-based position in the sheet order (by `lineNumber`). */
  sheetPosition: number;
}
export interface RouteVariant {
  /** Indices into `PickRoutePlan.stops`. */
  order: number[];
  path: Point2[];
  length: number;
}
export interface PickRoutePlan {
  job: PickJobView;
  stops: PickStop[];
  unresolvedItems: WarehousePickJobItem[];
  sheet: RouteVariant;
  optimized: RouteVariant;
  savingRatio: number;
}

/** Nearest-neighbour seed followed by 2-opt improvement on an open route with fixed start/end nodes. */
export function optimizeVisitOrder(matrix: number[][], startNode: number, endNode: number, middle: number[]): number[] {
  const remaining = new Set(middle);
  let current = startNode;
  let route: number[] = [];
  while (remaining.size) {
    let best = -1;
    let bestDistance = Infinity;
    for (const candidate of remaining) {
      if (matrix[current][candidate] < bestDistance) {
        bestDistance = matrix[current][candidate];
        best = candidate;
      }
    }
    route.push(best);
    remaining.delete(best);
    current = best;
  }
  const cost = (order: number[]) => {
    let total = 0;
    let previous = startNode;
    for (const node of order) {
      total += matrix[previous][node];
      previous = node;
    }
    return total + matrix[previous][endNode];
  };
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 0; i < route.length - 1; i++) {
      for (let j = i + 1; j < route.length; j++) {
        const candidate = [...route.slice(0, i), ...route.slice(i, j + 1).reverse(), ...route.slice(j + 1)];
        if (cost(candidate) + 1e-6 < cost(route)) {
          route = candidate;
          improved = true;
        }
      }
    }
  }
  return route;
}

export function planPickRoute(layout: WarehouseLayout, job: PickJobView): PickRoutePlan {
  const stops: PickStop[] = [];
  const unresolvedItems: WarehousePickJobItem[] = [];
  job.items.forEach((item, position) => {
    const spaceId = (item.actualWarehouseSpace ?? item.suggestedWarehouseSpace)?.id;
    const level = spaceId ? layout.levelBySpaceId.get(spaceId) : undefined;
    if (!level) {
      unresolvedItems.push(item);
      return;
    }
    stops.push({ item, level, point: level.accessPoint, sheetPosition: position + 1 });
  });

  const nav = layout.nav;
  // node 0 = entrance, nodes 1..n = aisle-front stops, node n+1 = dispatch point
  const nodePoints: Point2[] = [layout.entryPoint, ...stops.map((stop) => stop.point), layout.dispatchPoint];
  const nodeCells = nodePoints.map((point) => nearestWalkableCell(nav, point));
  const matrix = nodeCells.map(() => nodeCells.map(() => 0));
  nodeCells.forEach((cell, row) => {
    const dist = dijkstraFrom(nav, cell);
    nodeCells.forEach((other, col) => {
      matrix[row][col] = Number.isFinite(dist[other]) ? dist[other] : 9999;
    });
  });
  const endNode = nodePoints.length - 1;
  const buildVariant = (order: number[]): RouteVariant => {
    const sequence = [0, ...order.map((index) => index + 1), endNode];
    const path: Point2[] = [];
    for (let i = 0; i < sequence.length - 1; i++) {
      const leg = findWalkPath(nav, nodePoints[sequence[i]], nodePoints[sequence[i + 1]]);
      path.push(...(i === 0 ? leg : leg.slice(1)));
    }
    return { order, path, length: polylineLength(path) };
  };
  const sheet = buildVariant(stops.map((_, index) => index));
  const optimizedOrder = optimizeVisitOrder(matrix, 0, endNode, stops.map((_, index) => index + 1)).map((node) => node - 1);
  const optimized = buildVariant(optimizedOrder);
  const useOptimized = optimized.length < sheet.length;
  return {
    job,
    stops,
    unresolvedItems,
    sheet,
    optimized: useOptimized ? optimized : { ...sheet },
    savingRatio: sheet.length > 0 ? Math.max(0, 1 - Math.min(optimized.length, sheet.length) / sheet.length) : 0,
  };
}

/** Assigns 1-based stop numbers per unique level `spaceId` in visit order so shared-level lines share one marker. */
export function getStopNumberBySpaceId(plan: PickRoutePlan, strategy: 'sheet' | 'optimized'): Map<string, number> {
  const stopBySpaceId = new Map<string, number>();
  for (const stopIndex of plan[strategy].order) {
    const spaceId = plan.stops[stopIndex]?.level.spaceId;
    if (spaceId && !stopBySpaceId.has(spaceId)) stopBySpaceId.set(spaceId, stopBySpaceId.size + 1);
  }
  return stopBySpaceId;
}

// ---------------------------------------------------------------------------------------------
// Global search (Cmd/Ctrl+K)
// ---------------------------------------------------------------------------------------------
export type SearchKind = 'level' | 'material' | 'lot' | 'pickJob' | 'tag' | 'dispatch' | 'delivery' | 'batch';
export interface SearchEntry {
  id: string;
  kind: SearchKind;
  title: string;
  subtitle: string;
  haystack: string;
  warehouseCode: WarehouseCode | null;
  spaceId?: string;
  pickJobId?: string;
  dispatchId?: string;
  deliveryId?: string;
}
export const SEARCH_KIND_LABEL: Record<SearchKind, string> = {
  level: 'Level',
  material: 'Material',
  lot: 'Lot',
  pickJob: 'Pick job',
  tag: 'Tag',
  dispatch: 'Dispatch',
  delivery: 'Delivery',
  batch: 'Batch',
};

let searchIndexCache: SearchEntry[] | null = null;
export function getSearchIndex(): SearchEntry[] {
  if (searchIndexCache) return searchIndexCache;
  const data = warehouseDataset;
  const entries: SearchEntry[] = [];
  const add = (entry: Omit<SearchEntry, 'haystack'>, ...terms: (string | null | undefined)[]) =>
    entries.push({ ...entry, haystack: terms.filter(Boolean).join(' ').toLowerCase() });

  for (const space of data.warehouseSpaces) {
    if (space.spaceType !== 'LEVEL' && space.spaceType !== 'BIN' && space.spaceType !== 'FLOOR_SPOT') continue;
    const code = data.warehouseCodeBySpaceId.get(space.id);
    if (!code) continue;
    const stock = getLevelStock(space.id);
    add(
      { id: `level-${space.id}`, kind: 'level', title: space.code, subtitle: `${space.fullPath ?? ''} · ${stock.quantity > 0 ? 'stocked' : 'empty'}`, warehouseCode: code, spaceId: space.id },
      space.code,
      space.fullPath,
    );
  }
  const firstLevelByMaterial = new Map<string, string>();
  for (const balance of data.balances) {
    if (balance.warehouseSpaceId && !firstLevelByMaterial.has(balance.materialItemId)) firstLevelByMaterial.set(balance.materialItemId, balance.warehouseSpaceId);
    const material = data.materialItemById.get(balance.materialItemId);
    const space = balance.warehouseSpaceId ? data.spaceById.get(balance.warehouseSpaceId) : undefined;
    add(
      {
        id: `lot-${balance.id}`,
        kind: 'lot',
        title: balance.lotNumber,
        subtitle: `${material?.stockNumber ?? ''} · ${space?.code ?? ''} · ${formatQuantity(balance.quantity)} ${balance.unitOfMeasurement}`,
        warehouseCode: balance.warehouseSpaceId ? (data.warehouseCodeBySpaceId.get(balance.warehouseSpaceId) ?? null) : null,
        spaceId: balance.warehouseSpaceId ?? undefined,
      },
      balance.lotNumber,
      material?.stockNumber,
    );
  }
  for (const material of data.materialItems) {
    const spaceId = firstLevelByMaterial.get(material.id);
    add(
      {
        id: `material-${material.id}`,
        kind: 'material',
        title: material.stockNumber,
        subtitle: material.stockCode,
        warehouseCode: spaceId ? (data.warehouseCodeBySpaceId.get(spaceId) ?? null) : null,
        spaceId,
      },
      material.stockNumber,
      material.stockCode,
      material.stockCodeEn,
    );
  }
  for (const view of data.pickJobs) {
    add(
      { id: `job-${view.job.id}`, kind: 'pickJob', title: view.job.pickJobNumber, subtitle: `${view.warehouseCode} · ${view.items.length} lines · ${humanize(view.job.pickJobStatus)}`, warehouseCode: view.warehouseCode, pickJobId: view.job.id },
      view.job.pickJobNumber,
      view.job.remark,
    );
    for (const item of view.items) {
      add(
        { id: `tag-${item.id}`, kind: 'tag', title: item.tagNumber, subtitle: `${view.job.pickJobNumber} · ${item.materialItem.stockNumber} · ${(item.actualWarehouseSpace ?? item.suggestedWarehouseSpace)?.code ?? ''}`, warehouseCode: view.warehouseCode, pickJobId: view.job.id, spaceId: (item.actualWarehouseSpace ?? item.suggestedWarehouseSpace)?.id },
        item.tagNumber,
        item.materialItem.stockNumber,
        item.lotNumber,
        item.productionBatch?.batchNumber,
      );
    }
  }
  for (const view of data.dispatches) {
    add(
      { id: `dispatch-${view.dispatch.id}`, kind: 'dispatch', title: view.dispatch.warehouseDispatchNumber, subtitle: `${humanize(view.dispatch.dispatchMode)} → ${view.dispatch.receivingStorageLocation.code}`, warehouseCode: view.warehouseCode, dispatchId: view.dispatch.id },
      view.dispatch.warehouseDispatchNumber,
      view.dispatch.receivingStorageLocation.code,
    );
  }
  for (const view of data.deliveries) {
    add(
      { id: `delivery-${view.delivery.id}`, kind: 'delivery', title: view.delivery.internalDeliveryNumber, subtitle: `${humanize(view.delivery.deliveryMode)} · ${view.delivery.carrierName}`, warehouseCode: view.warehouseCodes[0] ?? null, deliveryId: view.delivery.id },
      view.delivery.internalDeliveryNumber,
      view.delivery.carrierName,
      view.delivery.vehicleNumber,
    );
  }
  const batchItems = new Map<string, PickJobView>();
  for (const view of data.pickJobs) {
    for (const item of view.items) if (item.productionBatch && !batchItems.has(item.productionBatch.batchNumber)) batchItems.set(item.productionBatch.batchNumber, view);
  }
  for (const batch of data.productionBatches) {
    const view = batchItems.get(batch.batchNumber);
    add(
      { id: `batch-${batch.id}`, kind: 'batch', title: batch.batchNumber, subtitle: view ? `Used in ${view.job.pickJobNumber}` : 'Production batch', warehouseCode: view?.warehouseCode ?? null, pickJobId: view?.job.id },
      batch.batchNumber,
    );
  }
  searchIndexCache = entries;
  return entries;
}

export function searchEntries(query: string, limit = 40): SearchEntry[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const terms = needle.split(/\s+/);
  const scored: { entry: SearchEntry; score: number }[] = [];
  for (const entry of getSearchIndex()) {
    if (!terms.every((term) => entry.haystack.includes(term))) continue;
    const title = entry.title.toLowerCase();
    const score = title === needle ? 0 : title.startsWith(needle) ? 1 : title.includes(needle) ? 2 : 3;
    scored.push({ entry, score: score * 10 + (entry.kind === 'level' ? 1 : 0) });
  }
  return scored.sort((a, b) => a.score - b.score).slice(0, limit).map((row) => row.entry);
}

export type { DeliveryView, DispatchView, PickJobView };
