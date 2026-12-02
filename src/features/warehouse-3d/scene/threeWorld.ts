'use client';

import * as THREE from 'three';
import { warehouseDataset } from '../domain/dataset';
import { WAREHOUSE_3D_FEATURE_FLAGS } from '../domain/featureFlags';
import type { HeatMode, SceneTarget } from '../domain/types';
import type { PickRoutePlan } from '../domain/warehouseAnalytics';
import type { RouteStrategy } from '../domain/warehouseStore';
import type { CameraCommand } from '../domain/warehouseStore';
import { getWarehouseLayout } from '../domain/warehouseLayout';
import type { BinSlot, WarehouseLayout } from '../domain/warehouseLayout';
import { WarehouseAgents } from './agents';
import { CameraRig } from './cameraRig';
import { buildFactory, CAMPUS_SPOTS } from './factoryCampus';
import { buildFloorAndShell } from './floorAndShell';
import { PalletLoads } from './palletLoads';
import { buildRacks, disposeObject } from './rackBuilder';
import { Ribbon, VisualEffects } from './visualEffects';

export interface HoverInfo {
  spaceId: string;
  clientX: number;
  clientY: number;
}
export interface WorldCallbacks {
  onHover(info: HoverInfo | null): void;
  onSelectBin(spaceId: string | null): void;
}
export interface WorldSyncState {
  target: SceneTarget;
  heatMode: HeatMode;
  selectedSpaceId: string | null;
  routePlan: PickRoutePlan | null;
  routeStrategy: RouteStrategy;
}
export interface SafeArea {
  l: number;
  r: number;
  t: number;
  b: number;
}

interface ActiveWarehouseScene {
  layout: WarehouseLayout;
  group: THREE.Group;
  loads: PalletLoads;
  agents: WarehouseAgents;
}
type FactoryScene = ReturnType<typeof buildFactory>;

const HOME_AZIMUTH = 0.52;
const HOME_ELEVATION = 0.62;

/** Distance along a ray to an axis-aligned box, or null. */
function rayBoxDistance(origin: THREE.Vector3, direction: THREE.Vector3, min: THREE.Vector3, max: THREE.Vector3): number | null {
  let near = -Infinity;
  let far = Infinity;
  const o = [origin.x, origin.y, origin.z];
  const d = [direction.x, direction.y, direction.z];
  const lo = [min.x, min.y, min.z];
  const hi = [max.x, max.y, max.z];
  for (let axis = 0; axis < 3; axis++) {
    if (Math.abs(d[axis]) < 1e-9) {
      if (o[axis] < lo[axis] || o[axis] > hi[axis]) return null;
      continue;
    }
    let a = (lo[axis] - o[axis]) / d[axis];
    let b = (hi[axis] - o[axis]) / d[axis];
    if (a > b) [a, b] = [b, a];
    near = Math.max(near, a);
    far = Math.min(far, b);
    if (near > far) return null;
  }
  return near;
}

/**
 * Owns the WebGL renderer, scene, orthographic camera rig, picking and the render loop.
 * `dispose()` tears down everything it created (listeners, observers, RAF, geometries, textures, GL context).
 */
export class ThreeWorld {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 700);
  private readonly rig: CameraRig;
  private readonly effects: VisualEffects;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly resizeObserver: ResizeObserver;
  private readonly abort = new AbortController();
  private readonly raycaster = new THREE.Raycaster();

  private warehouse: ActiveWarehouseScene | null = null;
  private factory: FactoryScene | null = null;
  private target: SceneTarget | null = null;
  private heatMode: HeatMode = 'stock';
  private selectedSpaceId: string | null = null;
  private routePlan: PickRoutePlan | null = null;
  private routeStrategy: RouteStrategy = 'optimized';
  private hoveredSpaceId: string | null = null;
  private hoverRequest: { x: number; y: number } | null = null;
  private frameHandle = 0;
  private lastTime = performance.now();
  private disposed = false;
  private paused = false;
  private ready = false;
  private pendingSync: WorldSyncState | null = null;
  private pixelRatio: number;
  private frameTimeAccumulator = 0;
  private frameCount = 0;

  constructor(
    private readonly container: HTMLElement,
    private readonly callbacks: WorldCallbacks,
  ) {
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance', stencil: false });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    const width = container.clientWidth || 1;
    const height = container.clientHeight || 1;
    this.renderer.setSize(width, height);
    this.renderer.domElement.className = 'wh3d-canvas';
    container.appendChild(this.renderer.domElement);

    this.rig = new CameraRig(this.camera, this.renderer.domElement, { minZoom: 0.22, maxZoom: 9 });
    this.rig.setSize(width, height);

    const hemisphere = new THREE.HemisphereLight('#ffffff', '#c3d1ec', 1.75);
    this.keyLight = new THREE.DirectionalLight('#fffaf2', 1.5);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.bias = -0.0006;
    this.keyLight.shadow.normalBias = 0.04;
    this.keyLight.shadow.radius = 4;
    const rim = new THREE.DirectionalLight('#cfe0ff', 0.3);
    rim.position.set(60, 40, -70);
    this.scene.add(hemisphere, this.keyLight, this.keyLight.target, rim);
    this.effects = new VisualEffects(this.scene);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.bindPointerEvents();

    // Canvas text (floor decals, rack labels) needs the web fonts loaded before it is painted.
    const fontsReady = typeof document.fonts?.load === 'function'
      ? Promise.all(['700 20px "Sofia Sans Variable"', '800 20px "Sofia Sans Condensed Variable"', '700 20px "Martian Mono Variable"'].map((font) => document.fonts.load(font))).catch(() => undefined)
      : Promise.resolve();
    void fontsReady.then(() => {
      if (this.disposed) return;
      this.ready = true;
      if (this.pendingSync) this.sync(this.pendingSync);
    });
    this.frameHandle = requestAnimationFrame(this.frame);
  }

  // ---- public API ------------------------------------------------------------------------------
  /** Skips updates and rendering while the 3D view is hidden behind a table view. */
  setPaused(paused: boolean): void {
    this.paused = paused;
    this.lastTime = performance.now();
  }

  setSafeArea(safe: Partial<SafeArea>, instant = false): void {
    this.rig.setSafeArea(safe, instant);
  }

  /** Diff-based state sync: rebuilds the scene only when the target changes. */
  sync(next: WorldSyncState): void {
    if (this.disposed) return;
    if (!this.ready) {
      this.pendingSync = next;
      return;
    }
    this.pendingSync = null;
    if (next.target !== this.target) this.setTarget(next.target);
    if (next.heatMode !== this.heatMode || !this.warehouse) {
      this.heatMode = next.heatMode;
      this.warehouse?.loads.setHeatMode(next.heatMode);
    }
    const routeChanged = next.routePlan !== this.routePlan || next.routeStrategy !== this.routeStrategy;
    this.routePlan = next.routePlan;
    this.routeStrategy = next.routeStrategy;
    if (routeChanged) this.applyRoute();
    this.selectedSpaceId = next.selectedSpaceId;
    this.applySelection();
  }

  runCommand(command: CameraCommand): void {
    if (this.disposed || !this.ready) return;
    switch (command.kind) {
      case 'home':
        void this.rig.flyTo(this.homeGoal(), 0.9);
        break;
      case 'bin': {
        const bin = this.warehouse?.layout.binBySpaceId.get(command.spaceId);
        if (bin) {
          void this.rig.flyTo({ x: bin.cx, z: bin.cz, zoom: 3.4, el: 0.74 }, 1.2);
          this.effects.pulse(bin.cx, bin.cz, { size: 4, repeat: 2 });
        }
        break;
      }
      case 'route':
        this.fitRoute();
        break;
      case 'zoom':
        this.rig.zoomBy(command.factor);
        break;
      case 'rotate':
        this.rig.rotate(command.delta);
        break;
      case 'spot': {
        const spot = CAMPUS_SPOTS[command.name];
        if (spot && this.factory) {
          const points: THREE.Vector3[] = [];
          const [x0, z0, x1, z1, height] = spot.box;
          for (const x of [x0, x1]) for (const z of [z0, z1]) for (const y of [0, height]) points.push(new THREE.Vector3(x, y, z));
          void this.rig.flyTo(this.rig.fit(points, { az: spot.az, el: spot.el, pad: spot.pad, maxZoom: 4.5 }), 1.3);
        }
        break;
      }
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frameHandle);
    this.resizeObserver.disconnect();
    this.abort.abort();
    this.rig.dispose();
    this.callbacks.onHover(null);
    this.disposeWarehouse();
    this.factory?.dispose();
    this.factory = null;
    this.effects.dispose();
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  // ---- scene management -------------------------------------------------------------------------
  private setTarget(target: SceneTarget): void {
    this.target = target;
    this.effects.setHover(null);
    this.effects.select(null);
    this.effects.clearRibbons();
    this.effects.clearStops();
    this.hoveredSpaceId = null;
    this.callbacks.onHover(null);
    this.disposeWarehouse();
    if (target === 'FACTORY') {
      if (!this.factory) {
        this.factory = buildFactory({ anisotropy: Math.min(8, this.renderer.capabilities.getMaxAnisotropy()) });
        this.scene.add(this.factory.group);
      }
      this.factory.group.visible = true;
      this.rig.limits = { x0: -70, x1: 70, z0: -60, z1: 70 };
      this.configureShadows(60, 0, 0);
    } else {
      if (this.factory) this.factory.group.visible = false;
      this.warehouse = this.buildWarehouse(getWarehouseLayout(target));
      const { floor } = this.warehouse.layout;
      this.rig.limits = { x0: floor.cx - floor.width / 2 - 10, x1: floor.cx + floor.width / 2 + 10, z0: floor.cz - floor.depth / 2 - 10, z1: floor.cz + floor.depth / 2 + 10 };
      this.configureShadows(Math.max(floor.width, floor.depth) * 0.62, floor.cx, floor.cz);
      this.warehouse.loads.setHeatMode(this.heatMode);
    }
    this.renderer.shadowMap.needsUpdate = true;
    void this.rig.flyTo(this.homeGoal(), 0);
  }

  private buildWarehouse(layout: WarehouseLayout): ActiveWarehouseScene {
    const group = new THREE.Group();
    group.name = `warehouse-${layout.code}`;
    group.add(buildFloorAndShell(layout, { anisotropy: Math.min(8, this.renderer.capabilities.getMaxAnisotropy()) }).group);
    group.add(buildRacks(layout).group);
    const loads = new PalletLoads(layout);
    group.add(loads.group);
    this.scene.add(group);
    const agents = new WarehouseAgents(group, layout, WAREHOUSE_3D_FEATURE_FLAGS);
    agents.spawn();
    return { layout, group, loads, agents };
  }

  private disposeWarehouse(): void {
    if (!this.warehouse) return;
    this.warehouse.agents.dispose();
    disposeObject(this.warehouse.group);
    this.warehouse = null;
  }

  private configureShadows(half: number, cx: number, cz: number): void {
    const light = this.keyLight;
    light.position.set(cx - half * 0.6, half * 1.5, cz + half);
    light.target.position.set(cx, 0, cz);
    const camera = light.shadow.camera;
    camera.left = -half;
    camera.right = half;
    camera.top = half;
    camera.bottom = -half;
    camera.near = 5;
    camera.far = half * 6;
    camera.updateProjectionMatrix();
    light.target.updateMatrixWorld();
  }

  private homeGoal() {
    const points: THREE.Vector3[] = [];
    if (this.target === 'FACTORY' && this.factory) {
      return this.rig.fit(this.factory.homePts, { az: HOME_AZIMUTH, el: HOME_ELEVATION, pad: 1.12 });
    }
    const floor = this.warehouse?.layout.floor;
    if (floor) {
      for (const x of [floor.cx - floor.width / 2, floor.cx + floor.width / 2]) {
        for (const z of [floor.cz - floor.depth / 2, floor.cz + floor.depth / 2]) {
          for (const y of [0, 7]) points.push(new THREE.Vector3(x, y, z));
        }
      }
    } else points.push(new THREE.Vector3(-20, 0, -20), new THREE.Vector3(20, 0, 20));
    return this.rig.fit(points, { az: HOME_AZIMUTH, el: HOME_ELEVATION, pad: 1.0 });
  }

  private fitRoute(): void {
    if (!this.routePlan) return;
    const variant = this.routePlan[this.routeStrategy];
    const points = variant.path.flatMap((point) => [new THREE.Vector3(point.x, 0, point.z), new THREE.Vector3(point.x, 4, point.z)]);
    if (points.length) void this.rig.flyTo(this.rig.fit(points, { pad: 1.35, maxZoom: 4.2 }), 1.2);
  }

  private applyRoute(): void {
    this.effects.clearRibbons();
    this.effects.clearStops();
    const warehouse = this.warehouse;
    const plan = this.routePlan;
    if (!warehouse || !plan) {
      warehouse?.loads.setHighlight(null);
      return;
    }
    const chosen = plan[this.routeStrategy];
    const other = this.routeStrategy === 'optimized' ? plan.sheet : plan.optimized;
    if (this.routeStrategy === 'optimized' && other.length - chosen.length > 0.5) {
      this.effects.addRibbon(new Ribbon(other.path, { color: '#94a3b8', width: 0.28, dash: true, opacity: 0.8, speed: 2, y: 0.06 }), false);
    }
    this.effects.addRibbon(new Ribbon(chosen.path, { color: this.routeStrategy === 'optimized' ? '#2f7cf6' : '#f59e0b', width: 0.45, y: 0.1 }));
    const markers = chosen.order.map((stopIndex, visitIndex) => {
      const stop = plan.stops[stopIndex];
      return { x: stop.bin.cx, z: stop.bin.cz, y: stop.bin.y0 + stop.bin.height, label: String(visitIndex + 1), color: '#2f7cf6' };
    });
    this.effects.setStops(markers);
    warehouse.loads.setHighlight(new Set(plan.stops.map((stop) => stop.bin.spaceId)));
    this.fitRoute();
  }

  private applySelection(): void {
    const bin = this.selectedSpaceId ? this.warehouse?.layout.binBySpaceId.get(this.selectedSpaceId) ?? null : null;
    this.effects.select(bin, true);
  }

  // ---- picking ---------------------------------------------------------------------------------
  private pickBin(clientX: number, clientY: number): BinSlot | null {
    const warehouse = this.warehouse;
    if (!warehouse) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.raycaster.setFromCamera(new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1), this.camera);
    const { origin, direction } = this.raycaster.ray;
    const min = new THREE.Vector3();
    const max = new THREE.Vector3();
    let best: BinSlot | null = null;
    let bestDistance = Infinity;
    for (const bin of warehouse.layout.bins) {
      min.set(bin.cx - bin.width / 2 - 0.05, bin.y0, bin.cz - bin.depth / 2 - 0.05);
      max.set(bin.cx + bin.width / 2 + 0.05, bin.y0 + bin.height, bin.cz + bin.depth / 2 + 0.05);
      const distance = rayBoxDistance(origin, direction, min, max);
      if (distance !== null && distance < bestDistance) {
        bestDistance = distance;
        best = bin;
      }
    }
    return best;
  }

  private bindPointerEvents(): void {
    const canvas = this.renderer.domElement;
    const { signal } = this.abort;
    canvas.addEventListener(
      'pointermove',
      (event) => {
        if (event.pointerType === 'mouse' && !this.rig.pointers.size) this.hoverRequest = { x: event.clientX, y: event.clientY };
        else if (this.rig.pointers.size) {
          this.hoverRequest = null;
          this.setHover(null);
        }
      },
      { signal },
    );
    canvas.addEventListener(
      'pointerleave',
      () => {
        this.hoverRequest = null;
        this.setHover(null);
      },
      { signal },
    );
    canvas.addEventListener(
      'pointerup',
      (event) => {
        if (this.rig.dragDistance > 5) return;
        const bin = this.pickBin(event.clientX, event.clientY);
        this.callbacks.onSelectBin(bin ? bin.spaceId : null);
      },
      { signal },
    );
  }

  private setHover(bin: BinSlot | null, clientX = 0, clientY = 0): void {
    const spaceId = bin?.spaceId ?? null;
    if (spaceId !== this.hoveredSpaceId) {
      this.hoveredSpaceId = spaceId;
      this.effects.setHover(bin);
      this.renderer.domElement.style.cursor = bin ? 'pointer' : '';
    }
    this.callbacks.onHover(spaceId ? { spaceId, clientX, clientY } : null);
  }

  // ---- loop -----------------------------------------------------------------------------------
  private resize(): void {
    if (this.disposed) return;
    const width = this.container.clientWidth || 1;
    const height = this.container.clientHeight || 1;
    this.renderer.setSize(width, height);
    this.rig.setSize(width, height);
  }

  private readonly frame = (now: number): void => {
    if (this.disposed) return;
    this.frameHandle = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    if (this.paused) return;
    this.frameTimeAccumulator += dt;
    this.frameCount++;
    if (this.frameCount >= 120) {
      const average = this.frameTimeAccumulator / this.frameCount;
      this.frameTimeAccumulator = 0;
      this.frameCount = 0;
      if (average > 0.026 && this.pixelRatio > 1) {
        this.pixelRatio = Math.max(1, this.pixelRatio - 0.25);
        this.renderer.setPixelRatio(this.pixelRatio);
      }
    }
    if (this.hoverRequest) {
      const request = this.hoverRequest;
      this.hoverRequest = null;
      this.setHover(this.pickBin(request.x, request.y), request.x, request.y);
    }
    this.rig.update(dt);
    this.effects.update(dt);
    this.warehouse?.agents.update(dt);
    this.renderer.render(this.scene, this.camera);
  };

  /** Resolves the bin's warehouse code (used by UI hover tooltips). */
  static warehouseOf(spaceId: string) {
    return warehouseDataset.warehouseCodeBySpaceId.get(spaceId) ?? null;
  }
}
