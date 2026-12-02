import warehouseJson from '../../../../resources/mock/warehouse.json';
import stockCatalogJson from '../../../../resources/mock/stock-catalog.json';
import inventoryJson from '../../../../resources/mock/inventory.json';
import pickJobsJson from '../../../../resources/mock/warehouse-pick-jobs.json';
import dispatchesJson from '../../../../resources/mock/warehouse-dispatches.json';
import deliveriesJson from '../../../../resources/mock/internal-deliveries.json';
import productionBatchJson from '../../../../resources/mock/production-batch.json';
import type {
  InternalDelivery,
  InternalDeliveryHandover,
  InventoryLedgerBalance,
  MaterialCategory,
  MaterialItem,
  ProductionBatch,
  StorageLocation,
  WarehouseCode,
  WarehouseDispatch,
  WarehouseDispatchItem,
  WarehousePickJob,
  WarehousePickJobItem,
  WarehouseSpace,
} from './types';
import { WAREHOUSE_CODES } from './types';

// ---------------------------------------------------------------------------------------------
// Hydration of `$metadata.defaults` (see resources/mock/README.md §2)
// ---------------------------------------------------------------------------------------------
interface WarehouseDefaults {
  tenantId: string;
  createdBy: string;
  createdAt: string;
  isEffective: boolean;
  storageLocationId: string;
}
const warehouseDefaults = (warehouseJson as { $metadata: { defaults: WarehouseDefaults } }).$metadata.defaults;

const storageLocations = (warehouseJson.storageLocations as unknown[]).map((location) => ({
  tenantId: warehouseDefaults.tenantId,
  createdBy: warehouseDefaults.createdBy,
  createdAt: warehouseDefaults.createdAt,
  ...(location as object),
})) as StorageLocation[];

const warehouseSpaces = (warehouseJson.warehouseSpaces as unknown[]).map((space) => ({
  tenantId: warehouseDefaults.tenantId,
  createdBy: warehouseDefaults.createdBy,
  createdAt: warehouseDefaults.createdAt,
  storageLocationId: warehouseDefaults.storageLocationId,
  ...(space as object),
})) as WarehouseSpace[];

// ---------------------------------------------------------------------------------------------
// Typed collections
// ---------------------------------------------------------------------------------------------
const materialCategories = stockCatalogJson.materialCategories as unknown as MaterialCategory[];
const materialItems = stockCatalogJson.materialItems as unknown as MaterialItem[];
const inventoryBalances = inventoryJson.inventoryLedgerBalances as unknown as InventoryLedgerBalance[];
const pickJobRecords = pickJobsJson.warehousePickJobs as unknown as WarehousePickJob[];
const pickJobItemRecords = pickJobsJson.warehousePickJobItems as unknown as WarehousePickJobItem[];
const dispatchRecords = dispatchesJson.warehouseDispatches as unknown as WarehouseDispatch[];
const dispatchItemRecords = dispatchesJson.warehouseDispatchItems as unknown as WarehouseDispatchItem[];
const deliveryRecords = deliveriesJson.internalDeliveries as unknown as InternalDelivery[];
const handoverRecords = deliveriesJson.internalDeliveryHandovers as unknown as InternalDeliveryHandover[];
const productionBatches = productionBatchJson.productionBatches as unknown as ProductionBatch[];

export interface PickJobView {
  job: WarehousePickJob;
  items: WarehousePickJobItem[];
  warehouseCode: WarehouseCode;
}
export interface DispatchView {
  dispatch: WarehouseDispatch;
  items: WarehouseDispatchItem[];
  warehouseCode: WarehouseCode | null;
  handovers: InternalDeliveryHandover[];
}
export interface DeliveryView {
  delivery: InternalDelivery;
  handovers: InternalDeliveryHandover[];
  warehouseCodes: WarehouseCode[];
}

export interface Warehouse3DDataset {
  storageLocations: StorageLocation[];
  warehouseSpaces: WarehouseSpace[];
  spaceById: Map<string, WarehouseSpace>;
  spaceByCode: Map<string, WarehouseSpace>;
  /** Root warehouse code (`W01`…`W06`) of every warehouse space id. */
  warehouseCodeBySpaceId: Map<string, WarehouseCode>;
  materialCategories: MaterialCategory[];
  materialItems: MaterialItem[];
  materialItemById: Map<string, MaterialItem>;
  categoryById: Map<string, MaterialCategory>;
  balances: InventoryLedgerBalance[];
  balancesBySpaceId: Map<string, InventoryLedgerBalance[]>;
  pickJobs: PickJobView[];
  pickJobItemsBySpaceId: Map<string, WarehousePickJobItem[]>;
  dispatches: DispatchView[];
  deliveries: DeliveryView[];
  productionBatches: ProductionBatch[];
  storageLocationByCode: Map<string, StorageLocation>;
}

function isWarehouseCode(value: string | undefined): value is WarehouseCode {
  return (WAREHOUSE_CODES as readonly string[]).includes(value ?? '');
}

function groupBy<T>(rows: T[], keyOf: (row: T) => string | null | undefined): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    if (!key) continue;
    const bucket = grouped.get(key);
    if (bucket) bucket.push(row);
    else grouped.set(key, [row]);
  }
  return grouped;
}

function buildDataset(): Warehouse3DDataset {
  const spaceById = new Map(warehouseSpaces.map((space) => [space.id, space]));
  const spaceByCode = new Map(warehouseSpaces.map((space) => [space.code, space]));

  const warehouseCodeBySpaceId = new Map<string, WarehouseCode>();
  for (const space of warehouseSpaces) {
    let cursor: WarehouseSpace | undefined = space;
    while (cursor?.parentWarehouseSpaceId) cursor = spaceById.get(cursor.parentWarehouseSpaceId);
    if (cursor && isWarehouseCode(cursor.code)) warehouseCodeBySpaceId.set(space.id, cursor.code);
  }

  const balancesBySpaceId = groupBy(inventoryBalances, (balance) => balance.warehouseSpaceId);
  const itemsByJobId = groupBy(pickJobItemRecords, (item) => item.warehousePickJobId);

  const pickJobs: PickJobView[] = pickJobRecords
    .map((job) => ({
      job,
      items: (itemsByJobId.get(job.id) ?? []).slice().sort((a, b) => a.lineNumber - b.lineNumber),
      warehouseCode: (isWarehouseCode(job.warehouseZone.code) ? job.warehouseZone.code : 'W05') as WarehouseCode,
    }))
    .sort((a, b) => a.job.pickJobNumber.localeCompare(b.job.pickJobNumber));

  const pickJobItemsBySpaceId = groupBy(
    pickJobItemRecords,
    (item) => (item.actualWarehouseSpace ?? item.suggestedWarehouseSpace)?.id,
  );
  const pickItemById = new Map(pickJobItemRecords.map((item) => [item.id, item]));
  const pickJobById = new Map(pickJobRecords.map((job) => [job.id, job]));

  const dispatchItemsByDispatchId = groupBy(dispatchItemRecords, (item) => item.warehouseDispatchId);
  const handoversByDispatchId = groupBy(handoverRecords, (handover) => handover.warehouseDispatchId);
  const dispatches: DispatchView[] = dispatchRecords
    .map((dispatch) => {
      const items = (dispatchItemsByDispatchId.get(dispatch.id) ?? []).slice().sort((a, b) => a.lineNumber - b.lineNumber);
      const explicitCode = dispatch.dispatchingWarehouse?.code;
      const itemCode = items.find((item) => item.sourceWarehouse)?.sourceWarehouse?.code;
      const pickJobCode = (() => {
        const pickItem = pickItemById.get(items[0]?.sourceWarehousePickJobItemId ?? '');
        return pickItem ? pickJobById.get(pickItem.warehousePickJobId)?.warehouseZone.code : undefined;
      })();
      const resolved = [explicitCode, itemCode, pickJobCode].find((code) => isWarehouseCode(code));
      return {
        dispatch,
        items,
        warehouseCode: (resolved as WarehouseCode | undefined) ?? null,
        handovers: handoversByDispatchId.get(dispatch.id) ?? [],
      };
    })
    .sort((a, b) => a.dispatch.warehouseDispatchNumber.localeCompare(b.dispatch.warehouseDispatchNumber));

  const dispatchById = new Map(dispatches.map((view) => [view.dispatch.id, view]));
  const handoversByDeliveryId = groupBy(handoverRecords, (handover) => handover.internalDeliveryId);
  const deliveries: DeliveryView[] = deliveryRecords
    .map((delivery) => {
      const handovers = (handoversByDeliveryId.get(delivery.id) ?? []).slice().sort((a, b) => a.sequence - b.sequence);
      const codes = new Set<WarehouseCode>();
      for (const handover of handovers) {
        const fromSending = handover.sendingWarehouse?.code;
        if (isWarehouseCode(fromSending)) codes.add(fromSending);
        const viaDispatch = dispatchById.get(handover.warehouseDispatchId ?? '')?.warehouseCode;
        if (viaDispatch) codes.add(viaDispatch);
        const viaPickJob = pickJobById.get(handover.warehousePickJobId ?? '')?.warehouseZone.code;
        if (isWarehouseCode(viaPickJob)) codes.add(viaPickJob);
      }
      return { delivery, handovers, warehouseCodes: [...codes] };
    })
    .sort((a, b) => a.delivery.internalDeliveryNumber.localeCompare(b.delivery.internalDeliveryNumber));

  return {
    storageLocations,
    warehouseSpaces,
    spaceById,
    spaceByCode,
    warehouseCodeBySpaceId,
    materialCategories,
    materialItems,
    materialItemById: new Map(materialItems.map((item) => [item.id, item])),
    categoryById: new Map(materialCategories.map((category) => [category.id, category])),
    balances: inventoryBalances,
    balancesBySpaceId,
    pickJobs,
    pickJobItemsBySpaceId,
    dispatches,
    deliveries,
    productionBatches,
    storageLocationByCode: new Map(storageLocations.map((location) => [location.code, location])),
  };
}

/** Singleton dataset, built once at module load from the bundled mock JSON. */
export const warehouseDataset: Warehouse3DDataset = buildDataset();
