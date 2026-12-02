# Mock Dataset Index & Context-Saving Guide

This directory contains pruned, self-contained mock datasets extracted from `cortex-astryx/src/features/mantis/shared/mock/` for the 4 physical warehouses (`W01`, `W02`, `W05`, `W06`) and their core 3D warehousing workflows.

> [!IMPORTANT]
> **Context-Saving Reading Guide for AI Agents**
> - To understand the 4-warehouse spatial hierarchy (`WAREHOUSE -> ZONE -> AISLE -> RACK -> SHELF_LEVEL`), read **`warehouse-topology.json`** first instead of loading the entire `warehouse.json` (1,550 space rows).
> - To understand the physical 2D CAD floor-plan coordinates for 3D scene construction, read **`../warehouse-layout-summary.json`** first instead of parsing the raw XML in `../warehouse-layout.drawio`.

---

## 1. File Inventory

| File | Records / Summary | Purpose |
| :--- | :--- | :--- |
| `warehouse-topology.json` | 4 warehouses (`W01`, `W02`, `W05`, `W06`) summarized down to `RACK` level (`shelfCount`, `binCount`, `sampleBinCodes`) | Fast agent comprehension of warehouse structure |
| `warehouse.json` | 19 `INTERNAL` `storageLocations`, 1,550 `warehouseSpaces` (`W01`/`W02`/`W05`/`W06` only), 27 `materialItemWarehouseSpaceAssignments` | Runtime master data for spatial tree & bin lookup |
| `stock-catalog.json` | 30 referenced `materialCategories`, 45 `materialItems`, 2 `customMadeFormulations` + 2 items | Material codes, names, UoM, inspection policies |
| `inventory.json` | 61 `inventoryLedgerBalances`, 6 `wipInventories`, 6 `wipInventoryComponents` | Real-time bin stock levels, lot numbers, quality grades, reserved quantities |
| `warehouse-pick-jobs.json` | 10 `warehousePickJobs`, 44 `warehousePickJobItems` (`TAG-*` barcodes, suggested/actual bin spaces) | Stage 3 pick jobs & 3D pick-path routing |
| `warehouse-dispatches.json` | 11 `warehouseDispatches` (`INTEGRATED` & `ZONE_DIRECT`), 42 `warehouseDispatchItems` | Stage 4 outbound dispatches to shop floors |
| `internal-deliveries.json` | 13 `internalDeliveries`, 22 `internalDeliveryHandovers` (`POINT_TO_POINT`, `SINGLE_PICKUP_MULTI_DELIVERY`, `MULTI_PICKUP_UNIFIED_DELIVERY`) | Stage 5 factory logistics trips & handovers |
| `production-batch.json` | 11 `productionBatches`, 29 `productionBatchSkuItems`, 32 `productionBatchSchedules` | Production batch context & shop floor schedules |

---

## 2. Hydrating `warehouse.json` Defaults at Runtime

To minimize file size and token overhead, `warehouse.json` omits constant audit/default fields (`tenantId`, `createdBy`, `createdAt`, `isEffective`, `storageLocationId`) from individual array elements and stores them in `$metadata.defaults`.

When loading `warehouse.json` into TypeScript types from `../types/entities.ts`, hydrate each record with a small helper:

```ts
import warehouseJson from '../../resources/mock/warehouse.json';
import type { StorageLocation, WarehouseSpace, MaterialItemWarehouseSpaceAssignment } from '../../resources/types';

const defaults = warehouseJson.$metadata.defaults;

export const storageLocations: StorageLocation[] = warehouseJson.storageLocations.map((loc) => ({
  tenantId: defaults.tenantId,
  createdBy: defaults.createdBy,
  createdAt: defaults.createdAt,
  ...loc,
})) as StorageLocation[];

export const warehouseSpaces: WarehouseSpace[] = warehouseJson.warehouseSpaces.map((space) => ({
  tenantId: defaults.tenantId,
  createdBy: defaults.createdBy,
  createdAt: defaults.createdAt,
  isEffective: defaults.isEffective,
  storageLocationId: defaults.storageLocationId,
  ...space,
})) as WarehouseSpace[];

export const materialSpaceAssignments: MaterialItemWarehouseSpaceAssignment[] =
  warehouseJson.materialItemWarehouseSpaceAssignments.map((assignment) => ({
    tenantId: defaults.tenantId,
    createdBy: defaults.createdBy,
    createdAt: defaults.createdAt,
    ...assignment,
  })) as MaterialItemWarehouseSpaceAssignment[];
```

---

## 3. Foreign-Key Relationships Across Mock Files

- `inventoryLedgerBalances[].storageLocationId` -> `storageLocations[].id` (`WH-MAIN`)
- `inventoryLedgerBalances[].warehouseRootSpaceId` -> `warehouseSpaces[].id` (`W01` / `W02` / `W05` / `W06`)
- `inventoryLedgerBalances[].warehouseSpaceId` -> `warehouseSpaces[].id` (leaf `SHELF_LEVEL` bin)
- `inventoryLedgerBalances[].materialItemId` -> `stock-catalog.json#materialItems[].id`
- `warehousePickJobs[].warehouseZone.id` -> `warehouseSpaces[].id` (`W01` / `W02` / `W05` / `W06`)
- `warehousePickJobItems[].suggestedWarehouseSpace.id` / `actualWarehouseSpace.id` -> `warehouseSpaces[].id`
- `warehousePickJobItems[].materialItem.id` -> `stock-catalog.json#materialItems[].id`
- `warehouseDispatches[].sendingStorageLocation.id` / `receivingStorageLocation.id` -> `storageLocations[].id`
- `warehouseDispatchItems[].sourceWarehousePickJobItemId` -> `warehousePickJobItems[].id`
- `internalDeliveryHandovers[].warehouseDispatchId` / `warehousePickJobId` -> `warehouseDispatches[].id` / `warehousePickJobs[].id`
