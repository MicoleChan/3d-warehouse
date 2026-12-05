/**
 * Local, trimmed copy of the Mantis domain types used by the 3D warehouse console.
 * Kept inside the feature so the module can be dropped into `cortex-astryx/src/features/mantis/warehouse-3d/`
 * and re-pointed at the shared `@/features/mantis/types` barrel later without touching call sites.
 */

// ---------------------------------------------------------------------------------------------
// Enumerations (aligned with resources/types/enums.ts)
// ---------------------------------------------------------------------------------------------
export type UnitOfMeasurement = 'PC' | 'PR' | 'SET' | 'KG' | 'G' | 'MM' | 'CM' | 'M';
export type WarehouseSpaceType = 'WAREHOUSE' | 'ZONE' | 'AISLE' | 'RACK' | 'LEVEL' | 'BIN' | 'FLOOR_SPOT';
export type QualityGrade =
  | 'GOOD'
  | 'DEFECTIVE'
  | 'UNCLASSIFIED'
  | 'REWORKED'
  | 'PENDING_REWORK'
  | 'RUINED'
  | 'BRAND_NEW';
export type PickJobStatus = 'DRAFT' | 'ASSIGNED' | 'PICKING' | 'COMPLETED' | 'CANCELLED';
export type PickItemStatus =
  | 'PLANNED'
  | 'PICKED'
  | 'DISPATCH_RECEIVED'
  | 'DISPATCH_VERIFIED'
  | 'DISPATCHED'
  | 'CANCELLED';
export type WarehouseDispatchMode = 'INTEGRATED' | 'ZONE_DIRECT';
export type HandoverActivityStatus =
  | 'DRAFT'
  | 'PREPARING'
  | 'DISPATCHED'
  | 'IN_TRANSIT'
  | 'RECEIVED'
  | 'VERIFIED'
  | 'CANCELLED';
export type InternalDeliveryMode =
  | 'POINT_TO_POINT'
  | 'SINGLE_PICKUP_MULTI_DELIVERY'
  | 'MULTI_PICKUP_UNIFIED_DELIVERY';
export type InternalDeliveryStatus = 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
export type HandoverStatus = 'PENDING_PICKUP' | 'PICKED_UP' | 'HANDED_OVER' | 'EXCEPTION';

// ---------------------------------------------------------------------------------------------
// Value objects
// ---------------------------------------------------------------------------------------------
export interface BaseEntity {
  id: string;
  tenantId?: string;
  createdBy?: string | null;
  createdAt?: string | null;
}
export interface MaterialItemReference {
  id: string;
  stockNumber: string;
  stockCode: string;
  unitOfMeasurement: UnitOfMeasurement;
  size?: string | null;
}
export interface WarehouseSpaceReference {
  id: string;
  code: string;
  fullPath: string;
}
export interface StorageLocationReference {
  id: string;
  code: string;
  name: string;
}
export interface ProductionBatchReference {
  id: string;
  batchNumber: string;
  modelNumber: string;
  modelId: string;
}

// ---------------------------------------------------------------------------------------------
// Entities
// ---------------------------------------------------------------------------------------------
export interface StorageLocation extends BaseEntity {
  code: string;
  name: string;
  locationType: string;
  locationSubType: string;
}
export interface WarehouseSpace extends BaseEntity {
  code: string;
  name?: string | null;
  fullPath?: string | null;
  physicalAddress?: string | null;
  spaceType: WarehouseSpaceType;
  isStorageBin: boolean;
  storageLocationId: string;
  parentWarehouseSpaceId?: string | null;
}
export interface MaterialCategory extends BaseEntity {
  code: string;
  nameZh: string;
  nameEn: string;
  materialClass: string;
}
export interface MaterialItem extends BaseEntity {
  materialCategoryId: string;
  stockNumber: string;
  stockCode: string;
  stockCodeEn?: string | null;
  unitOfMeasurement: UnitOfMeasurement;
  inspectionPolicy: string;
  size?: string | null;
}
export interface InventoryLedgerBalance extends BaseEntity {
  lotNumber: string;
  qualityGrade: QualityGrade;
  quantity: number;
  reservedQuantity: number;
  unitOfMeasurement: UnitOfMeasurement;
  lastInDate?: string | null;
  lastOutDate?: string | null;
  warehouseRootSpaceId?: string | null;
  warehouseSpaceId?: string | null;
  materialItemId: string;
}
export interface ProductionBatch extends BaseEntity {
  batchNumber: string;
  modelId: string;
  isEffective: boolean;
}
export interface ActivityEventLog {
  operatedAt: string;
  operatedBy: string;
  operation: string;
  remark?: string | null;
}
export interface WarehousePickJob extends BaseEntity {
  pickJobNumber: string;
  assignedAt?: string | null;
  assignedBy?: string | null;
  priority: 'NORMAL' | 'URGENT';
  requiredAt?: string | null;
  remark?: string | null;
  storageLocation: StorageLocationReference;
  warehouseZone: WarehouseSpaceReference;
  pickJobStatus: PickJobStatus;
  eventLogs?: ActivityEventLog[] | null;
}
export interface WarehousePickJobItem extends BaseEntity {
  lineNumber: number;
  tagNumber: string;
  pickedAt?: string | null;
  pickedBy?: string | null;
  lotNumber?: string | null;
  qualityGrade: QualityGrade;
  plannedQuantity: number;
  pickedQuantity: number;
  shortageReason?: string | null;
  pickItemStatus: PickItemStatus;
  materialItem: MaterialItemReference;
  suggestedWarehouseSpace?: WarehouseSpaceReference | null;
  actualWarehouseSpace?: WarehouseSpaceReference | null;
  receivingStorageLocation: StorageLocationReference;
  productionBatch?: ProductionBatchReference | null;
  warehousePickJobId: string;
}
export interface WarehouseDispatch extends BaseEntity {
  warehouseDispatchNumber: string;
  dispatchMode: WarehouseDispatchMode;
  dispatchedAt?: string | null;
  dispatchedBy?: string | null;
  handoverMode: string;
  packageCount?: number | null;
  remark?: string | null;
  sendingStorageLocation: StorageLocationReference;
  dispatchingWarehouse?: WarehouseSpaceReference | null;
  receivingStorageLocation: StorageLocationReference;
  activityStatus: HandoverActivityStatus;
  eventLogs?: ActivityEventLog[] | null;
}
export interface WarehouseDispatchItem extends BaseEntity {
  lineNumber: number;
  lotNumber: string;
  qualityGrade: QualityGrade;
  quantity: number;
  materialItem: MaterialItemReference;
  productionBatch?: ProductionBatchReference | null;
  sourceWarehouse?: WarehouseSpaceReference | null;
  warehouseDispatchId: string;
  sourceWarehousePickJobItemId: string;
}
export interface InternalDelivery extends BaseEntity {
  internalDeliveryNumber: string;
  deliveryMode: InternalDeliveryMode;
  carrierName: string;
  vehicleNumber?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  deliveryStatus: InternalDeliveryStatus;
}
export interface InternalDeliveryHandover extends BaseEntity {
  sequence: number;
  pickupSequence?: number | null;
  deliverySequence?: number | null;
  sendingStorageLocation: StorageLocationReference;
  sendingWarehouse?: WarehouseSpaceReference | null;
  receivingStorageLocation: StorageLocationReference;
  activityType: string;
  activityNumber: string;
  packageCount: number;
  handoverStatus: HandoverStatus;
  exceptionRemark?: string | null;
  internalDeliveryId: string;
  warehouseDispatchId?: string | null;
  warehousePickJobId?: string | null;
}

// ---------------------------------------------------------------------------------------------
// Console-level view types
// ---------------------------------------------------------------------------------------------
export const WAREHOUSE_CODES = ['W01', 'W02', 'W05', 'W06'] as const;
export type WarehouseCode = (typeof WAREHOUSE_CODES)[number];
/** The 3D scene can show one physical warehouse or the Factory campus. */
export type SceneTarget = WarehouseCode | 'FACTORY';
export type ViewMode = 'scene' | 'inventory' | 'pickJobs' | 'dispatches';
export type HeatMode = 'stock' | 'pick';
export type ActiveTool = 'inspect' | 'route';
export type StockStatus = 'empty' | 'low' | 'healthy' | 'reserved';

export interface WarehouseSummary {
  code: WarehouseCode;
  /** Short pill label shown in the top bar, e.g. `W06 GB-6F`. */
  pillLabel: string;
  title: string;
  subtitle: string;
}

export const WAREHOUSE_SUMMARIES: Record<WarehouseCode, WarehouseSummary> = {
  W01: { code: 'W01', pillLabel: 'W01 Hazmat', title: 'W01 · Hazmat & Chemical Warehouse', subtitle: '1號倉 · 危險倉' },
  W02: { code: 'W02', pillLabel: 'W02 GM-2F', title: 'W02 · GM 2F Raw Material & Tooling', subtitle: 'GM二樓倉' },
  W05: { code: 'W05', pillLabel: 'W05 GM-5F', title: 'W05 · GM 5F Hardware & Accessories', subtitle: 'GM五樓倉' },
  W06: { code: 'W06', pillLabel: 'W06 GB-6F', title: 'W06 · GB 6F Comprehensive Warehouse', subtitle: 'GB六樓 · 61區~65區' },
};
