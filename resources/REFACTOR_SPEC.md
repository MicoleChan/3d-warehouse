# 3D Warehouse Refactoring & Architecture Specification

This specification guides the complete refactoring of the `3d-warehouse` demo repository into a clean, TypeScript-first, feature-sliced module ready to be dropped into `cortex-astryx/src/features/mantis/` as a standalone 3D warehouse console feature.

---

## 1. Resource Reading Strategy (Start Here)

To minimize context usage, read files in this order:
1. `resources/REFACTOR_SPEC.md` (this file)
2. `resources/types/enums.ts`, `resources/types/value-objects.ts`, `resources/types/entities.ts` (exact Mantis domain models)
3. `resources/mock/README.md` (dataset index + runtime default-hydration snippet)
4. `resources/mock/warehouse-topology.json` (compact 4-warehouse spatial hierarchy: `W01`, `W02`, `W05`, `W06`)
5. `resources/warehouse-layout-summary.json` (structured 2D CAD floor-plan coordinates extracted from `resources/warehouse-layout.drawio`)
6. `resources/logistics-warehouse-refactor.md` (reference domain specification; consult specific sections as needed)

> **Do NOT load the full raw `resources/mock/warehouse.json` (1,550 rows) or raw XML `resources/warehouse-layout.drawio` into LLM context unless inspecting a single specific line.** Use `warehouse-topology.json` and `warehouse-layout-summary.json` for analysis, and import the JSON files directly in TypeScript code at runtime.

---

## 2. Target Architecture & Cortex-Astryx Alignment

### 2.1 Feature Directory Structure
Refactor `src/js/*` and `src/styles/*` into a self-contained feature module under `src/features/warehouse-3d/` (matching `cortex-astryx`'s `src/features/<feature>/` layout so it can later be moved directly into `cortex-astryx/src/features/mantis/warehouse-3d/`):

```text
src/
  App.tsx                                   # Thin Vite shell rendering <Warehouse3DConsole />
  main.tsx                                  # Vite mount entry
  index.css                                 # Minimal Tailwind/base entry
  features/
    warehouse-3d/
      index.ts                              # Public barrel exporting Warehouse3DConsole & types
      Warehouse3DConsole.tsx                # 'use client' standalone React entry component
      warehouse3d.css                       # Scoped light-glass console styles (.wh3d-root)
      domain/
        types.ts                            # Re-export/adapt Mantis types from resources/types (or local copy inside feature)
        featureFlags.ts                     # Centralized flags (agents/vehicles/AGV/sim disabled by default)
        dataset.ts                          # Hydrates resources/mock/*.json into typed Mantis structures
        warehouseLayout.ts                  # Converts warehouse-layout-summary.json + warehouse.json into 3D coordinates, bins & aisle graph
        warehouseStore.ts                   # Reactive state store (activeWarehouseCode, heatMode, activeTool, selectedBin, filters, pickJobs, dispatches)
        warehouseAnalytics.ts               # Stock fill, reservation utilization, pick-path TSP (nearest-neighbor + 2-opt)
      scene/
        threeWorld.ts                       # Three.js WebGLRenderer, scene, orthographic camera, raycasting, disposal
        cameraRig.ts                        # Orthographic pan/orbit/zoom/flyTo rig
        floorAndShell.ts                    # 4-warehouse floor plans, zones, walls, columns, functional areas, doors
        rackBuilder.ts                      # Instanced/grouped racks, AB double-sided racks (W06), shelf levels, bin hitboxes
        palletLoads.ts                      # Instanced pallet/stock meshes colored by stock fill or pick/reservation heat
        visualEffects.ts                    # Hover/selection beams, pick-path ribbons, pulse rings
        agents.ts                           # Picker/AGV/vehicle 3D geometry & path-following models (RETAINED, gated by featureFlags)
        factoryCampus.ts                    # Optional Factory 3D campus view
      components/
        TopBar.tsx                          # Brand, 4-warehouse switcher (W01/W02/W05/W06) + Factory toggle, view tabs, search trigger
        HudOverlay.tsx                      # KPI rail, live/operational feed, stock/heat legend, tool dock, camera controls
        SearchPalette.tsx                   # Cmd/Ctrl+K global search across bins, materials, pick jobs, tags, dispatches, batches
        BinDetailDrawer.tsx                 # Selected bin/rack detail drawer (real stock balances, lots, quality grades, reservations)
        PickJobDrawer.tsx                   # Stage 3 Pick Jobs (`PKJ-*`, `TAG-*`) + 3D pick-path optimizer & visualization
        DispatchDeliveryDrawer.tsx          # Stage 4/5 Warehouse Dispatches (`WD-*`) & Internal Deliveries (`IDV-*`)
        InventoryTableView.tsx              # Tabular inventory ledger view (filtered by warehouse, grade, reservation)
        PickJobsTableView.tsx               # Tabular pick jobs & tag items view
        DispatchesTableView.tsx             # Tabular dispatches & internal deliveries view
```

> **Colocation rule (anti-micro-file)**: Keep small helpers, sub-components, and internal types colocated inside the files above. Do NOT create `utils/`, `helpers/`, or single-function micro-files.

### 2.2 Standalone Styling & Scope Isolation
- **Keep the existing `3d-warehouse` visual aesthetic**: light sky/pale-blue glassmorphic HUD (`#eef3fb`, translucent frosted cards, crisp monospace codes, blue accent `#2f7cf6`), existing fonts (`@fontsource-variable/sofia-sans`, `@fontsource-variable/sofia-sans-condensed`, `@fontsource-variable/martian-mono`), and standalone full-viewport layout.
- **Do NOT use `@astryxdesign/core`** and **do NOT add a sidebar menu** — this module renders as an independent full-screen 3D console page even when embedded in `cortex-astryx`.
- **Scope all DOM & CSS**:
  - Replace `document.body.prepend(...)` / `document.body.classList` mounting with a React container `<div ref={containerRef} className="wh3d-root">`.
  - Prefix/scope CSS rules in `warehouse3d.css` under `.wh3d-root` so they never leak into a host Next.js app.
- **Next.js / React 19 Compatibility**:
  - Mark `Warehouse3DConsole.tsx` (and interactive component files) with `'use client';`.
  - Handle React 19 StrictMode double-mount cleanly: every `useEffect` initializing Three.js, `ResizeObserver`, `window` keydown listeners, or timers must return a thorough cleanup function calling `renderer.dispose()`, geometry/material/texture disposal, `cancelAnimationFrame`, and removing DOM canvases.

### 2.3 Coding Conventions (Cortex-Astryx Style)
- **Strict TypeScript**: Everything in `src/` must be `.ts` / `.tsx` passing `tsc --noEmit` with `strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`. Delete all legacy `src/js/**/*.js` files once migrated.
- **No meaningless abbreviations**: Rename cryptic identifiers from the original demo (`bi`, `si`, `W`, `f`, `r`, `o`, `a`, `d`, `appts`, `skus`) to clear domain names (`binIndex`, `materialItem`, `warehouseWorld`, `fillRatio`, `routeName`, `pickJob`, `dispatchOrder`, `deliveryTrip`, `warehouseSpace`, `inventoryBalance`).
- **Domain Identifier Naming**: Respect the 5-way Mantis boundary in UI labels and code:
  - **Code**: `materialCategory.code`, `storageLocation.code`, `warehouseSpace.code`
  - **Stock Code / Number**: `materialItem.stockCode`, `materialItem.stockNumber`
  - **Batch / Tag / Document Number**: `productionBatch.batchNumber`, `warehousePickJob.pickJobNumber`, `warehousePickJobItem.tagNumber`, `warehouseDispatch.warehouseDispatchNumber`, `internalDelivery.internalDeliveryNumber`, `inventoryLedgerBalance.lotNumber`
  - **ID**: UUID primary/foreign keys (`warehouseSpaceId`, `materialItemId`, `storageLocationId`).

---

## 3. Removals & Preserved Disabled Features

### 3.1 Features to DELETE Completely
1. **Startup Intro Splash & Camera Intro**:
   - Remove `<div class="intro" id="intro">...</div>` and the inline `<script>` in `index.html`.
   - Remove `doIntro`, `skipIntro`, `finishIntro`, `is-booting`, `.intro*` CSS, and `world.intro()` animation.
   - The application must boot directly into the interactive 3D warehouse view.
2. **STR / `i18n` Localization Framework**:
   - Delete `src/js/ui/strings.js` (`STR` dictionary) and `src/js/ui/i18n.js`.
   - Delete the `EN / RU` language toggle in the top bar and all `t(...)` / `tr(...)` / `S(en, ru)` wrappers.
   - Write all UI labels, tooltips, headings, empty states, and metrics **directly in clean, concise English**. (Real business data fields from mock JSON like Chinese/bilingual warehouse names or material descriptions can be displayed directly from the data, with English UI chrome.)

### 3.2 Features to KEEP in Code but DISABLE by Default
- **Pickers (people), AGVs, Vehicles, and Live Auto-Simulation**:
  - **DO NOT delete** the 3D geometry builders, path-following `Mover`, or simulation loop logic (e.g., `scene/agents.ts`).
  - Refactor them cleanly into TypeScript under `scene/agents.ts`, and gate all spawning, rendering, per-frame updates, and background simulation intervals behind a single centralized config object in `domain/featureFlags.ts`:
    ```ts
    export const WAREHOUSE_3D_FEATURE_FLAGS = {
      enablePickers: false,
      enableVehicles: false,
      enableAgv: false,
      enableLiveSimulation: false,
    } as const;
    ```
  - Make sure `PickJob` 3D path ribbons and bin highlighting work smoothly **even when `enablePickers` is `false`** (render the glowing 3D route ribbon and numbered stop pins directly on the aisle graph without requiring a picker character to exist).

---

## 4. Real 4-Warehouse 3D Scene & Business Data Integration

### 4.1 The 4 Physical Warehouses (`W01`, `W02`, `W05`, `W06`)
Replace the single fictional `NORVANE DC-02` layout in `layout.js` with the 4 real warehouses defined in `resources/warehouse-layout-summary.json` and `resources/mock/warehouse.json`:

1. **`W01` — Hazmat & Chemical Warehouse (`1號倉 · 危險倉`)**
   - Hierarchy: `W01 -> A00 -> R00..R07 -> SHELF_LEVEL` (79 spaces, 8 racks, 77 bins)
   - CAD layout (`1172×684`): Perimeter walls, entry door, R01–R07 racks (4–12 levels), 3 pallet zones (`R00`), return area.
   - Real stock in `inventory.json`: 4 ledger balances (chemicals/consumables), 1 pick job (`PKJ-260923-0006`).
2. **`W02` — GM 2F Raw Material & Tooling Warehouse (`GM二樓倉`)**
   - Hierarchy: `W02 -> A00 -> R00..R21 -> SHELF_LEVEL` (177 spaces, 22 racks, 175 bins)
   - CAD layout (`1172×576`): L-shaped perimeter walls, racks R01–R21 (6–10 levels), pallet zones (`R00`), receiving/dispatch area, return area, printer, electrical box, entrance.
   - Real stock in `inventory.json`: 15 ledger balances (metal wires, tooling), 2 pick jobs (`PKJ-260923-0005`, `PKJ-260923-0007`).
3. **`W05` — GM 5F Main Hardware & Accessories Warehouse (`GM五樓倉`)**
   - Hierarchy: `W05 -> A00 -> R00..R15 -> SHELF_LEVEL` (171 spaces, 16 racks, 169 bins)
   - CAD layout (`1172×830`): Racks R01–R14 (3–20 levels), return area, QA area, staff desk, entrance.
   - Real stock in `inventory.json`: 42 ledger balances (hinges, nose pads, temples, screws, lenses), 7 pick jobs (`PKJ-260923-0001`~`0004`, `0008`~`0010`).
4. **`W06` — GB 6F Comprehensive Warehouse (`GB六樓 · 61區~65區`)**
   - Hierarchy: `W06 -> Z01..Z05 / Z0 -> AISLE -> RACK -> SHELF_LEVEL` (1,123 spaces, 128 racks, 1,091 bins)
   - CAD layout (`3830×1208`):
     - 5 main zones: `W06.Z01` (Zone 61), `W06.Z02` (Zone 62), `W06.Z03` (Zone 63), `W06.Z04` (Zone 64, featuring AB double-sided racks `A1/B1`..`A11/B11`), `W06.Z05` (Zone 65).
     - Functional areas: front/back stairs, QA, staff desks, receiving/dispatch area, defective return area (`壞品退倉區`), pallet zones, computer station, columns, corridors, and aisle labels.

### 4.2 CAD-to-3D Coordinate Mapping
- Build a clean coordinate converter in `domain/warehouseLayout.ts` that maps each warehouse's draw.io `shell` bounds (`x, y, width, height` in px) into centered 3D meter coordinates (`x` east-west, `z` north-south, `y` vertical shelf height).
- Generate:
  - **Floor & Zone decals**: Crisp canvas texture showing zone boundaries (`W06.Z01`–`Z05`), aisle labels, functional areas (QA, Receiving/Dispatch, Return, Defective Return, Pallet Zones, Staff Desk, Doors/Stairs).
  - **Architectural elements**: Perimeter walls, structural columns, doorways/gates, stair cores.
  - **Racks & Shelf Bins**: Match CAD rack blocks to `WarehouseSpace` rack/shelf records by `rackCode` (e.g., `R01` -> `W05.A00.R01.*`, and in `W06` within each zone). When `levels` > 1, stack shelf levels vertically up to the real `SHELF_LEVEL` count; for `W06.Z04` AB double-sided racks, distinguish side A (blue accent strip) and side B (dark slate accent strip).
  - **Navigation Graph**: Build an aisle walkway graph connecting doors/receiving areas, corridors, and rack fronts per warehouse so pick-path optimization computes real walkable distances inside each warehouse.
- Switching between `W01`, `W02`, `W05`, `W06` (and `Factory` campus view) should smoothly rebuild/toggle the active warehouse scene and fit the orthographic camera to the building bounds.

### 4.3 Real Operational Views & Interactive Tools
1. **Top Bar & KPI Rail (`TopBar.tsx`, `HudOverlay.tsx`)**:
   - Warehouse selector pills: `W01 Hazmat`, `W02 GM-2F`, `W05 GM-5F`, `W06 GB-6F`, plus `Factory` 3D campus button.
   - View mode tabs: `3D Scene`, `Inventory`, `Pick Jobs`, `Dispatches & Logistics`.
   - KPI Rail for the active warehouse (or global):
     - Storage utilization / active bins with stock
     - Total on-hand vs. reserved vs. available quantities
     - Active Pick Jobs (`PKJ-*`) & item status breakdown (`PLANNED`, `PICKED`, `DISPATCH_VERIFIED`, `DISPATCHED`)
     - Dispatches (`INTEGRATED` vs. `ZONE_DIRECT`) & Internal Deliveries (`IDV-*`)
     - Operational event feed derived from real pick jobs, dispatches, and deliveries.
2. **Coloring Modes (Legend Switch)**:
   - `Stock Level`: Color occupied bins by available vs. reserved ratio (`empty` / `low` / `healthy` / `reserved`).
   - `Pick Activity`: Highlight bins targeted by active `WarehousePickJobItem` records in the current warehouse.
3. **Bin / Rack Inspector (`BinDetailDrawer.tsx`)**:
   - Clicking or hovering any 3D rack/bin shows real `WarehouseSpace` metadata (`code`, `fullPath`, `spaceType`), all `InventoryLedgerBalance` rows stored there (`stockNumber`, `stockCode`, `lotNumber`, `qualityGrade`, `quantity`, `reservedQuantity`, `availableQuantity`, `unitOfMeasurement`), and any linked `WarehousePickJobItem` (`tagNumber`, `pickItemStatus`, `productionBatch.batchNumber`).
4. **Pick Job & 3D Pick-Path Visualizer (`PickJobDrawer.tsx`)**:
   - Select any `WarehousePickJob` (`PKJ-*`) for the current warehouse (or click a job to auto-switch to its warehouse).
   - List its `WarehousePickJobItem` lines (`tagNumber` like `TAG-260923-0001`, `materialItem.stockNumber`, `plannedQuantity` / `pickedQuantity`, `actualWarehouseSpace`, `receivingStorageLocation`).
   - Compare sheet-order route vs. 2-opt optimized aisle route, highlight all stop bins in 3D, and render the glowing 3D route ribbon.
5. **Dispatches & Internal Deliveries (`DispatchDeliveryDrawer.tsx` & `DispatchesTableView.tsx`)**:
   - Display `WarehouseDispatch` (`WD-*`, `INTEGRATED` vs `ZONE_DIRECT`, sending warehouse -> target shop floor `SF-23xx`) and `InternalDelivery` (`IDV-*`, `POINT_TO_POINT`, `SINGLE_PICKUP_MULTI_DELIVERY`, `MULTI_PICKUP_UNIFIED_DELIVERY` with `pickupSequence` / `deliverySequence`).
6. **Global Search (`SearchPalette.tsx`, `Cmd/Ctrl+K` or `/`)**:
   - Search across `WarehouseSpace.code`, `MaterialItem.stockNumber` / `stockCode`, `lotNumber`, `WarehousePickJob.pickJobNumber`, `tagNumber`, `WarehouseDispatch.warehouseDispatchNumber`, `InternalDelivery.internalDeliveryNumber`, and `ProductionBatch.batchNumber`. Selecting a bin/item switches to its warehouse and flies the 3D camera straight to the rack/bin.

---

## 5. Verification Checklist

Before concluding work, verify all of the following:
1. `pnpm exec tsc --noEmit` passes with zero errors.
2. `pnpm build` succeeds cleanly.
3. Start `pnpm dev` and verify in a real headless/browser session (zero uncaught console/page errors):
   - App opens directly into the 3D warehouse without any intro splash screen.
   - Zero i18n/Russian strings or language toggle buttons exist; all UI chrome is pure English.
   - Switching between `W01`, `W02`, `W05`, `W06`, and `Factory` renders the distinct floor plans, racks, and zones cleanly.
   - Clicking a stocked bin (e.g., in `W05` or `W02`) opens real inventory & lot details; opening a `PKJ-*` job draws the 3D pick path.
   - `WAREHOUSE_3D_FEATURE_FLAGS` keeps pickers/vehicles/AGV/live-sim disabled by default while their TypeScript code compiles cleanly.
