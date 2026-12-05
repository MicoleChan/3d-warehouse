import { createContext, useContext, useSyncExternalStore } from 'react';
import type { ActiveTool, HeatMode, QualityGrade, SceneTarget, ViewMode, WarehouseCode } from './types';
import { warehouseDataset } from './dataset';
import type { SearchEntry } from './warehouseAnalytics';

export type RouteStrategy = 'sheet' | 'optimized';

export interface InventoryFilters {
  query: string;
  grade: QualityGrade | 'ALL';
  onlyReserved: boolean;
}

export type CameraCommand =
  | { seq: number; kind: 'home' }
  | { seq: number; kind: 'level'; spaceId: string }
  | { seq: number; kind: 'route' }
  | { seq: number; kind: 'zoom'; factor: number }
  | { seq: number; kind: 'snapRotate'; step: -1 | 1 | 2 };

type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;

export interface WarehouseState {
  /** Active scene: one of the four warehouses or the Factory campus. */
  sceneTarget: SceneTarget;
  viewMode: ViewMode;
  heatMode: HeatMode;
  activeTool: ActiveTool;
  selectedSpaceId: string | null;
  activePickJobId: string | null;
  routeStrategy: RouteStrategy;
  selectedDispatchId: string | null;
  selectedDeliveryId: string | null;
  searchOpen: boolean;
  filters: InventoryFilters;
  cameraCommand: CameraCommand | null;
}

const initialState: WarehouseState = {
  sceneTarget: 'FACTORY',
  viewMode: 'scene',
  heatMode: 'stock',
  activeTool: 'inspect',
  selectedSpaceId: null,
  activePickJobId: null,
  routeStrategy: 'optimized',
  selectedDispatchId: null,
  selectedDeliveryId: null,
  searchOpen: false,
  filters: { query: '', grade: 'ALL', onlyReserved: false },
  cameraCommand: null,
};

type Listener = () => void;

/** Reactive store (one per console instance, so multiple embeds and StrictMode remounts stay isolated). */
export class WarehouseStore {
  private state: WarehouseState = initialState;
  private listeners = new Set<Listener>();
  private commandSeq = 0;

  getState = (): WarehouseState => this.state;

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  setState(patch: Partial<WarehouseState>) {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }

  private command(command: DistributiveOmit<CameraCommand, 'seq'>) {
    this.commandSeq += 1;
    this.setState({ cameraCommand: { ...command, seq: this.commandSeq } });
  }

  // ---- actions -------------------------------------------------------------------------------
  setSceneTarget(target: SceneTarget) {
    if (target === this.state.sceneTarget) return;
    this.setState({ sceneTarget: target, selectedSpaceId: null, activePickJobId: null });
    this.command({ kind: 'home' });
  }
  setViewMode(viewMode: ViewMode) {
    this.setState({ viewMode });
  }
  setHeatMode(heatMode: HeatMode) {
    this.setState({ heatMode });
  }
  setTool(activeTool: ActiveTool) {
    this.setState({
      activeTool,
      ...(activeTool === 'inspect' ? { activePickJobId: null } : { selectedSpaceId: null }),
    });
  }
  setRouteStrategy(routeStrategy: RouteStrategy) {
    this.setState({ routeStrategy });
  }
  setFilters(patch: Partial<InventoryFilters>) {
    this.setState({ filters: { ...this.state.filters, ...patch } });
  }
  openSearch(open: boolean) {
    this.setState({ searchOpen: open });
  }
  selectLevel(spaceId: string | null, options: { fly?: boolean } = {}) {
    if (spaceId) {
      const code = warehouseDataset.warehouseCodeBySpaceId.get(spaceId);
      const target = code && code !== this.state.sceneTarget ? code : this.state.sceneTarget;
      const switching = target !== this.state.sceneTarget;
      this.setState({
        selectedSpaceId: spaceId,
        activePickJobId: null,
        activeTool: 'inspect',
        selectedDispatchId: null,
        selectedDeliveryId: null,
        sceneTarget: target,
        viewMode: 'scene',
      });
      if (options.fly) {
        // let the scene rebuild first when the warehouse changes
        this.command({ kind: 'level', spaceId });
      } else if (switching) this.command({ kind: 'home' });
    } else {
      this.setState({ selectedSpaceId: null });
    }
  }
  focusLevel(spaceId: string) {
    this.command({ kind: 'level', spaceId });
  }
  closeDrawer() {
    this.setState({
      selectedSpaceId: null,
      activePickJobId: null,
      activeTool: 'inspect',
      selectedDispatchId: null,
      selectedDeliveryId: null,
    });
  }
  openPickJob(pickJobId: string | null, options: { switchToScene?: boolean } = {}) {
    if (!pickJobId) {
      this.setState({ activePickJobId: null });
      return;
    }
    const view = warehouseDataset.pickJobs.find((entry) => entry.job.id === pickJobId);
    if (!view) return;
    const switching = view.warehouseCode !== this.state.sceneTarget;
    this.setState({
      activePickJobId: pickJobId,
      activeTool: 'route',
      sceneTarget: view.warehouseCode,
      viewMode: options.switchToScene === false ? this.state.viewMode : 'scene',
      selectedSpaceId: null,
    });
    this.command({ kind: switching ? 'home' : 'route' });
  }
  openDispatch(dispatchId: string | null) {
    this.setState({ selectedDispatchId: dispatchId, selectedDeliveryId: null });
  }
  openDelivery(deliveryId: string | null) {
    this.setState({ selectedDeliveryId: deliveryId, selectedDispatchId: null });
  }
  /** Resolves a global-search selection into the right warehouse, view and camera target. */
  applySearchEntry(entry: SearchEntry) {
    this.setState({ searchOpen: false });
    if (entry.kind === 'pickJob' || entry.kind === 'batch' || (entry.kind === 'tag' && entry.pickJobId)) {
      if (entry.pickJobId) {
        this.openPickJob(entry.pickJobId);
        if (entry.kind === 'tag' && entry.spaceId) this.setState({ selectedSpaceId: entry.spaceId });
        return;
      }
    }
    if (entry.kind === 'dispatch') {
      this.setState({ viewMode: 'dispatches', selectedDispatchId: entry.dispatchId ?? null, selectedDeliveryId: null });
      if (entry.warehouseCode) this.setState({ sceneTarget: entry.warehouseCode });
      return;
    }
    if (entry.kind === 'delivery') {
      this.setState({ viewMode: 'dispatches', selectedDeliveryId: entry.deliveryId ?? null, selectedDispatchId: null });
      return;
    }
    if (entry.spaceId) {
      this.selectLevel(entry.spaceId, { fly: true });
      return;
    }
    this.setState({ viewMode: 'inventory', filters: { ...this.state.filters, query: entry.title } });
  }
  requestHome() {
    this.command({ kind: 'home' });
  }
  requestRoute() {
    this.command({ kind: 'route' });
  }
  requestZoom(factor: number) {
    this.command({ kind: 'zoom', factor });
  }
  requestSnapRotate(step: -1 | 1 | 2) {
    this.command({ kind: 'snapRotate', step });
  }
}

export const WarehouseStoreContext = createContext<WarehouseStore | null>(null);

export function useWarehouseStoreInstance(): WarehouseStore {
  const store = useContext(WarehouseStoreContext);
  if (!store) throw new Error('useWarehouseStoreInstance must be used inside <Warehouse3DConsole />');
  return store;
}

export function useWarehouseState<T>(selector: (state: WarehouseState) => T): T {
  const store = useWarehouseStoreInstance();
  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.getState()),
    () => selector(store.getState()),
  );
}

export const activeWarehouseCode = (target: SceneTarget): WarehouseCode | null => (target === 'FACTORY' ? null : target);
