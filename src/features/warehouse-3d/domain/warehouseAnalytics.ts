import { warehouseDataset } from './dataset';
import type { DeliveryView, DispatchView, PickJobView } from './dataset';
import type { BinSlot, NavGrid, WarehouseLayout } from './warehouseLayout';
import type {
  InventoryLedgerBalance,
  PickItemStatus,
  QualityGrade,
  StockStatus,
  UnitOfMeasurement,
  WarehouseCode,
  WarehousePickJobItem,
} from './types';
import { WAREHOUSE_CODES } from './types';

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
  healthy: '#5b9bf6',
  reserved: '#8b6cf0',
};
export const humanize = (value: string) => value.toLowerCase().replace(/_/g, ' ').replace(/^\w/, (char) => char.toUpperCase());
export const formatQuantity = (value: number) =>
  Number.isInteger(value) ? value.toLocaleString('en-US') : value.toLocaleString('en-US', { maximumFractionDigits: 2 });
export const formatDateTime = (iso: string | null | undefined) => {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' }) + ' UTC';
};

// ---------------------------------------------------------------------------------------------
// Bin stock / reservation / pick activity
// ---------------------------------------------------------------------------------------------
export interface BinStockInfo {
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

const binStockCache = new Map<string, BinStockInfo>();
export function getBinStock(spaceId: string): BinStockInfo {
  const cached = binStockCache.get(spaceId);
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
  const info: BinStockInfo = {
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
  binStockCache.set(spaceId, info);
  return info;
}

// ---------------------------------------------------------------------------------------------
// KPI rail
// ---------------------------------------------------------------------------------------------
export interface WarehouseKpis {
  totalBins: number;
  stockedBins: number;
  utilization: number;
  quantityByUnit: { unit: UnitOfMeasurement; onHand: number; reserved: number; available: number }[];
  pickJobCount: number;
  pickItemStatusCounts: Record<PickItemStatus, number>;
  dispatchCounts: { INTEGRATED: number; ZONE_DIRECT: number };
  deliveryCount: number;
  lotCount: number;
}

export function computeKpis(layout: WarehouseLayout | null, warehouseCode: WarehouseCode | null): WarehouseKpis {
  const codes: WarehouseCode[] = warehouseCode ? [warehouseCode] : [...WAREHOUSE_CODES];
  const data = warehouseDataset;
  const stockedSpaces = new Set<string>();
  const unitTotals = new Map<UnitOfMeasurement, { onHand: number; reserved: number }>();
  let lotCount = 0;
  for (const balance of data.balances) {
    const code = balance.warehouseSpaceId ? data.warehouseCodeBySpaceId.get(balance.warehouseSpaceId) : undefined;
    if (!code || !codes.includes(code)) continue;
    stockedSpaces.add(balance.warehouseSpaceId as string);
    lotCount++;
    const totals = unitTotals.get(balance.unitOfMeasurement) ?? { onHand: 0, reserved: 0 };
    totals.onHand += balance.quantity;
    totals.reserved += balance.reservedQuantity;
    unitTotals.set(balance.unitOfMeasurement, totals);
  }
  const totalBins = layout
    ? layout.bins.length
    : data.warehouseSpaces.filter((space) => space.spaceType === 'SHELF_LEVEL' && codes.includes(data.warehouseCodeBySpaceId.get(space.id) as WarehouseCode)).length;
  const pickItemStatusCounts: Record<PickItemStatus, number> = { PLANNED: 0, PICKED: 0, DISPATCH_RECEIVED: 0, DISPATCH_VERIFIED: 0, DISPATCHED: 0, CANCELLED: 0 };
  let pickJobCount = 0;
  for (const view of data.pickJobs) {
    if (!codes.includes(view.warehouseCode)) continue;
    pickJobCount++;
    for (const item of view.items) pickItemStatusCounts[item.pickItemStatus]++;
  }
  const dispatchCounts = { INTEGRATED: 0, ZONE_DIRECT: 0 };
  for (const view of data.dispatches) {
    if (view.warehouseCode && !codes.includes(view.warehouseCode)) continue;
    dispatchCounts[view.dispatch.dispatchMode]++;
  }
  const deliveryCount = data.deliveries.filter((view) => !warehouseCode || view.warehouseCodes.length === 0 || view.warehouseCodes.includes(warehouseCode)).length;
  return {
    totalBins,
    stockedBins: stockedSpaces.size,
    utilization: totalBins ? stockedSpaces.size / totalBins : 0,
    quantityByUnit: [...unitTotals.entries()].map(([unit, totals]) => ({
      unit,
      onHand: totals.onHand,
      reserved: totals.reserved,
      available: Math.max(0, totals.onHand - totals.reserved),
    })),
    pickJobCount,
    pickItemStatusCounts,
    dispatchCounts,
    deliveryCount,
    lotCount,
  };
}

export interface FeedEvent {
  id: string;
  time: string;
  kind: 'pick' | 'dispatch' | 'delivery';
  text: string;
  warehouseCode: WarehouseCode | null;
}
/** Operational feed derived from real pick jobs, dispatches and internal deliveries. */
export function buildEventFeed(warehouseCode: WarehouseCode | null, limit = 7): FeedEvent[] {
  const events: FeedEvent[] = [];
  for (const view of warehouseDataset.pickJobs) {
    if (warehouseCode && view.warehouseCode !== warehouseCode) continue;
    for (const item of view.items) {
      if (item.pickedAt) {
        events.push({
          id: `pick-${item.id}`,
          time: item.pickedAt,
          kind: 'pick',
          text: `${item.tagNumber} picked · ${formatQuantity(item.pickedQuantity)} ${item.materialItem.unitOfMeasurement} ${item.materialItem.stockNumber}`,
          warehouseCode: view.warehouseCode,
        });
      }
    }
  }
  for (const view of warehouseDataset.dispatches) {
    if (warehouseCode && view.warehouseCode !== warehouseCode) continue;
    for (const log of view.dispatch.eventLogs ?? []) {
      events.push({
        id: `dispatch-${view.dispatch.id}-${log.operation}-${log.operatedAt}`,
        time: log.operatedAt,
        kind: 'dispatch',
        text: `${view.dispatch.warehouseDispatchNumber} ${humanize(log.operation).toLowerCase()} → ${view.dispatch.receivingStorageLocation.code}`,
        warehouseCode: view.warehouseCode,
      });
    }
  }
  for (const view of warehouseDataset.deliveries) {
    if (warehouseCode && view.warehouseCodes.length && !view.warehouseCodes.includes(warehouseCode)) continue;
    if (view.delivery.completedAt) {
      events.push({
        id: `delivery-${view.delivery.id}`,
        time: view.delivery.completedAt,
        kind: 'delivery',
        text: `${view.delivery.internalDeliveryNumber} completed · ${view.handovers.length} handovers`,
        warehouseCode: view.warehouseCodes[0] ?? null,
      });
    }
  }
  return events.sort((a, b) => b.time.localeCompare(a.time)).slice(0, limit);
}

// ---------------------------------------------------------------------------------------------
// Aisle-graph path finding (A* on the occupancy grid) and pick-path optimisation
// ---------------------------------------------------------------------------------------------
export interface Point2 {
  x: number;
  z: number;
}
const SQRT2 = Math.SQRT2;
const NEIGHBORS: [number, number, number][] = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2],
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
      for (const [dc, dr] of NEIGHBORS) {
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

function dijkstraFrom(nav: NavGrid, source: number): Float32Array {
  const dist = new Float32Array(nav.cols * nav.rows).fill(Infinity);
  const heap = new MinHeap();
  dist[source] = 0;
  heap.push(0, source);
  while (heap.size) {
    const { cost, value } = heap.pop();
    if (cost > dist[value]) continue;
    const col = value % nav.cols;
    const row = Math.floor(value / nav.cols);
    for (const [dc, dr, step] of NEIGHBORS) {
      const nc = col + dc;
      const nr = row + dr;
      if (nc < 0 || nr < 0 || nc >= nav.cols || nr >= nav.rows) continue;
      const neighbor = nr * nav.cols + nc;
      if (nav.blocked[neighbor]) continue;
      if (dc !== 0 && dr !== 0 && (nav.blocked[row * nav.cols + nc] || nav.blocked[nr * nav.cols + col])) continue;
      const next = cost + step * nav.cell;
      if (next < dist[neighbor]) {
        dist[neighbor] = next;
        heap.push(next, neighbor);
      }
    }
  }
  return dist;
}

function aStarCells(nav: NavGrid, from: number, to: number): number[] | null {
  const total = nav.cols * nav.rows;
  const gScore = new Float32Array(total).fill(Infinity);
  const parent = new Int32Array(total).fill(-1);
  const goalCol = to % nav.cols;
  const goalRow = Math.floor(to / nav.cols);
  const heuristic = (index: number) => {
    const dx = Math.abs((index % nav.cols) - goalCol);
    const dz = Math.abs(Math.floor(index / nav.cols) - goalRow);
    return (Math.max(dx, dz) + (SQRT2 - 1) * Math.min(dx, dz)) * nav.cell;
  };
  const heap = new MinHeap();
  gScore[from] = 0;
  heap.push(heuristic(from), from);
  while (heap.size) {
    const { value } = heap.pop();
    if (value === to) {
      const cells = [to];
      let cursor = to;
      while (parent[cursor] !== -1) {
        cursor = parent[cursor];
        cells.push(cursor);
      }
      return cells.reverse();
    }
    const col = value % nav.cols;
    const row = Math.floor(value / nav.cols);
    for (const [dc, dr, step] of NEIGHBORS) {
      const nc = col + dc;
      const nr = row + dr;
      if (nc < 0 || nr < 0 || nc >= nav.cols || nr >= nav.rows) continue;
      const neighbor = nr * nav.cols + nc;
      if (nav.blocked[neighbor]) continue;
      if (dc !== 0 && dr !== 0 && (nav.blocked[row * nav.cols + nc] || nav.blocked[nr * nav.cols + col])) continue;
      const tentative = gScore[value] + step * nav.cell;
      if (tentative < gScore[neighbor]) {
        gScore[neighbor] = tentative;
        parent[neighbor] = value;
        heap.push(tentative + heuristic(neighbor), neighbor);
      }
    }
  }
  return null;
}

function hasLineOfSight(nav: NavGrid, from: number, to: number): boolean {
  let col = from % nav.cols;
  let row = Math.floor(from / nav.cols);
  const toCol = to % nav.cols;
  const toRow = Math.floor(to / nav.cols);
  const dc = Math.abs(toCol - col);
  const dr = Math.abs(toRow - row);
  const sc = col < toCol ? 1 : -1;
  const sr = row < toRow ? 1 : -1;
  let error = dc - dr;
  for (;;) {
    if (nav.blocked[row * nav.cols + col]) return false;
    if (col === toCol && row === toRow) return true;
    const doubled = error * 2;
    const stepCol = doubled > -dr;
    const stepRow = doubled < dc;
    if (stepCol && stepRow && (nav.blocked[row * nav.cols + col + sc] || nav.blocked[(row + sr) * nav.cols + col])) return false;
    if (stepCol) {
      error -= dr;
      col += sc;
    }
    if (stepRow) {
      error += dc;
      row += sr;
    }
  }
}

/** Walkable polyline between two world points on the aisle graph (string-pulled A* path). */
export function findWalkPath(nav: NavGrid, from: Point2, to: Point2): Point2[] {
  const start = nearestWalkableCell(nav, from);
  const goal = nearestWalkableCell(nav, to);
  const cells = aStarCells(nav, start, goal);
  if (!cells) return [from, to];
  const kept: number[] = [cells[0]];
  let anchor = 0;
  for (let index = 2; index < cells.length; index++) {
    if (!hasLineOfSight(nav, cells[anchor], cells[index])) {
      kept.push(cells[index - 1]);
      anchor = index - 1;
    }
  }
  if (cells.length > 1) kept.push(cells[cells.length - 1]);
  return [from, ...kept.map((cell) => cellCenter(nav, cell)), to];
}

const polylineLength = (points: Point2[]) =>
  points.reduce((sum, point, index) => (index ? sum + Math.hypot(point.x - points[index - 1].x, point.z - points[index - 1].z) : 0), 0);

export interface PickStop {
  item: WarehousePickJobItem;
  bin: BinSlot;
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
    const bin = spaceId ? layout.binBySpaceId.get(spaceId) : undefined;
    if (!bin) {
      unresolvedItems.push(item);
      return;
    }
    stops.push({ item, bin, point: { x: bin.cx, z: bin.cz }, sheetPosition: position + 1 });
  });

  const nav = layout.nav;
  // node 0 = entrance, nodes 1..n = stops, node n+1 = dispatch point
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

// ---------------------------------------------------------------------------------------------
// Global search (Cmd/Ctrl+K)
// ---------------------------------------------------------------------------------------------
export type SearchKind = 'bin' | 'material' | 'lot' | 'pickJob' | 'tag' | 'dispatch' | 'delivery' | 'batch';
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
  bin: 'Bin',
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
    if (space.spaceType !== 'SHELF_LEVEL') continue;
    const code = data.warehouseCodeBySpaceId.get(space.id);
    if (!code) continue;
    const stock = getBinStock(space.id);
    add(
      { id: `bin-${space.id}`, kind: 'bin', title: space.code, subtitle: `${space.fullPath ?? ''} · ${stock.quantity > 0 ? 'stocked' : 'empty'}`, warehouseCode: code, spaceId: space.id },
      space.code,
      space.fullPath,
    );
  }
  const firstBinByMaterial = new Map<string, string>();
  for (const balance of data.balances) {
    if (balance.warehouseSpaceId && !firstBinByMaterial.has(balance.materialItemId)) firstBinByMaterial.set(balance.materialItemId, balance.warehouseSpaceId);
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
    const spaceId = firstBinByMaterial.get(material.id);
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
    scored.push({ entry, score: score * 10 + (entry.kind === 'bin' ? 1 : 0) });
  }
  return scored.sort((a, b) => a.score - b.score).slice(0, limit).map((row) => row.entry);
}

export type { DeliveryView, DispatchView, PickJobView };
