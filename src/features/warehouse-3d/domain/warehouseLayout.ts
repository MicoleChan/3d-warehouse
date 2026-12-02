import layoutSummaryJson from '../../../../resources/warehouse-layout-summary.json';
import { warehouseDataset } from './dataset';
import type { WarehouseCode, WarehouseSpace } from './types';
import { WAREHOUSE_CODES, WAREHOUSE_SUMMARIES } from './types';

// ---------------------------------------------------------------------------------------------
// CAD (draw.io px) → 3D (metres) conversion
// ---------------------------------------------------------------------------------------------
/** One draw.io pixel equals 4 cm. A 85 × 43 px rack block therefore becomes 3.4 × 1.7 m. */
export const CAD_PX_TO_METERS = 0.04;
const NAV_CELL_METERS = 0.5;
const RACK_PLINTH = 0.12;

interface CadRect {
  x: number;
  y: number;
  width: number;
  height: number;
}
interface CadZone extends CadRect {
  kind: 'zone_boundary' | 'zone_header';
  zoneCode: string;
  label: string;
}
interface CadRack extends CadRect {
  id: string;
  label: string;
  rackCode: string;
  levels?: number | null;
  isDoubleSidedAB: boolean;
  aSidePosition?: string;
  fill: string;
}
interface CadArea extends CadRect {
  id: string;
  kind: string;
  label: string;
  fill?: string;
}
interface CadWarehouse {
  warehouseCode: WarehouseCode;
  shell: CadRect;
  walls: CadRect[];
  zones: CadZone[];
  racks: CadRack[];
  functionalAreas: CadArea[];
}
const cadWarehouses = (layoutSummaryJson as unknown as { warehouses: CadWarehouse[] }).warehouses;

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
  | 'staff_desk'
  | 'stairs'
  | 'printer'
  | 'electrical'
  | 'computer_station'
  | 'corridor'
  | 'gate_label'
  | 'door'
  | 'column'
  | 'area';
export interface FloorArea extends WorldRect {
  id: string;
  kind: FloorAreaKind;
  /** Concise English label drawn on the floor decal. */
  label: string;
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
export interface BinSlot {
  spaceId: string;
  code: string;
  warehouseCode: WarehouseCode;
  rackIndex: number;
  levelIndex: number;
  side: 'A' | 'B' | null;
  /** Centre x/z and bottom y of the bin volume in metres. */
  cx: number;
  cz: number;
  y0: number;
  width: number;
  depth: number;
  height: number;
  isFloorPallet: boolean;
}
export interface RackBlock extends WorldRect {
  index: number;
  kind: 'rack' | 'pallet';
  /** Full rack code (`W05.A00.R03`) when matched with the master data, otherwise a layout-only label. */
  code: string;
  label: string;
  spaceId: string | null;
  zoneCode: string | null;
  aisleCode: string | null;
  levels: number;
  levelHeight: number;
  totalHeight: number;
  isDoubleSided: boolean;
  /** Side A direction for double-sided racks. */
  aSideAxis: 'west' | 'east' | 'north' | 'south';
  /** CAD fill colour (pastel) used for the rack cap. */
  capColor: string;
  /** True when the rack is outside the CAD drawing and has been parked in the annex row. */
  isAnnex: boolean;
  bins: BinSlot[];
}
export interface NavGrid {
  cell: number;
  minX: number;
  minZ: number;
  cols: number;
  rows: number;
  blocked: Uint8Array;
}
export interface WarehouseLayout {
  code: WarehouseCode;
  title: string;
  subtitle: string;
  /** Building footprint (walls) the camera is fitted to. */
  building: WorldRect;
  /** Floor slab including the annex strip for racks that are not drawn in the CAD. */
  floor: WorldRect;
  annex: WorldRect | null;
  walls: WorldRect[];
  zones: ZoneArea[];
  areas: FloorArea[];
  doors: FloorArea[];
  columns: FloorArea[];
  aisleLabels: AisleLabel[];
  racks: RackBlock[];
  bins: BinSlot[];
  binBySpaceId: Map<string, BinSlot>;
  rackBySpaceId: Map<string, RackBlock>;
  nav: NavGrid;
  entryPoint: { x: number; z: number };
  dispatchPoint: { x: number; z: number };
  stats: { cadRacks: number; matchedRacks: number; layoutOnlyRacks: number; annexRacks: number; bins: number };
}

const ZONE_TINTS: Record<string, string> = {
  'W06.Z01': '#e3eefc',
  'W06.Z02': '#e5f5ec',
  'W06.Z03': '#fdf0dc',
  'W06.Z04': '#f5e6f6',
  'W06.Z05': '#e2f3f6',
};
const AREA_LABELS: Partial<Record<FloorAreaKind, string>> = {
  pallet_zone: 'Pallet zone',
  return_area: 'Return area',
  defective_return_area: 'Defective return',
  qa_area: 'QA',
  receiving_dispatch_area: 'Receiving / Dispatch',
  staff_desk: 'Staff desk',
  stairs: 'Stairs',
  printer: 'Printer',
  electrical: 'Electrical',
  computer_station: 'Computer',
  gate_label: 'Entrance',
};
const NON_WALKABLE: FloorAreaKind[] = ['qa_area', 'staff_desk', 'stairs', 'electrical', 'printer', 'computer_station', 'column'];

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
// Builder
// ---------------------------------------------------------------------------------------------
function unionBounds(rects: CadRect[]): CadRect {
  const minX = Math.min(...rects.map((rect) => rect.x));
  const minY = Math.min(...rects.map((rect) => rect.y));
  const maxX = Math.max(...rects.map((rect) => rect.x + rect.width));
  const maxY = Math.max(...rects.map((rect) => rect.y + rect.height));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}
const centerOf = (rect: CadRect) => ({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });
const contains = (outer: CadRect, point: { x: number; y: number }) =>
  point.x >= outer.x && point.x <= outer.x + outer.width && point.y >= outer.y && point.y <= outer.y + outer.height;
function rectGap(a: CadRect, b: CadRect): number {
  const dx = Math.max(0, a.x - (b.x + b.width), b.x - (a.x + a.width));
  const dy = Math.max(0, a.y - (b.y + b.height), b.y - (a.y + a.height));
  return Math.hypot(dx, dy);
}
const numberIn = (text: string): number | null => {
  const match = /(\d+)/.exec(text);
  return match ? Number(match[1]) : null;
};
const pad2 = (value: number) => String(value).padStart(2, '0');

interface CadCell {
  cad: CadRack;
  zoneCode: string | null;
  aisleNumber: number | null;
  rackNumber: number;
  aisleLabelRect: CadRect | null;
  used: boolean;
}
interface DataRack {
  space: WarehouseSpace;
  zoneCode: string | null;
  aisleNumber: number | null;
  rackNumber: number;
  bins: WarehouseSpace[];
}

function parseLevelNumber(code: string): { level: number; side: 'A' | 'B' | null } {
  const tail = code.split('.').pop() ?? '';
  const match = /^L([AB])?(\d+)$/.exec(tail);
  return { level: match ? Number(match[2]) : 0, side: match?.[1] === 'A' || match?.[1] === 'B' ? match[1] : null };
}

function buildWarehouseLayout(code: WarehouseCode): WarehouseLayout {
  const cad = cadWarehouses.find((entry) => entry.warehouseCode === code);
  if (!cad) throw new Error(`Missing CAD layout for ${code}`);
  const summary = WAREHOUSE_SUMMARIES[code];
  const { warehouseSpaces } = warehouseDataset;

  // ---- coordinate frame: origin at the centre of the building footprint --------------------
  const buildingCad = cad.walls.length ? unionBounds(cad.walls) : cad.shell;
  const origin = centerOf(buildingCad);
  const toWorldRect = (rect: CadRect): WorldRect => {
    const center = centerOf(rect);
    return {
      cx: (center.x - origin.x) * CAD_PX_TO_METERS,
      cz: (center.y - origin.y) * CAD_PX_TO_METERS,
      width: rect.width * CAD_PX_TO_METERS,
      depth: rect.height * CAD_PX_TO_METERS,
    };
  };

  // ---- zones, areas, doors, columns, aisle labels ------------------------------------------
  const zoneBoundaries = cad.zones.filter((zone) => zone.kind === 'zone_boundary');
  const zones: ZoneArea[] = zoneBoundaries.map((zone) => {
    const zoneNumber = numberIn(zone.zoneCode.split('.').pop() ?? '') ?? 0;
    return {
      ...toWorldRect(zone),
      zoneCode: zone.zoneCode,
      label: `Zone ${60 + zoneNumber} · ${zone.zoneCode}`,
      tint: ZONE_TINTS[zone.zoneCode] ?? '#eaf0fa',
    };
  });

  const areas: FloorArea[] = [];
  const doors: FloorArea[] = [];
  const columns: FloorArea[] = [];
  const aisleLabelRects: { rect: CadRect; zoneCode: string | null; aisleNumber: number }[] = [];
  const cadAreasByKind = new Map<string, CadArea[]>();
  for (const area of cad.functionalAreas) {
    const kind = area.kind as FloorAreaKind | 'aisle_label';
    if (kind === 'aisle_label') {
      const center = centerOf(area);
      const zone = zoneBoundaries.find((entry) => contains(entry, center));
      const aisleNumber = numberIn(area.label);
      if (aisleNumber !== null) aisleLabelRects.push({ rect: area, zoneCode: zone?.zoneCode ?? null, aisleNumber });
      continue;
    }
    const list = cadAreasByKind.get(kind) ?? [];
    list.push(area);
    cadAreasByKind.set(kind, list);
    const floorArea: FloorArea = { ...toWorldRect(area), id: area.id, kind, label: AREA_LABELS[kind] ?? '' };
    if (kind === 'door') doors.push(floorArea);
    else if (kind === 'column') columns.push(floorArea);
    else areas.push(floorArea);
  }
  const aisleLabels: AisleLabel[] = aisleLabelRects.map(({ rect, zoneCode, aisleNumber }) => {
    const world = toWorldRect(rect);
    const zoneSuffix = zoneCode ? `${zoneCode.split('.').pop()} · ` : '';
    return { text: `${zoneSuffix}Aisle ${aisleNumber}`, cx: world.cx, cz: world.cz };
  });

  // ---- CAD rack cells ----------------------------------------------------------------------
  const cells: CadCell[] = cad.racks.map((rack) => {
    const center = centerOf(rack);
    const zone = zoneBoundaries.find((entry) => contains(entry, center));
    const zoneCode = zone?.zoneCode ?? null;
    let aisleNumber: number | null = null;
    let aisleLabelRect: CadRect | null = null;
    if (aisleLabelRects.length) {
      let best = Infinity;
      for (const label of aisleLabelRects) {
        if (label.zoneCode !== zoneCode) continue;
        const gap = rectGap(rack, label.rect);
        if (gap < best) {
          best = gap;
          aisleNumber = label.aisleNumber;
          aisleLabelRect = label.rect;
        }
      }
    }
    return { cad: rack, zoneCode, aisleNumber, rackNumber: numberIn(rack.rackCode) ?? 0, aisleLabelRect, used: false };
  });

  // ---- master-data racks -------------------------------------------------------------------
  const binsByRackId = new Map<string, WarehouseSpace[]>();
  for (const space of warehouseSpaces) {
    if (space.spaceType === 'SHELF_LEVEL' && space.parentWarehouseSpaceId) {
      const list = binsByRackId.get(space.parentWarehouseSpaceId) ?? [];
      list.push(space);
      binsByRackId.set(space.parentWarehouseSpaceId, list);
    }
  }
  const dataRacks: DataRack[] = [];
  for (const space of warehouseSpaces) {
    if (space.spaceType !== 'RACK' || warehouseDataset.warehouseCodeBySpaceId.get(space.id) !== code) continue;
    const segments = space.code.split('.');
    const zoneCode = segments.find((segment) => /^Z\d+$/.test(segment)) ? `${code}.${segments.find((segment) => /^Z\d+$/.test(segment))}` : null;
    const aisleSegment = segments.find((segment) => /^A\d+$/.test(segment));
    dataRacks.push({
      space,
      zoneCode,
      aisleNumber: aisleSegment ? numberIn(aisleSegment) : null,
      rackNumber: numberIn(segments[segments.length - 1] ?? '') ?? 0,
      bins: (binsByRackId.get(space.id) ?? []).slice().sort((a, b) => {
        const left = parseLevelNumber(a.code);
        const right = parseLevelNumber(b.code);
        return left.level - right.level || a.code.localeCompare(b.code);
      }),
    });
  }
  dataRacks.sort((a, b) => a.space.code.localeCompare(b.space.code, undefined, { numeric: true }));

  // ---- match data racks to CAD cells -------------------------------------------------------
  const assignment = new Map<DataRack, CadCell>();
  const isPalletRack = (rack: DataRack) => rack.rackNumber === 0;
  const claim = (rack: DataRack, predicate: (cell: CadCell) => boolean): boolean => {
    const candidates = cells
      .filter((cell) => !cell.used && predicate(cell))
      .sort((a, b) => a.cad.x - b.cad.x || a.cad.y - b.cad.y);
    const chosen = candidates[0];
    if (!chosen) return false;
    chosen.used = true;
    assignment.set(rack, chosen);
    return true;
  };
  const storageRacks = dataRacks.filter((rack) => !isPalletRack(rack));
  const passes: ((rack: DataRack) => (cell: CadCell) => boolean)[] = [
    (rack) => (cell) => cell.zoneCode === rack.zoneCode && cell.aisleNumber === rack.aisleNumber && cell.rackNumber === rack.rackNumber,
    (rack) => (cell) => cell.zoneCode === rack.zoneCode && cell.rackNumber === rack.rackNumber,
    (rack) => (cell) => cell.zoneCode === rack.zoneCode && cell.aisleNumber === rack.aisleNumber,
    (rack) => (cell) => cell.zoneCode === rack.zoneCode && rack.zoneCode !== null,
  ];
  for (const pass of passes) {
    for (const rack of storageRacks) {
      if (!assignment.has(rack)) claim(rack, pass(rack));
    }
  }

  // ---- build rack blocks -------------------------------------------------------------------
  const racks: RackBlock[] = [];
  const bins: BinSlot[] = [];
  /** Re-computes every bin volume of a rack from the rack footprint (also used after annex relocation). */
  const positionBins = (rackBlock: RackBlock) => {
    const splitAlongX = rackBlock.width <= rackBlock.depth;
    const aSign = rackBlock.aSideAxis === 'east' || rackBlock.aSideAxis === 'south' ? 1 : -1;
    for (const bin of rackBlock.bins) {
      let { cx, cz, width, depth } = rackBlock;
      if (rackBlock.isDoubleSided) {
        const sign = bin.side === 'A' ? aSign : -aSign;
        if (splitAlongX) {
          width /= 2;
          cx += (sign * width) / 2;
        } else {
          depth /= 2;
          cz += (sign * depth) / 2;
        }
      }
      bin.cx = cx;
      bin.cz = cz;
      bin.width = Math.max(0.3, width - 0.12);
      bin.depth = Math.max(0.3, depth - 0.12);
      bin.y0 = RACK_PLINTH + bin.levelIndex * rackBlock.levelHeight;
      bin.height = Math.max(0.2, rackBlock.levelHeight - 0.08);
    }
  };
  const buildBins = (rackBlock: RackBlock, rackBins: WarehouseSpace[]) => {
    const parsed = rackBins.map((space) => ({ space, ...parseLevelNumber(space.code) }));
    rackBlock.isDoubleSided = parsed.some((entry) => entry.side !== null);
    const perSide: Record<'A' | 'B' | 'S', number> = { A: 0, B: 0, S: 0 };
    for (const entry of parsed) {
      const levelIndex = perSide[entry.side ?? 'S']++;
      const slot: BinSlot = {
        spaceId: entry.space.id,
        code: entry.space.code,
        warehouseCode: code,
        rackIndex: rackBlock.index,
        levelIndex,
        side: entry.side,
        cx: 0,
        cz: 0,
        y0: 0,
        width: 1,
        depth: 1,
        height: 1,
        isFloorPallet: false,
      };
      rackBlock.bins.push(slot);
      bins.push(slot);
    }
    positionBins(rackBlock);
  };
  const levelHeightFor = (levels: number) => Math.min(0.62, Math.max(0.34, 6 / Math.max(1, levels)));

  for (const rack of storageRacks) {
    const cell = assignment.get(rack);
    const isSided = rack.bins.some((space) => parseLevelNumber(space.code).side !== null);
    const binLevels = isSided ? Math.ceil(rack.bins.length / 2) : rack.bins.length;
    const levels = Math.max(1, binLevels || cell?.cad.levels || 4);
    const levelHeight = levelHeightFor(levels);
    const base = cell ? toWorldRect(cell.cad) : { cx: 0, cz: 0, width: 2.4, depth: 1.3 };
    const block: RackBlock = {
      ...base,
      index: racks.length,
      kind: 'rack',
      code: rack.space.code,
      label: `R${pad2(rack.rackNumber)}`,
      spaceId: rack.space.id,
      zoneCode: rack.zoneCode,
      aisleCode: rack.aisleNumber !== null ? `A${pad2(rack.aisleNumber)}` : null,
      levels,
      levelHeight,
      totalHeight: RACK_PLINTH + levels * levelHeight + 0.1,
      isDoubleSided: false,
      aSideAxis: ((cell?.cad.aSidePosition as RackBlock['aSideAxis'] | undefined) ?? (base.width <= base.depth ? 'west' : 'north')),
      capColor: cell?.cad.fill ?? '#dbe6fa',
      isAnnex: !cell,
      bins: [],
    };
    racks.push(block);
    buildBins(block, rack.bins);
  }

  // layout-only racks: CAD cells with no matching master-data rack
  for (const cell of cells) {
    if (cell.used) continue;
    const levels = cell.cad.levels && cell.cad.levels > 0 ? cell.cad.levels : 5;
    const levelHeight = levelHeightFor(levels);
    racks.push({
      ...toWorldRect(cell.cad),
      index: racks.length,
      kind: 'rack',
      code: `${code}${cell.zoneCode ? '.' + cell.zoneCode.split('.').pop() : ''}.${cell.aisleNumber !== null ? 'A' + pad2(cell.aisleNumber) + '.' : ''}R${pad2(cell.rackNumber)} (layout only)`,
      label: cell.cad.isDoubleSidedAB ? (cell.cad.label.replace(/[←→]/g, '').trim() || cell.cad.rackCode) : `R${pad2(cell.rackNumber)}`,
      spaceId: null,
      zoneCode: cell.zoneCode,
      aisleCode: cell.aisleNumber !== null ? `A${pad2(cell.aisleNumber)}` : null,
      levels,
      levelHeight,
      totalHeight: RACK_PLINTH + levels * levelHeight + 0.1,
      isDoubleSided: cell.cad.isDoubleSidedAB,
      aSideAxis: (cell.cad.aSidePosition as RackBlock['aSideAxis'] | undefined) ?? 'west',
      capColor: cell.cad.fill,
      isAnnex: false,
      bins: [],
    });
  }

  // ---- floor pallets (R00 / R0 racks) ------------------------------------------------------
  const palletCandidates = areas.filter((area) => area.kind === 'pallet_zone');
  const palletUse = new Map<string, number>();
  const zoneRectOf = (zoneCode: string | null) => zones.find((zone) => zone.zoneCode === zoneCode);
  const inside = (rect: WorldRect, area: WorldRect) =>
    Math.abs(area.cx - rect.cx) <= rect.width / 2 && Math.abs(area.cz - rect.cz) <= rect.depth / 2;
  const palletRacks = dataRacks.filter(isPalletRack);
  const palletSpill: DataRack[] = [];
  for (const rack of palletRacks) {
    const zone = zoneRectOf(rack.zoneCode);
    let anchor: FloorArea | undefined;
    if (zone) anchor = palletCandidates.find((area) => inside(zone, area));
    if (!anchor) anchor = palletCandidates.find((area) => !zones.some((entry) => inside(entry, area)));
    if (!anchor && !zones.length) anchor = areas.find((area) => area.kind === 'return_area');
    if (!anchor) {
      palletSpill.push(rack);
      continue;
    }
    const used = palletUse.get(anchor.id) ?? 0;
    palletUse.set(anchor.id, used + 1);
    const block = makePalletBlock(rack, anchor.cx + used * 1.6 - (anchor.width > 3 ? anchor.width / 2 - 1.1 : 0), anchor.cz, racks.length, false);
    racks.push(block);
    buildFloorPallet(block, rack);
  }
  function makePalletBlock(rack: DataRack, cx: number, cz: number, index: number, isAnnex: boolean): RackBlock {
    return {
      cx,
      cz,
      width: 1.4,
      depth: 1.2,
      index,
      kind: 'pallet',
      code: rack.space.code,
      label: 'R00',
      spaceId: rack.space.id,
      zoneCode: rack.zoneCode,
      aisleCode: rack.aisleNumber !== null ? `A${pad2(rack.aisleNumber)}` : null,
      levels: 1,
      levelHeight: 1.2,
      totalHeight: 1.3,
      isDoubleSided: false,
      aSideAxis: 'west',
      capColor: '#e8e5df',
      isAnnex,
      bins: [],
    };
  }
  function buildFloorPallet(block: RackBlock, rack: DataRack) {
    for (const space of rack.bins) {
      const slot: BinSlot = {
        spaceId: space.id,
        code: space.code,
        warehouseCode: code,
        rackIndex: block.index,
        levelIndex: 0,
        side: null,
        cx: block.cx,
        cz: block.cz,
        y0: 0.14,
        width: 1.3,
        depth: 1.1,
        height: 1.05,
        isFloorPallet: true,
      };
      block.bins.push(slot);
      bins.push(slot);
    }
  }

  // ---- annex row for racks that the CAD does not draw --------------------------------------
  const annexRacks = racks.filter((rack) => rack.isAnnex);
  const annexSpill = palletSpill;
  const annexCount = annexRacks.length + annexSpill.length;
  const building = toWorldRect(buildingCad);
  let annex: WorldRect | null = null;
  if (annexCount > 0) {
    const pitchX = 3.4;
    const pitchZ = 3.6;
    const perRow = Math.max(4, Math.floor((building.width - 2) / pitchX));
    const rowCount = Math.ceil(annexCount / perRow);
    const startX = building.cx - building.width / 2 + 2.4;
    annex = { cx: building.cx, cz: 0, width: building.width, depth: rowCount * pitchZ + 3.5 };
    annex.cz = building.cz + building.depth / 2 + annex.depth / 2 + 0.5;
    const annexStartZ = annex.cz - annex.depth / 2 + 3;
    let slotIndex = 0;
    const place = () => {
      const column = slotIndex % perRow;
      const row = Math.floor(slotIndex / perRow);
      slotIndex++;
      return { cx: startX + column * pitchX, cz: annexStartZ + row * pitchZ };
    };
    for (const rack of annexRacks) {
      const spot = place();
      rack.cx = spot.cx;
      rack.cz = spot.cz;
      rack.width = Math.min(rack.width, 3);
      rack.depth = Math.min(rack.depth, 1.4);
      positionBins(rack);
    }
    for (const rack of annexSpill) {
      const spot = place();
      const block = makePalletBlock(rack, spot.cx, spot.cz, racks.length, true);
      racks.push(block);
      buildFloorPallet(block, rack);
    }
  }

  // ---- index helpers -----------------------------------------------------------------------
  const binBySpaceId = new Map(bins.map((bin) => [bin.spaceId, bin]));
  const rackBySpaceId = new Map<string, RackBlock>();
  for (const rack of racks) if (rack.spaceId) rackBySpaceId.set(rack.spaceId, rack);

  const floor: WorldRect = annex
    ? {
        cx: building.cx,
        cz: (building.cz - building.depth / 2 + (annex.cz + annex.depth / 2)) / 2,
        width: building.width,
        depth: annex.cz + annex.depth / 2 - (building.cz - building.depth / 2),
      }
    : building;

  const walls = cad.walls.length ? cad.walls.map(toWorldRect) : perimeterWalls(building);

  const doorPoint = doors[0] ? { x: doors[0].cx, z: doors[0].cz } : { x: building.cx, z: building.cz };
  const dispatchArea = areas.find((area) => area.kind === 'receiving_dispatch_area');
  const dispatchPoint = dispatchArea ? { x: dispatchArea.cx, z: dispatchArea.cz } : doorPoint;

  const nav = buildNavGrid(floor, building, racks, walls, [...areas, ...columns]);

  return {
    code,
    title: summary.title,
    subtitle: summary.subtitle,
    building,
    floor,
    annex,
    walls,
    zones,
    areas,
    doors,
    columns,
    aisleLabels,
    racks,
    bins,
    binBySpaceId,
    rackBySpaceId,
    nav,
    entryPoint: doorPoint,
    dispatchPoint,
    stats: {
      cadRacks: cells.length,
      matchedRacks: cells.filter((cell) => cell.used).length,
      layoutOnlyRacks: cells.filter((cell) => !cell.used).length,
      annexRacks: annexCount,
      bins: bins.length,
    },
  };
}

function perimeterWalls(building: WorldRect): WorldRect[] {
  const thickness = 0.4;
  const { cx, cz, width, depth } = building;
  return [
    { cx, cz: cz - depth / 2 + thickness / 2, width, depth: thickness },
    { cx, cz: cz + depth / 2 - thickness / 2, width, depth: thickness },
    { cx: cx - width / 2 + thickness / 2, cz, width: thickness, depth },
    { cx: cx + width / 2 - thickness / 2, cz, width: thickness, depth },
  ];
}

// ---------------------------------------------------------------------------------------------
// Aisle walkway graph: a 0.5 m occupancy grid. Racks, walls and fixed equipment block cells;
// aisles, corridors, doors and pallet/return/receiving areas stay walkable.
// ---------------------------------------------------------------------------------------------
function buildNavGrid(floor: WorldRect, building: WorldRect, racks: RackBlock[], walls: WorldRect[], areas: FloorArea[]): NavGrid {
  const cell = NAV_CELL_METERS;
  const minX = floor.cx - floor.width / 2;
  const minZ = floor.cz - floor.depth / 2;
  const cols = Math.ceil(floor.width / cell);
  const rows = Math.ceil(floor.depth / cell);
  const blocked = new Uint8Array(cols * rows);
  const block = (rect: WorldRect, grow = 0) => {
    const x0 = Math.max(0, Math.floor((rect.cx - rect.width / 2 - grow - minX) / cell));
    const x1 = Math.min(cols - 1, Math.floor((rect.cx + rect.width / 2 + grow - minX) / cell));
    const z0 = Math.max(0, Math.floor((rect.cz - rect.depth / 2 - grow - minZ) / cell));
    const z1 = Math.min(rows - 1, Math.floor((rect.cz + rect.depth / 2 + grow - minZ) / cell));
    for (let row = z0; row <= z1; row++) for (let col = x0; col <= x1; col++) blocked[row * cols + col] = 1;
  };
  // outside the building footprint (except the annex strip) is not walkable
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = minX + (col + 0.5) * cell;
      const z = minZ + (row + 0.5) * cell;
      const insideBuilding = Math.abs(x - building.cx) <= building.width / 2 && Math.abs(z - building.cz) <= building.depth / 2;
      const inAnnex = z > building.cz + building.depth / 2;
      if (!insideBuilding && !inAnnex) blocked[row * cols + col] = 1;
    }
  }
  for (const wall of walls) block(wall);
  for (const area of areas) if (NON_WALKABLE.includes(area.kind)) block(area);
  for (const rack of racks) if (rack.kind === 'rack') block({ ...rack, width: rack.width, depth: rack.depth }, -0.05);
  return { cell, minX, minZ, cols, rows, blocked };
}
