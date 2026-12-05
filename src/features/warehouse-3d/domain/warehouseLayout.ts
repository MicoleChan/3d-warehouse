import warehouseLayoutJson from '../../../../resources/warehouse-layout.json';
import { warehouseDataset } from './dataset';
import type { WarehouseCode, WarehouseSpace } from './types';
import { WAREHOUSE_CODES, WAREHOUSE_SUMMARIES } from './types';

// ---------------------------------------------------------------------------------------------
// Spatial layout (draw.io px) → 3D (metres) conversion
// ---------------------------------------------------------------------------------------------
/** One draw.io pixel equals 4 cm. A 85 × 43 px rack block therefore becomes 3.4 × 1.7 m. */
export const LAYOUT_PX_TO_METERS = 0.04;
const RACK_PLINTH = 0.08;

interface LayoutRect {
  x: number;
  y: number;
  width: number;
  height: number;
}
interface LayoutWall extends LayoutRect {
  id: string;
}
interface LayoutZone extends LayoutRect {
  id: string;
  kind: 'zone_boundary' | 'zone_header';
  zoneCode: string;
  label: string;
}
interface LayoutRack extends LayoutRect {
  id: string;
  label: string;
  rackCode: string;
  levels?: number | null;
  isDoubleSidedAB: boolean;
  aSidePosition?: string;
  fill: string;
}
interface LayoutArea extends LayoutRect {
  id: string;
  kind: string;
  label: string;
  fill?: string;
  hasMonitor?: boolean;
}
interface LayoutWarehouse {
  warehouseCode: WarehouseCode;
  shell: LayoutRect;
  walls: LayoutWall[];
  zones: LayoutZone[];
  racks: LayoutRack[];
  functionalAreas: LayoutArea[];
}
const layoutWarehouses = (warehouseLayoutJson as unknown as { warehouses: LayoutWarehouse[] }).warehouses;

/** Axis-aligned rectangle in world metres, stored by centre. */
export interface WorldRect {
  cx: number;
  cz: number;
  width: number;
  depth: number;
}
export type FloorAreaKind =
  | 'pallet_zone'
  | 'return_area'
  | 'defective_return_area'
  | 'qa_area'
  | 'receiving_dispatch_area'
  | 'stairs'
  | 'printer'
  | 'electrical'
  | 'corridor'
  | 'gate_label'
  | 'door'
  | 'column'
  | 'workbench'
  | 'window_bay'
  | 'floor_zone'
  | 'zone_divider'
  | 'open_entry'
  | 'glass_partition'
  | 'area';
export interface FloorArea extends WorldRect {
  id: string;
  kind: FloorAreaKind;
  /** Concise English label drawn on the floor decal. */
  label: string;
  fill?: string;
  hasMonitor?: boolean;
}
export interface ZoneArea extends WorldRect {
  zoneCode: string;
  /** e.g. `Zone 61 · W06.Z01` */
  label: string;
  tint: string;
}
export interface AisleLabel {
  text: string;
  cx: number;
  cz: number;
}
export type CardinalAxis = 'north' | 'south' | 'east' | 'west';
export interface RackLevel {
  spaceId: string;
  code: string;
  warehouseCode: WarehouseCode;
  rackIndex: number;
  levelIndex: number;
  side: 'A' | 'B' | null;
  /** Centre x/z and bottom y of the level volume in metres. */
  cx: number;
  cz: number;
  y0: number;
  width: number;
  depth: number;
  height: number;
  /** Walkable point in the aisle directly in front of this level. */
  accessPoint: { x: number; z: number };
  /** Cardinal aisle direction the rack opening faces for auto-orienting the camera. */
  faceAxis: CardinalAxis | null;
}
export interface RackBlock extends WorldRect {
  index: number;
  kind: 'rack' | 'floorSpot';
  /** Full rack code (`W05.R03` or `W06.Z02.A04.R01`) when matched with the master data, otherwise a layout-only label. */
  code: string;
  label: string;
  spaceId: string | null;
  zoneCode: string | null;
  aisleCode: string | null;
  levelCount: number;
  levelHeight: number;
  totalHeight: number;
  isDoubleSided: boolean;
  /** Whether the spatial layout explicitly declares the open facing direction (`aSidePosition`). */
  hasExplicitFace: boolean;
  /** Side A direction for double-sided racks. */
  aSideAxis: 'west' | 'east' | 'north' | 'south';
  /** Walkable point in the aisle in front of this rack. */
  accessPoint: { x: number; z: number };
  /** Layout fill colour (pastel) used for subtle structural accents. */
  capColor: string;
  levels: RackLevel[];
}
export interface NavGrid {
  cell: number;
  minX: number;
  minZ: number;
  cols: number;
  rows: number;
  blocked: Uint8Array;
  /** Distance (in grid cells) to the nearest blocked obstacle, used to keep paths centred in aisles. */
  clearance: Uint8Array;
}
export interface WarehouseLayout {
  code: WarehouseCode;
  title: string;
  subtitle: string;
  /** Building footprint the camera is fitted to. */
  building: WorldRect;
  floor: WorldRect;
  walls: WorldRect[];
  zones: ZoneArea[];
  areas: FloorArea[];
  doors: FloorArea[];
  columns: FloorArea[];
  aisleLabels: AisleLabel[];
  racks: RackBlock[];
  levels: RackLevel[];
  levelBySpaceId: Map<string, RackLevel>;
  rackBySpaceId: Map<string, RackBlock>;
  nav: NavGrid;
  entryPoint: { x: number; z: number };
  dispatchPoint: { x: number; z: number };
  stats: { layoutRacks: number; matchedRacks: number; layoutOnlyRacks: number; levels: number };
}

const ZONE_TINTS: Record<string, string> = {
  'W06.Z01': '#d8e9ff',
  'W06.Z02': '#d5f2e3',
  'W06.Z03': '#fcead0',
  'W06.Z04': '#f5ddf5',
  'W06.Z05': '#eaedf2',
};
const AREA_LABELS: Partial<Record<FloorAreaKind, string>> = {
  pallet_zone: 'Pallet zone',
  return_area: 'Return zone',
  defective_return_area: 'Defective return',
  qa_area: 'IQC',
  receiving_dispatch_area: 'Receiving / Dispatch',
  stairs: 'Stairs',
  printer: 'Printer',
  electrical: 'Electrical',
  workbench: 'Workbench',
  window_bay: 'Window',
  gate_label: 'Entrance',
};
const NAMED_AREA_LABELS: Record<string, string> = {
  '打包區': 'Packing',
  '開料機': 'Cutting machine',
  '交接區': 'Handover',
  '包材區': 'Packaging',
  '開料位': 'Cutting',
  '電子稱': 'Scale',
  '電梯': 'Elevator',
  '封箱房': 'Sealing room',
  '辦公室': 'Office',
  '口罩房': 'Mask room',
  '茶水間': 'Pantry',
  '衛生間': 'Restroom',
  '衛生間(男)': 'Restroom',
  '衛生間(女)': 'Restroom',
};
const NON_WALKABLE: FloorAreaKind[] = [
  'qa_area',
  'stairs',
  'electrical',
  'printer',
  'column',
  'workbench',
  'window_bay',
  'glass_partition',
];

const layoutCache = new Map<WarehouseCode, WarehouseLayout>();

export function getWarehouseLayout(code: WarehouseCode): WarehouseLayout {
  let layout = layoutCache.get(code);
  if (!layout) {
    layout = buildWarehouseLayout(code);
    layoutCache.set(code, layout);
  }
  return layout;
}
export function getAllWarehouseLayouts(): WarehouseLayout[] {
  return WAREHOUSE_CODES.map(getWarehouseLayout);
}

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------
function unionBounds(rects: LayoutRect[]): LayoutRect {
  const minX = Math.min(...rects.map((rect) => rect.x));
  const minY = Math.min(...rects.map((rect) => rect.y));
  const maxX = Math.max(...rects.map((rect) => rect.x + rect.width));
  const maxY = Math.max(...rects.map((rect) => rect.y + rect.height));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}
const centerOf = (rect: LayoutRect) => ({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });
const contains = (outer: LayoutRect, point: { x: number; y: number }) =>
  point.x >= outer.x && point.x <= outer.x + outer.width && point.y >= outer.y && point.y <= outer.y + outer.height;
function rectGap(a: LayoutRect, b: LayoutRect): number {
  const dx = Math.max(0, a.x - (b.x + b.width), b.x - (a.x + a.width));
  const dy = Math.max(0, a.y - (b.y + b.height), b.y - (a.y + a.height));
  return Math.hypot(dx, dy);
}
const numberIn = (text: string): number | null => {
  const match = /(\d+)/.exec(text);
  return match ? Number(match[1]) : null;
};
const pad2 = (value: number) => String(value).padStart(2, '0');

/**
 * Uniform architectural rack roofline: racks of 4+ levels share a consistent building rack height
 * (2.8 m in W01/W02/W05, 2.6 m in W06), while shorter 1..3-level racks scale proportionally.
 */
function targetRackHeight(warehouseCode: WarehouseCode, levels: number): number {
  if (levels <= 1) return 1.25;
  if (levels === 2) return 1.75;
  if (levels === 3) return 2.15;
  return warehouseCode === 'W06' ? 2.6 : 2.8;
}

interface LayoutCell {
  rack: LayoutRack;
  zoneCode: string | null;
  aisleNumber: number | null;
  rackNumber: number;
  aisleLabelRect: LayoutRect | null;
  used: boolean;
}
interface DataRack {
  space: WarehouseSpace;
  zoneCode: string | null;
  aisleNumber: number | null;
  rackNumber: number;
  levels: WarehouseSpace[];
}

function parseLevelNumber(code: string): { level: number; side: 'A' | 'B' | null } {
  const tail = code.split('.').pop() ?? '';
  const match = /^L([AB])?(\d+)$/.exec(tail);
  return { level: match ? Number(match[2]) : 0, side: match?.[1] === 'A' || match?.[1] === 'B' ? match[1] : null };
}

function resolveLayoutWalls(_code: WarehouseCode, layoutWalls: LayoutWall[]): LayoutRect[] {
  return layoutWalls;
}

function perimeterWallsWithOpenings(building: WorldRect, doors: FloorArea[]): WorldRect[] {
  const thickness = 0.36;
  const { cx, cz, width, depth } = building;
  const x0 = cx - width / 2;
  const x1 = cx + width / 2;
  const z0 = cz - depth / 2;
  const z1 = cz + depth / 2;
  const walls: WorldRect[] = [
    { cx, cz: z0 + thickness / 2, width, depth: thickness },
    { cx, cz: z1 - thickness / 2, width, depth: thickness },
  ];
  // Cut openings on west/east edges aligned to the entry/back doors so the perimeter never looks sealed
  const cutVerticalWall = (edgeX: number, gaps: [number, number][]) => {
    const sorted = gaps.slice().sort((a, b) => a[0] - b[0]);
    let cursor = z0;
    for (const [g0, g1] of sorted) {
      const a = Math.max(z0, g0);
      const b = Math.min(z1, g1);
      if (a > cursor + 0.3) walls.push({ cx: edgeX, cz: (cursor + a) / 2, width: thickness, depth: a - cursor });
      cursor = Math.max(cursor, b);
    }
    if (z1 > cursor + 0.3) walls.push({ cx: edgeX, cz: (cursor + z1) / 2, width: thickness, depth: z1 - cursor });
  };
  const westGaps: [number, number][] = [];
  const eastGaps: [number, number][] = [];
  for (const door of doors) {
    if (door.cx < cx) westGaps.push([door.cz - Math.max(door.depth, 2.4) / 2, door.cz + Math.max(door.depth, 2.4) / 2]);
    else eastGaps.push([door.cz - Math.max(door.depth, 2.4) / 2, door.cz + Math.max(door.depth, 2.4) / 2]);
  }
  cutVerticalWall(x0 + thickness / 2, westGaps);
  cutVerticalWall(x1 - thickness / 2, eastGaps);
  return walls;
}

function buildWarehouseLayout(code: WarehouseCode): WarehouseLayout {
  const layoutData = layoutWarehouses.find((entry) => entry.warehouseCode === code);
  if (!layoutData) throw new Error(`Missing spatial layout for ${code}`);
  const summary = WAREHOUSE_SUMMARIES[code];
  const { warehouseSpaces } = warehouseDataset;

  const layoutWalls = resolveLayoutWalls(code, layoutData.walls);
  const buildingLayout = layoutWalls.length ? unionBounds(layoutWalls) : layoutData.shell;
  const origin = centerOf(buildingLayout);
  const toWorldRect = (rect: LayoutRect): WorldRect => {
    const center = centerOf(rect);
    return {
      cx: (center.x - origin.x) * LAYOUT_PX_TO_METERS,
      cz: (center.y - origin.y) * LAYOUT_PX_TO_METERS,
      width: rect.width * LAYOUT_PX_TO_METERS,
      depth: rect.height * LAYOUT_PX_TO_METERS,
    };
  };

const DOOR_LAYOUT_OVERRIDES: Record<string, LayoutRect> = {
  'page-w01-door-b12': { x: 371, y: 462, width: 16, height: 80 },
  'page-w02-door-b9': { x: 395, y: 582, width: 16, height: 68 },
  'page-w06-door-entry': { x: 445, y: 493, width: 12, height: 80 },
  'page-w06-door-back': { x: 3574, y: 432, width: 12, height: 72 },
  'page-w06-door-front-stairs': { x: 142, y: 498, width: 12, height: 68 },
  'page-w06-door-mask': { x: 3490, y: 800, width: 12, height: 72 },
};

  // ---- zones, areas, doors, columns, aisle labels ------------------------------------------
  const zoneBoundaries = layoutData.zones.filter((zone) => zone.kind === 'zone_boundary' && zone.id !== 'page-w06-z65-openbay');
  const zones: ZoneArea[] = zoneBoundaries.map((zone) => {
    const zoneNumber = numberIn(zone.zoneCode.split('.').pop() ?? '') ?? 0;
    return {
      ...toWorldRect(zone),
      zoneCode: zone.zoneCode,
      label: `Z${pad2(zoneNumber)}`,
      tint: ZONE_TINTS[zone.zoneCode] ?? '#eaf0fa',
    };
  });

  const areas: FloorArea[] = [];
  const doors: FloorArea[] = [];
  const columns: FloorArea[] = [];
  const aisleLabelRects: { rect: LayoutRect; zoneCode: string | null; aisleNumber: number }[] = [];
  for (const area of layoutData.functionalAreas) {
    const rawKindName: string = area.kind;
    if (rawKindName === 'aisle_label') {
      const center = centerOf(area);
      let zone = zoneBoundaries.find((entry) => contains(entry, center));
      if (!zone) {
        let bestGap = Infinity;
        for (const entry of zoneBoundaries) {
          const gap = rectGap(area, entry);
          if (gap <= 30 && gap < bestGap) {
            bestGap = gap;
            zone = entry;
          }
        }
      }
      const aisleNumber = numberIn(area.label);
      if (aisleNumber !== null) aisleLabelRects.push({ rect: area, zoneCode: zone?.zoneCode ?? null, aisleNumber });
      continue;
    }
    if (rawKindName === 'corridor' || rawKindName === 'gate_label') continue;
    let resolvedKind: FloorAreaKind =
      rawKindName === 'staff_desk' || rawKindName === 'computer_station' ? 'workbench' : (rawKindName as FloorAreaKind);
    const hasMonitor = area.hasMonitor ?? rawKindName === 'computer_station';
    let label = AREA_LABELS[resolvedKind] ?? '';
    if (resolvedKind === 'qa_area' && area.label.toUpperCase().includes('IQC')) {
      label = 'IQC';
    }
    if (rawKindName === 'area') {
      const trimmed = (area.label ?? '').trim();
      if (/^卡\s*板\s*位$/.test(trimmed)) {
        resolvedKind = 'pallet_zone';
        label = 'Pallet zone';
      } else if (NAMED_AREA_LABELS[trimmed]) {
        resolvedKind = 'area';
        label = NAMED_AREA_LABELS[trimmed];
      } else if (area.id === 'page-w06-packroom-ext') {
        resolvedKind = 'area';
        label = '';
      } else {
        continue;
      }
    }
    const rect = resolvedKind === 'door' ? (DOOR_LAYOUT_OVERRIDES[area.id] ?? area) : area;
    const floorArea: FloorArea = {
      ...toWorldRect(rect),
      id: area.id,
      kind: resolvedKind,
      label,
      fill: area.fill,
      hasMonitor,
    };
    if (resolvedKind === 'door') doors.push(floorArea);
    else if (resolvedKind === 'column') columns.push(floorArea);
    else areas.push(floorArea);
  }
  const aisleLabels: AisleLabel[] = aisleLabelRects.map(({ rect, aisleNumber }) => {
    const world = toWorldRect(rect);
    return { text: `A${pad2(aisleNumber)}`, cx: world.cx, cz: world.cz };
  });

  // ---- layout rack cells -------------------------------------------------------------------
  const cells: LayoutCell[] = layoutData.racks.map((rack) => {
    const center = centerOf(rack);
    const zone = zoneBoundaries.find((entry) => contains(entry, center));
    const zoneCode = zone?.zoneCode ?? null;
    let aisleNumber: number | null = null;
    let aisleLabelRect: LayoutRect | null = null;
    if (aisleLabelRects.length) {
      let best = Infinity;
      const isZ04Horizontal = code === 'W06' && zoneCode === 'W06.Z04' && center.x >= 1135 && center.x <= 1650;
      for (const label of aisleLabelRects) {
        if (label.zoneCode !== zoneCode) continue;
        if (isZ04Horizontal && (label.aisleNumber < 3 || label.aisleNumber > 6)) continue;
        const lCenter = centerOf(label.rect);
        let score = isZ04Horizontal ? Math.abs(center.y - lCenter.y) : rectGap(rack, label.rect);
        if (!isZ04Horizontal && rack.aSidePosition) {
          const onFaceSide =
            (rack.aSidePosition === 'west' && lCenter.x <= center.x) ||
            (rack.aSidePosition === 'east' && lCenter.x >= center.x) ||
            (rack.aSidePosition === 'north' && lCenter.y <= center.y) ||
            (rack.aSidePosition === 'south' && lCenter.y >= center.y);
          if (!onFaceSide) score += 2000;
        }
        if (score < best) {
          best = score;
          aisleNumber = label.aisleNumber;
          aisleLabelRect = label.rect;
        }
      }
    }
    return { rack, zoneCode, aisleNumber, rackNumber: numberIn(rack.rackCode) ?? 0, aisleLabelRect, used: false };
  });

  // ---- master-data racks -------------------------------------------------------------------
  const levelsByRackId = new Map<string, WarehouseSpace[]>();
  const childBinsByLevelId = new Map<string, WarehouseSpace[]>();
  for (const space of warehouseSpaces) {
    if (space.spaceType === 'LEVEL' && space.parentWarehouseSpaceId) {
      const list = levelsByRackId.get(space.parentWarehouseSpaceId) ?? [];
      list.push(space);
      levelsByRackId.set(space.parentWarehouseSpaceId, list);
    } else if (space.spaceType === 'BIN' && space.parentWarehouseSpaceId) {
      const list = childBinsByLevelId.get(space.parentWarehouseSpaceId) ?? [];
      list.push(space);
      childBinsByLevelId.set(space.parentWarehouseSpaceId, list);
    }
  }
  const dataRacks: DataRack[] = [];
  for (const space of warehouseSpaces) {
    if (space.spaceType !== 'RACK' || warehouseDataset.warehouseCodeBySpaceId.get(space.id) !== code) continue;
    const segments = space.code.split('.');
    const zoneSeg = segments.find((segment) => /^Z\d+$/.test(segment));
    const zoneCode = zoneSeg ? `${code}.${zoneSeg}` : null;
    const aisleSegment = segments.find((segment) => /^A\d+$/.test(segment));
    dataRacks.push({
      space,
      zoneCode,
      aisleNumber: aisleSegment ? numberIn(aisleSegment) : null,
      rackNumber: numberIn(segments[segments.length - 1] ?? '') ?? 0,
      levels: (levelsByRackId.get(space.id) ?? []).slice().sort((a, b) => {
        const left = parseLevelNumber(a.code);
        const right = parseLevelNumber(b.code);
        return left.level - right.level || a.code.localeCompare(b.code);
      }),
    });
  }
  dataRacks.sort((a, b) => a.space.code.localeCompare(b.space.code, undefined, { numeric: true }));

  // ---- match data racks to layout cells ----------------------------------------------------
  const assignment = new Map<DataRack, LayoutCell>();
  const claim = (rack: DataRack, predicate: (cell: LayoutCell) => boolean): boolean => {
    const candidates = cells
      .filter((cell) => !cell.used && predicate(cell))
      .sort((a, b) => a.rack.x - b.rack.x || a.rack.y - b.rack.y);
    const chosen = candidates[0];
    if (!chosen) return false;
    chosen.used = true;
    assignment.set(rack, chosen);
    return true;
  };
  const passes: ((rack: DataRack) => (cell: LayoutCell) => boolean)[] = [
    (rack) => (cell) => cell.zoneCode === rack.zoneCode && cell.aisleNumber === rack.aisleNumber && cell.rackNumber === rack.rackNumber,
    (rack) => (cell) => cell.zoneCode === rack.zoneCode && cell.rackNumber === rack.rackNumber,
    (rack) => (cell) => cell.zoneCode === rack.zoneCode && cell.aisleNumber === rack.aisleNumber,
    (rack) => (cell) => cell.zoneCode === rack.zoneCode && rack.zoneCode !== null,
  ];
  for (const pass of passes) {
    for (const rack of dataRacks) {
      if (!assignment.has(rack)) claim(rack, pass(rack));
    }
  }

  // ---- build rack blocks (only racks present in spatial layout; never spill outside) -------
  const racks: RackBlock[] = [];
  const levels: RackLevel[] = [];

  for (const rack of dataRacks) {
    const cell = assignment.get(rack);
    if (!cell) continue; // skip empty unmapped master-data shells
    const isSided = rack.levels.some((space) => parseLevelNumber(space.code).side !== null);
    const dataLevelCount = isSided ? Math.ceil(rack.levels.length / 2) : rack.levels.length;
    const levelCount = Math.max(1, dataLevelCount || cell.rack.levels || 4);
    const totalHeight = targetRackHeight(code, levelCount);
    const levelHeight = (totalHeight - RACK_PLINTH) / levelCount;
    const base = toWorldRect(cell.rack);
    const block: RackBlock = {
      ...base,
      index: racks.length,
      kind: 'rack',
      code: rack.space.code,
      label: cell.rack.isDoubleSidedAB ? (cell.rack.label.replace(/[←→]/g, '').trim() || `R${pad2(rack.rackNumber)}`) : `R${pad2(rack.rackNumber)}`,
      spaceId: rack.space.id,
      zoneCode: rack.zoneCode,
      aisleCode: rack.aisleNumber !== null ? `A${pad2(rack.aisleNumber)}` : null,
      levelCount,
      levelHeight,
      totalHeight,
      isDoubleSided: isSided || cell.rack.isDoubleSidedAB,
      hasExplicitFace: Boolean(cell.rack.aSidePosition),
      aSideAxis: (cell.rack.aSidePosition as RackBlock['aSideAxis'] | undefined) ?? (base.width <= base.depth ? 'west' : 'north'),
      accessPoint: { x: base.cx, z: base.cz },
      capColor: cell.rack.fill ?? '#dbe6fa',
      levels: [],
    };
    racks.push(block);

    const splitAlongX = block.width <= block.depth;
    const aSign = block.aSideAxis === 'east' || block.aSideAxis === 'south' ? 1 : -1;
    const perSide: Record<'A' | 'B' | 'S', number> = { A: 0, B: 0, S: 0 };
    for (const space of rack.levels) {
      const parsed = parseLevelNumber(space.code);
      const levelIndex = perSide[parsed.side ?? 'S']++;
      let { cx, cz, width, depth } = block;
      if (block.isDoubleSided) {
        const sign = parsed.side === 'B' ? -aSign : aSign;
        if (splitAlongX) {
          width /= 2;
          cx += (sign * width) / 2;
        } else {
          depth /= 2;
          cz += (sign * depth) / 2;
        }
      }
      const rackLevel: RackLevel = {
        spaceId: space.id,
        code: space.code,
        warehouseCode: code,
        rackIndex: block.index,
        levelIndex,
        side: parsed.side,
        cx,
        cz,
        y0: RACK_PLINTH + levelIndex * block.levelHeight,
        width: Math.max(0.3, width - 0.14),
        depth: Math.max(0.3, depth - 0.14),
        height: Math.max(0.08, block.levelHeight - 0.03),
        accessPoint: { x: cx, z: cz },
        faceAxis: 'south',
      };
      block.levels.push(rackLevel);
      levels.push(rackLevel);
    }
  }

  // layout-only racks: layout cells with no matching master-data rack
  for (const cell of cells) {
    if (cell.used) continue;
    const levelCount = cell.rack.levels && cell.rack.levels > 0 ? cell.rack.levels : 5;
    const totalHeight = targetRackHeight(code, levelCount);
    const levelHeight = (totalHeight - RACK_PLINTH) / levelCount;
    const base = toWorldRect(cell.rack);
    racks.push({
      ...base,
      index: racks.length,
      kind: 'rack',
      code: `${code}${cell.zoneCode ? '.' + cell.zoneCode.split('.').pop() : ''}.${cell.aisleNumber !== null ? 'A' + pad2(cell.aisleNumber) + '.' : ''}R${pad2(cell.rackNumber)} (layout only)`,
      label: cell.rack.isDoubleSidedAB ? (cell.rack.label.replace(/[←→]/g, '').trim() || cell.rack.rackCode) : `R${pad2(cell.rackNumber)}`,
      spaceId: null,
      zoneCode: cell.zoneCode,
      aisleCode: cell.aisleNumber !== null ? `A${pad2(cell.aisleNumber)}` : null,
      levelCount,
      levelHeight,
      totalHeight,
      isDoubleSided: cell.rack.isDoubleSidedAB,
      hasExplicitFace: Boolean(cell.rack.aSidePosition),
      aSideAxis: (cell.rack.aSidePosition as RackBlock['aSideAxis'] | undefined) ?? (base.width <= base.depth ? 'west' : 'north'),
      accessPoint: { x: base.cx, z: base.cz },
      capColor: cell.rack.fill,
      levels: [],
    });
  }

  // ---- floor spots (FLOOR_SPOT spaces) inside layout pallet/return zones -------------------
  const palletCandidates = areas.filter((area) => area.kind === 'pallet_zone');
  const zoneRectOf = (zoneCode: string | null) => zones.find((zone) => zone.zoneCode === zoneCode);
  const inside = (rect: WorldRect, area: WorldRect) =>
    Math.abs(area.cx - rect.cx) <= rect.width / 2 && Math.abs(area.cz - rect.cz) <= rect.depth / 2;
  const floorSpots = warehouseSpaces
    .filter((space) => space.spaceType === 'FLOOR_SPOT' && warehouseDataset.warehouseCodeBySpaceId.get(space.id) === code)
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  const floorSpotAssignments: { space: WarehouseSpace; zoneCode: string | null; anchor: FloorArea }[] = [];
  const floorSpotTotalPerAnchor = new Map<string, number>();
  for (const space of floorSpots) {
    const zoneSeg = space.code.split('.').find((segment) => /^Z\d+$/.test(segment));
    const zoneCode = zoneSeg ? `${code}.${zoneSeg}` : null;
    const zone = zoneRectOf(zoneCode);
    let anchor: FloorArea | undefined;
    if (zone) anchor = palletCandidates.find((area) => inside(zone, area));
    if (!anchor) anchor = palletCandidates.find((area) => !zones.some((entry) => inside(entry, area)));
    if (!anchor && !zones.length) anchor = areas.find((area) => area.kind === 'return_area');
    if (!anchor) continue;
    floorSpotAssignments.push({ space, zoneCode, anchor });
    floorSpotTotalPerAnchor.set(anchor.id, (floorSpotTotalPerAnchor.get(anchor.id) ?? 0) + 1);
  }
  const floorSpotUse = new Map<string, number>();
  for (const { space, zoneCode, anchor } of floorSpotAssignments) {
    const used = floorSpotUse.get(anchor.id) ?? 0;
    const total = floorSpotTotalPerAnchor.get(anchor.id) ?? 1;
    floorSpotUse.set(anchor.id, used + 1);
    let cx = anchor.cx + (used - (total - 1) / 2) * 1.6;
    let cz = anchor.cz;
    if (space.code === 'W05.F01') {
      const w05SpotRect = toWorldRect({ x: 484, y: 126, width: 36, height: 32 });
      cx = w05SpotRect.cx;
      cz = w05SpotRect.cz;
    } else if (anchor.id === 'page-w06-c-425') {
      cx = anchor.cx + 10.4 + (used - (total - 1) / 2) * 1.6;
      cz = anchor.cz - 6.7;
    } else if (anchor.id === 'page-w06-ce-pallet') {
      cx = anchor.cx - 2.24 + (used - (total - 1) / 2) * 1.6;
      cz = anchor.cz - 3.02;
    } else if (anchor.id === 'page-w01-c-7') {
      cx = anchor.cx - anchor.width / 2 + 1.05 + used * 1.6;
    }
    const spotLabel = space.code.split('.').pop() ?? 'F01';
    const block: RackBlock = {
      cx,
      cz,
      width: 1.32,
      depth: 1.12,
      index: racks.length,
      kind: 'floorSpot',
      code: space.code,
      label: spotLabel,
      spaceId: space.id,
      zoneCode,
      aisleCode: null,
      levelCount: 1,
      levelHeight: 1.0,
      totalHeight: 0.142,
      isDoubleSided: false,
      hasExplicitFace: false,
      aSideAxis: 'west',
      accessPoint: { x: cx, z: cz },
      capColor: '#d9be92',
      levels: [],
    };
    racks.push(block);
    const rackLevel: RackLevel = {
      spaceId: space.id,
      code: space.code,
      warehouseCode: code,
      rackIndex: block.index,
      levelIndex: 0,
      side: null,
      cx: block.cx,
      cz: block.cz,
      y0: 0.12,
      width: 1.24,
      depth: 1.04,
      height: 1.0,
      accessPoint: { x: block.cx, z: block.cz },
      faceAxis: null,
    };
    block.levels.push(rackLevel);
    levels.push(rackLevel);
  }

  // ---- building, floor, walls & nav grid ---------------------------------------------------
  const building = toWorldRect(buildingLayout);
  const floor = building;
  const walls = layoutWalls.length ? layoutWalls.map(toWorldRect) : perimeterWallsWithOpenings(building, doors);
  const openEntries = areas.filter((area) => area.kind === 'open_entry');
  const doorPoint = doors[0]
    ? { x: doors[0].cx, z: doors[0].cz }
    : openEntries[0]
      ? { x: openEntries[0].cx, z: openEntries[0].cz }
      : { x: building.cx, z: building.cz };
  const dispatchArea = areas.find((area) => area.kind === 'receiving_dispatch_area');
  const dispatchPoint = dispatchArea ? { x: dispatchArea.cx, z: dispatchArea.cz } : doorPoint;

  const navCell = code === 'W06' ? 0.5 : 0.35;
  const nav = buildNavGrid(
    floor,
    building,
    racks,
    walls,
    [...areas, ...columns],
    [...doors, ...openEntries, ...(dispatchArea ? [dispatchArea] : [])],
    navCell,
  );

  // ---- compute aisle-front access points for every rack & level ----------------------------
  assignRackAccessPoints(racks, nav);

  const levelBySpaceId = new Map(levels.map((level) => [level.spaceId, level]));
  // Forward level-child BINs (6th level) to their parent rack level until horizontal subdivision renders
  for (const level of levels) {
    for (const childBin of childBinsByLevelId.get(level.spaceId) ?? []) {
      levelBySpaceId.set(childBin.id, level);
    }
  }
  const rackBySpaceId = new Map<string, RackBlock>();
  for (const rack of racks) if (rack.spaceId) rackBySpaceId.set(rack.spaceId, rack);

  return {
    code,
    title: summary.title,
    subtitle: summary.subtitle,
    building,
    floor,
    walls,
    zones,
    areas,
    doors,
    columns,
    aisleLabels,
    racks,
    levels,
    levelBySpaceId,
    rackBySpaceId,
    nav,
    entryPoint: nearestOpenPoint(nav, doorPoint),
    dispatchPoint: nearestOpenPoint(nav, dispatchPoint),
    stats: {
      layoutRacks: cells.length,
      matchedRacks: cells.filter((cell) => cell.used).length,
      layoutOnlyRacks: cells.filter((cell) => !cell.used).length,
      levels: levels.length,
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Aisle walkway grid & rack-front access points
// ---------------------------------------------------------------------------------------------
function buildNavGrid(
  floor: WorldRect,
  building: WorldRect,
  racks: RackBlock[],
  walls: WorldRect[],
  obstacles: FloorArea[],
  walkablePortals: FloorArea[],
  cell: number,
): NavGrid {
  const minX = floor.cx - floor.width / 2;
  const minZ = floor.cz - floor.depth / 2;
  const cols = Math.ceil(floor.width / cell);
  const rows = Math.ceil(floor.depth / cell);
  const blocked = new Uint8Array(cols * rows);

  const markRect = (rect: WorldRect, grow: number, value: 0 | 1) => {
    const x0 = Math.max(0, Math.floor((rect.cx - rect.width / 2 - grow - minX) / cell));
    const x1 = Math.min(cols - 1, Math.floor((rect.cx + rect.width / 2 + grow - minX) / cell));
    const z0 = Math.max(0, Math.floor((rect.cz - rect.depth / 2 - grow - minZ) / cell));
    const z1 = Math.min(rows - 1, Math.floor((rect.cz + rect.depth / 2 + grow - minZ) / cell));
    for (let row = z0; row <= z1; row++) {
      for (let col = x0; col <= x1; col++) blocked[row * cols + col] = value;
    }
  };

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = minX + (col + 0.5) * cell;
      const z = minZ + (row + 0.5) * cell;
      const insideBuilding = Math.abs(x - building.cx) <= building.width / 2 && Math.abs(z - building.cz) <= building.depth / 2;
      if (!insideBuilding) blocked[row * cols + col] = 1;
    }
  }
  for (const wall of walls) markRect(wall, 0.05, 1);
  for (const area of obstacles) if (NON_WALKABLE.includes(area.kind)) markRect(area, 0.05, 1);
  for (const rack of racks) if (rack.kind === 'rack') markRect(rack, -0.04, 1);
  // Carve walkable portals around doors and receiving/dispatch points so paths always enter/exit cleanly
  for (const portal of walkablePortals) markRect(portal, 0.75, 0);

  // BFS distance transform from blocked cells (clearance in grid cells, capped at 12)
  const clearance = new Uint8Array(cols * rows).fill(12);
  const queue: number[] = [];
  for (let i = 0; i < blocked.length; i++) {
    if (blocked[i]) {
      clearance[i] = 0;
      queue.push(i);
    }
  }
  let head = 0;
  while (head < queue.length) {
    const index = queue[head++];
    const nextDist = clearance[index] + 1;
    if (nextDist >= 12) continue;
    const col = index % cols;
    const row = Math.floor(index / cols);
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nc = col + dc;
      const nr = row + dr;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
      const neighbor = nr * cols + nc;
      if (nextDist < clearance[neighbor]) {
        clearance[neighbor] = nextDist;
        queue.push(neighbor);
      }
    }
  }

  return { cell, minX, minZ, cols, rows, blocked, clearance };
}

function sampleClearance(nav: NavGrid, x: number, z: number): number {
  const col = Math.floor((x - nav.minX) / nav.cell);
  const row = Math.floor((z - nav.minZ) / nav.cell);
  if (col < 0 || row < 0 || col >= nav.cols || row >= nav.rows) return -1;
  const idx = row * nav.cols + col;
  return nav.blocked[idx] ? -1 : nav.clearance[idx];
}

function nearestOpenPoint(nav: NavGrid, point: { x: number; z: number }): { x: number; z: number } {
  if (sampleClearance(nav, point.x, point.z) >= 0) return point;
  const c0 = Math.min(nav.cols - 1, Math.max(0, Math.floor((point.x - nav.minX) / nav.cell)));
  const r0 = Math.min(nav.rows - 1, Math.max(0, Math.floor((point.z - nav.minZ) / nav.cell)));
  const start = r0 * nav.cols + c0;
  const seen = new Set<number>([start]);
  let frontier = [start];
  while (frontier.length) {
    const next: number[] = [];
    for (const idx of frontier) {
      const col = idx % nav.cols;
      const row = Math.floor(idx / nav.cols);
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nc = col + dc;
        const nr = row + dr;
        if (nc < 0 || nr < 0 || nc >= nav.cols || nr >= nav.rows) continue;
        const nb = nr * nav.cols + nc;
        if (seen.has(nb)) continue;
        seen.add(nb);
        if (!nav.blocked[nb]) {
          return { x: nav.minX + (nc + 0.5) * nav.cell, z: nav.minZ + (nr + 0.5) * nav.cell };
        }
        next.push(nb);
      }
    }
    frontier = next;
  }
  return point;
}

function bestSidePoint(
  nav: NavGrid,
  cx: number,
  cz: number,
  width: number,
  depth: number,
  preferredAxis?: CardinalAxis,
  forcePreferred = false,
): { x: number; z: number; axis: CardinalAxis } {
  const offset = 0.62;
  const candidates: { axis: CardinalAxis; x: number; z: number; longSide: boolean }[] = [
    { axis: 'north', x: cx, z: cz - depth / 2 - offset, longSide: width >= depth },
    { axis: 'south', x: cx, z: cz + depth / 2 + offset, longSide: width >= depth },
    { axis: 'west', x: cx - width / 2 - offset, z: cz, longSide: depth >= width },
    { axis: 'east', x: cx + width / 2 + offset, z: cz, longSide: depth >= width },
  ];
  let best = { x: cx, z: cz, axis: preferredAxis ?? 'south' };
  let bestScore = -Infinity;
  for (const candidate of candidates) {
    const clr = sampleClearance(nav, candidate.x, candidate.z);
    if (clr < 0) continue;
    const axisBonus = candidate.axis === preferredAxis ? (forcePreferred ? 24 : 6) : 0;
    const score = clr * 2 + (candidate.longSide ? 3 : 0) + axisBonus;
    if (score > bestScore) {
      bestScore = score;
      best = { x: candidate.x, z: candidate.z, axis: candidate.axis };
    }
  }
  if (bestScore > -Infinity) return best;
  const fallback = nearestOpenPoint(nav, { x: cx, z: cz });
  return { ...fallback, axis: preferredAxis ?? 'south' };
}

function assignRackAccessPoints(racks: RackBlock[], nav: NavGrid): void {
  const oppositeAxis: Record<CardinalAxis, CardinalAxis> = {
    west: 'east',
    east: 'west',
    north: 'south',
    south: 'north',
  };
  for (const rack of racks) {
    if (rack.kind === 'floorSpot') {
      rack.accessPoint = nearestOpenPoint(nav, { x: rack.cx, z: rack.cz });
      for (const level of rack.levels) {
        level.accessPoint = rack.accessPoint;
        level.faceAxis = null;
      }
      continue;
    }
    const sideA = bestSidePoint(nav, rack.cx, rack.cz, rack.width, rack.depth, rack.aSideAxis, rack.hasExplicitFace);
    const sideB = rack.isDoubleSided
      ? bestSidePoint(nav, rack.cx, rack.cz, rack.width, rack.depth, oppositeAxis[rack.aSideAxis], rack.hasExplicitFace)
      : sideA;
    rack.accessPoint = { x: sideA.x, z: sideA.z };
    for (const level of rack.levels) {
      const side = level.side === 'B' ? sideB : sideA;
      level.accessPoint = { x: side.x, z: side.z };
      level.faceAxis = side.axis;
    }
  }
}
