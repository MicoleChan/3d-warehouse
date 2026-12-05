'use client';

import './warehouse3d.css';

import type { ReactElement } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Badge, LevelDetailDrawer } from './components/LevelDetailDrawer';
import { DispatchesTableView } from './components/DispatchesTableView';
import { HudOverlay } from './components/HudOverlay';
import { InventoryTableView } from './components/InventoryTableView';
import { PickJobDrawer } from './components/PickJobDrawer';
import { PickJobsTableView } from './components/PickJobsTableView';
import { SearchPalette } from './components/SearchPalette';
import { TopBar } from './components/TopBar';
import { warehouseDataset } from './domain/dataset';
import { WAREHOUSE_3D_FEATURE_FLAGS } from './domain/featureFlags';
import { formatQuantity, getLevelStock, planPickRoute, STOCK_STATUS_LABEL } from './domain/warehouseAnalytics';
import { getWarehouseLayout } from './domain/warehouseLayout';
import { activeWarehouseCode, useWarehouseState, useWarehouseStoreInstance, WarehouseStore, WarehouseStoreContext } from './domain/warehouseStore';
import type { HoverInfo } from './scene/threeWorld';
import { ThreeWorld } from './scene/threeWorld';

export interface Warehouse3DConsoleProps {
  className?: string;
}

function HoverTooltip({ hover }: { hover: HoverInfo }): ReactElement {
  const space = warehouseDataset.spaceById.get(hover.spaceId);
  const stock = getLevelStock(hover.spaceId);
  const material = stock.balances[0] ? warehouseDataset.materialItemById.get(stock.balances[0].materialItemId) : undefined;
  return (
    <div className="wh-tip glass" style={{ left: hover.clientX + 16, top: hover.clientY + 16 }}>
      <b className="mono">{space?.code}</b>
      {stock.quantity > 0 ? (
        <>
          <span>
            {material?.stockNumber} · {formatQuantity(stock.quantity)} {stock.unitOfMeasurement}
          </span>
          <Badge tone={stock.status === 'reserved' ? 'violet' : stock.status === 'low' ? 'warn' : 'info'}>{STOCK_STATUS_LABEL[stock.status]}</Badge>
        </>
      ) : (
        <span>{space?.spaceType === 'FLOOR_SPOT' ? 'Empty spot' : 'Empty level'}</span>
      )}
    </div>
  );
}

function ConsoleShell({ className }: Warehouse3DConsoleProps): ReactElement {
  const store = useWarehouseStoreInstance();
  const containerRef = useRef<HTMLDivElement>(null);
  const [world, setWorld] = useState<ThreeWorld | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [hover, setHover] = useState<HoverInfo | null>(null);

  const sceneTarget = useWarehouseState((state) => state.sceneTarget);
  const viewMode = useWarehouseState((state) => state.viewMode);
  const heatMode = useWarehouseState((state) => state.heatMode);
  const activeTool = useWarehouseState((state) => state.activeTool);
  const selectedSpaceId = useWarehouseState((state) => state.selectedSpaceId);
  const activePickJobId = useWarehouseState((state) => state.activePickJobId);
  const routeStrategy = useWarehouseState((state) => state.routeStrategy);
  const cameraCommand = useWarehouseState((state) => state.cameraCommand);
  const searchOpen = useWarehouseState((state) => state.searchOpen);
  const warehouseCode = activeWarehouseCode(sceneTarget);

  const routePlan = useMemo(() => {
    if (!warehouseCode || !activePickJobId) return null;
    const view = warehouseDataset.pickJobs.find((entry) => entry.job.id === activePickJobId);
    return view && view.warehouseCode === warehouseCode ? planPickRoute(getWarehouseLayout(warehouseCode), view) : null;
  }, [warehouseCode, activePickJobId]);

  const drawerKind: 'level' | 'pick' | null =
    viewMode !== 'scene' || !warehouseCode ? null : selectedSpaceId ? 'level' : activeTool === 'route' ? 'pick' : null;

  // ---- Three.js lifecycle (StrictMode safe: the cleanup disposes the world completely) -------
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    let instance: ThreeWorld;
    try {
      instance = new ThreeWorld(container, {
        onHover: setHover,
        onSelectLevel: (spaceId) => store.selectLevel(spaceId),
      });
    } catch (error) {
      setWebglError(error instanceof Error ? error.message : 'WebGL is not available');
      return undefined;
    }
    setWorld(instance);
    return () => {
      instance.dispose();
      setWorld(null);
      setHover(null);
    };
  }, [store]);

  // keep the focus point clear of the HUD panels
  useEffect(() => {
    if (!world) return undefined;
    let instant = true;
    const apply = () => {
      const wide = (containerRef.current?.clientWidth ?? 0) > 1100;
      world.setSafeArea(wide ? { l: 24, r: drawerKind ? 440 : 24, t: 76, b: 76 } : { l: 0, r: 0, t: 84, b: 0 }, instant);
    };
    apply();
    instant = false;
    window.addEventListener('resize', apply);
    return () => window.removeEventListener('resize', apply);
  }, [world, drawerKind]);

  useEffect(() => {
    world?.sync({ target: sceneTarget, heatMode, selectedSpaceId, routePlan, routeStrategy });
  }, [world, sceneTarget, heatMode, selectedSpaceId, routePlan, routeStrategy]);

  useEffect(() => {
    if (world && cameraCommand) world.runCommand(cameraCommand);
  }, [world, cameraCommand]);

  useEffect(() => {
    world?.setPaused(viewMode !== 'scene');
  }, [world, viewMode]);

  // global shortcuts
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        store.openSearch(!store.getState().searchOpen);
      } else if (event.key === '/' && !typing) {
        event.preventDefault();
        store.openSearch(true);
      } else if (event.key === 'Escape') {
        const state = store.getState();
        if (state.searchOpen) store.openSearch(false);
        else if (state.selectedSpaceId || state.activePickJobId || state.activeTool === 'route' || state.selectedDispatchId || state.selectedDeliveryId) {
          store.closeDrawer();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [store]);

  return (
    <div ref={containerRef} className={`wh3d-root${drawerKind ? ' has-drawer' : ''}${viewMode !== 'scene' ? ' is-table-view' : ''}${className ? ` ${className}` : ''}`} data-scene={sceneTarget} data-testid="warehouse-3d-console">
      <TopBar />
      {viewMode === 'scene' && <HudOverlay warehouseCode={warehouseCode} hideLegend={drawerKind !== null} />}
      {drawerKind === 'level' && selectedSpaceId && <LevelDetailDrawer spaceId={selectedSpaceId} />}
      {drawerKind === 'pick' && warehouseCode && (
        <PickJobDrawer warehouseCode={warehouseCode} activePickJobId={activePickJobId} routePlan={routePlan} routeStrategy={routeStrategy} onClose={() => store.closeDrawer()} />
      )}
      {viewMode === 'inventory' && <InventoryTableView warehouseCode={warehouseCode} />}
      {viewMode === 'pickJobs' && <PickJobsTableView warehouseCode={warehouseCode} />}
      {viewMode === 'dispatches' && <DispatchesTableView warehouseCode={warehouseCode} />}
      {viewMode === 'scene' && hover && !searchOpen && <HoverTooltip hover={hover} />}
      {webglError && (
        <div className="webgl-error glass" role="alert">
          <b>3D view unavailable</b>
          <span>{webglError}</span>
        </div>
      )}
      {WAREHOUSE_3D_FEATURE_FLAGS.enableLiveSimulation && <span className="sim-badge">Live simulation</span>}
      <SearchPalette />
    </div>
  );
}

/** Standalone, full-viewport 3D warehouse console for the four Mantis warehouses plus the Factory campus. */
export function Warehouse3DConsole(props: Warehouse3DConsoleProps): ReactElement {
  const [store] = useState(() => new WarehouseStore());
  return (
    <WarehouseStoreContext.Provider value={store}>
      <ConsoleShell {...props} />
    </WarehouseStoreContext.Provider>
  );
}
