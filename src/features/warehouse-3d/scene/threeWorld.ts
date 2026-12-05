'use client';

import * as THREE from 'three';
import { warehouseDataset } from '../domain/dataset';
import { WAREHOUSE_3D_FEATURE_FLAGS } from '../domain/featureFlags';
import type { HeatMode, SceneTarget } from '../domain/types';
import type { PickRoutePlan } from '../domain/warehouseAnalytics';
import { getStopNumberBySpaceId } from '../domain/warehouseAnalytics';
import type { CameraCommand, RouteStrategy } from '../domain/warehouseStore';
import { getWarehouseLayout } from '../domain/warehouseLayout';
import type { RackLevel, WarehouseLayout } from '../domain/warehouseLayout';
import { WarehouseAgents } from './agents';
import { CameraRig, SNAP_AZIMUTHS } from './cameraRig';
import { buildFactory } from './factoryCampus';
import { buildFloorAndShell } from './floorAndShell';
import { PalletLoads } from './palletLoads';
import { buildRacks, disposeObject } from './rackBuilder';
import type { RackScene } from './rackBuilder';
import { Ribbon, VisualEffects } from './visualEffects';

export interface HoverInfo {
  spaceId: string;
  clientX: number;
  clientY: number;
}
export interface WorldCallbacks {
  onHover(info: HoverInfo | null): void;
  onSelectLevel(spaceId: string | null): void;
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
  racks: RackScene;
  loads: PalletLoads;
  agents: WarehouseAgents;
}
type FactoryScene = ReturnType<typeof buildFactory>;

const HOME_AZIMUTH = SNAP_AZIMUTHS[0];
const HOME_ELEVATION = 0.62;
const FOCUS_ELEVATION = 0.68;
const LEVEL_FOCUS_ZOOM = 4.6;

function shortestAngleDelta(from: number, to: number): number {
  let delta = (to - from) % (Math.PI * 2);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

function nearestQuadrantIndex(az: number): number {
  let bestIndex = 0;
  let bestDist = Infinity;
  for (let index = 0; index < SNAP_AZIMUTHS.length; index++) {
    const dist = Math.abs(shortestAngleDelta(az, SNAP_AZIMUTHS[index]));
    if (dist < bestDist) {
      bestDist = dist;
      bestIndex = index;
    }
  }
  return bestIndex;
}

function closestCandidateAzimuth(currentAz: number, candidates: readonly number[]): number {
  let best = candidates[0];
  let bestDist = Infinity;
  for (const candidate of candidates) {
    const dist = Math.abs(shortestAngleDelta(currentAz, candidate));
    if (dist < bestDist - 1e-4) {
      bestDist = dist;
      best = candidate;
    }
  }
  return best;
}

function targetAzimuthForLevel(level: RackLevel, currentAz: number): number {
  switch (level.faceAxis) {
    case 'south':
      return closestCandidateAzimuth(currentAz, [SNAP_AZIMUTHS[0], SNAP_AZIMUTHS[1]]);
    case 'north':
      return closestCandidateAzimuth(currentAz, [SNAP_AZIMUTHS[3], SNAP_AZIMUTHS[2]]);
    case 'east':
      return closestCandidateAzimuth(currentAz, [SNAP_AZIMUTHS[0], SNAP_AZIMUTHS[3]]);
    case 'west':
      return closestCandidateAzimuth(currentAz, [SNAP_AZIMUTHS[1], SNAP_AZIMUTHS[2]]);
    default:
      return SNAP_AZIMUTHS[nearestQuadrantIndex(currentAz)];
  }
}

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
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 5, 420);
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
  private lastAnimatedSelectionId: string | null = null;
  private lastFocusedRackKey: string | null = null;
  private routePlan: PickRoutePlan | null = null;
  private routeStrategy: RouteStrategy = 'optimized';
  private hoveredSpaceId: string | null = null;
  private hoverRequest: { x: number; y: number } | null = null;
  private frameHandle = 0;
  private ambientTimer: ReturnType<typeof setTimeout> | null = null;
  private lastTime = performance.now();
  private disposed = false;
  private paused = false;
  private ready = false;
  private needsRender = true;
  private isRunning = false;
  private inFrame = false;
  private pendingSync: WorldSyncState | null = null;
  private pixelRatio: number;

  constructor(
    private readonly container: HTMLElement,
    private readonly callbacks: WorldCallbacks,
  ) {
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'default', stencil: false });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    const hasLiveAgents =
      WAREHOUSE_3D_FEATURE_FLAGS.enablePickers ||
      WAREHOUSE_3D_FEATURE_FLAGS.enableVehicles ||
      WAREHOUSE_3D_FEATURE_FLAGS.enableLiveSimulation;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = hasLiveAgents;
    const width = container.clientWidth || 1;
    const height = container.clientHeight || 1;
    this.renderer.setSize(width, height);
    this.renderer.domElement.className = 'wh3d-canvas';
    container.appendChild(this.renderer.domElement);

    this.rig = new CameraRig(this.camera, this.renderer.domElement, {
      minZoom: 0.22,
      maxZoom: 9,
      onActivity: () => this.requestRender(),
    });
    this.rig.setSize(width, height);

    const hemisphere = new THREE.HemisphereLight('#ffffff', '#d0ddf2', 1.85);
    this.keyLight = new THREE.DirectionalLight('#fffaf2', 1.15);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.bias = -0.0003;
    this.keyLight.shadow.normalBias = 0.035;
    this.keyLight.shadow.radius = 2.5;
    const rim = new THREE.DirectionalLight('#cfe0ff', 0.32);
    rim.position.set(60, 40, -70);
    this.scene.add(hemisphere, this.keyLight, this.keyLight.target, rim);
    this.effects = new VisualEffects(this.scene);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.bindPointerEvents();
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) this.clearScheduled();
        else if (!this.paused) this.requestRender();
      },
      { signal: this.abort.signal },
    );

    const fontsReady = document.fonts?.ready ?? Promise.resolve();
    void fontsReady.then(() => {
      if (this.disposed) return;
      this.ready = true;
      if (this.pendingSync) this.sync(this.pendingSync);
      this.requestRender();
    });
    this.requestRender();
  }

  // ---- public API ------------------------------------------------------------------------------
  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.clearScheduled();
    } else {
      this.lastTime = performance.now();
      this.requestRender();
    }
  }

  setSafeArea(safe: Partial<SafeArea>, instant = false): void {
    this.rig.setSafeArea(safe, instant);
    this.requestRender();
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
    this.syncLoadHighlight();
    this.requestRender();
  }

  runCommand(command: CameraCommand): void {
    if (this.disposed || !this.ready) return;
    switch (command.kind) {
      case 'home':
        void this.rig.flyTo(this.homeGoal(), 0.9);
        break;
      case 'level': {
        const level = this.warehouse?.layout.levelBySpaceId.get(command.spaceId);
        if (level) {
          const rack = this.warehouse?.layout.racks[level.rackIndex] ?? null;
          this.effects.select(level, rack, true);
          this.warehouse?.loads.flashLevel(level.spaceId);
          const az = targetAzimuthForLevel(level, this.rig.goal.az);
          this.lastFocusedRackKey = `${level.rackIndex}:${level.side ?? ''}`;
          void this.rig.flyTo(
            { x: level.accessPoint.x, z: level.accessPoint.z, az, el: FOCUS_ELEVATION, zoom: Math.max(this.rig.goal.zoom, LEVEL_FOCUS_ZOOM) },
            1.0,
          );
        }
        break;
      }
      case 'route':
        this.fitRoute();
        break;
      case 'zoom':
        this.rig.zoomBy(command.factor);
        break;
      case 'snapRotate': {
        const nextIndex = (nearestQuadrantIndex(this.rig.goal.az) + command.step + SNAP_AZIMUTHS.length) % SNAP_AZIMUTHS.length;
        void this.rig.flyTo({ az: SNAP_AZIMUTHS[nextIndex] }, 0.55);
        break;
      }
    }
    this.requestRender();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearScheduled();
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
    this.effects.select(null, null);
    this.effects.clearRibbons();
    this.effects.clearStops();
    this.hoveredSpaceId = null;
    this.lastAnimatedSelectionId = null;
    this.lastFocusedRackKey = null;
    this.callbacks.onHover(null);
    this.disposeWarehouse();
    this.configureKeyLight(0, 0, 60);
    if (target === 'FACTORY') {
      if (!this.factory) {
        this.factory = buildFactory({ anisotropy: Math.min(8, this.renderer.capabilities.getMaxAnisotropy()) });
        this.scene.add(this.factory.group);
      }
      this.factory.group.visible = true;
      this.rig.limits = { x0: -70, x1: 70, z0: -60, z1: 70 };
    } else {
      if (this.factory) this.factory.group.visible = false;
      this.warehouse = this.buildWarehouse(getWarehouseLayout(target));
      const { floor } = this.warehouse.layout;
      this.rig.limits = { x0: floor.cx - floor.width / 2 - 10, x1: floor.cx + floor.width / 2 + 10, z0: floor.cz - floor.depth / 2 - 10, z1: floor.cz + floor.depth / 2 + 10 };
      this.configureKeyLight(floor.cx, floor.cz, Math.max(floor.width, floor.depth) * 0.56);
      this.warehouse.loads.setHeatMode(this.heatMode);
    }
    this.renderer.shadowMap.needsUpdate = true;
    void this.rig.flyTo(this.homeGoal(), 0);
  }

  private buildWarehouse(layout: WarehouseLayout): ActiveWarehouseScene {
    const group = new THREE.Group();
    group.name = `warehouse-${layout.code}`;
    group.add(buildFloorAndShell(layout, { anisotropy: Math.min(8, this.renderer.capabilities.getMaxAnisotropy()) }).group);
    const racks = buildRacks(layout);
    racks.updateOrientation(this.rig.state.az);
    group.add(racks.group);
    const loads = new PalletLoads(layout);
    group.add(loads.group);
    this.scene.add(group);
    const agents = new WarehouseAgents(group, layout, WAREHOUSE_3D_FEATURE_FLAGS);
    agents.spawn();
    return { layout, group, racks, loads, agents };
  }

  private disposeWarehouse(): void {
    if (!this.warehouse) return;
    this.warehouse.agents.dispose();
    disposeObject(this.warehouse.group);
    this.warehouse = null;
  }

  private configureKeyLight(cx: number, cz: number, half: number): void {
    const light = this.keyLight;
    light.position.set(cx - half * 0.6, half * 1.5, cz + half);
    light.target.position.set(cx, 0, cz);
    light.target.updateMatrixWorld();
    const shadowCamera = light.shadow.camera;
    shadowCamera.left = -half;
    shadowCamera.right = half;
    shadowCamera.top = half;
    shadowCamera.bottom = -half;
    shadowCamera.near = 2;
    shadowCamera.far = half * 4.2;
    shadowCamera.updateProjectionMatrix();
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
          for (const y of [0, 3.2]) points.push(new THREE.Vector3(x, y, z));
        }
      }
    } else points.push(new THREE.Vector3(-20, 0, -20), new THREE.Vector3(20, 0, 20));
    return this.rig.fit(points, { az: HOME_AZIMUTH, el: HOME_ELEVATION, pad: 1.0 });
  }

  private fitRoute(): void {
    if (!this.routePlan) return;
    const variant = this.routePlan[this.routeStrategy];
    const points = variant.path.flatMap((point) => [new THREE.Vector3(point.x, 0, point.z), new THREE.Vector3(point.x, 3, point.z)]);
    if (points.length) void this.rig.flyTo(this.rig.fit(points, { pad: 1.35, maxZoom: 4.2 }), 1.2);
  }

  private applyRoute(): void {
    this.effects.clearRibbons();
    this.effects.clearStops();
    const warehouse = this.warehouse;
    const plan = this.routePlan;
    if (!warehouse || !plan) return;
    const chosen = plan[this.routeStrategy];
    const other = this.routeStrategy === 'optimized' ? plan.sheet : plan.optimized;
    if (this.routeStrategy === 'optimized' && other.length - chosen.length > 0.5) {
      this.effects.addRibbon(new Ribbon(other.path, { color: '#94a3b8', width: 0.26, dash: true, opacity: 0.78, speed: 2, y: 0.06 }), false);
    }
    this.effects.addRibbon(new Ribbon(chosen.path, { color: this.routeStrategy === 'optimized' ? '#2f7cf6' : '#f59e0b', width: 0.4, y: 0.09 }));
    const stopNumberBySpaceId = getStopNumberBySpaceId(plan, this.routeStrategy);
    const seenSpaceIds = new Set<string>();
    const uniqueStops = chosen.order.flatMap((stopIndex) => {
      const stop = plan.stops[stopIndex];
      const stopNumber = stopNumberBySpaceId.get(stop.level.spaceId);
      if (!stopNumber || seenSpaceIds.has(stop.level.spaceId)) return [];
      seenSpaceIds.add(stop.level.spaceId);
      const rack = warehouse.layout.racks[stop.level.rackIndex];
      const rackKey = `${stop.level.rackIndex}:${stop.level.side ?? ''}`;
      return [{ stop, stopNumber, rack, rackKey }];
    });
    const stopsByRack = new Map<string, typeof uniqueStops>();
    for (const entry of uniqueStops) {
      const group = stopsByRack.get(entry.rackKey) ?? [];
      group.push(entry);
      stopsByRack.set(entry.rackKey, group);
    }
    const markers = uniqueStops.map(({ stop, stopNumber, rack, rackKey }) => {
      const group = stopsByRack.get(rackKey)!;
      const indexInRack = group.findIndex((item) => item.stop.level.spaceId === stop.level.spaceId);
      let pinX = stop.level.cx;
      let pinZ = stop.level.cz;
      if (group.length > 1) {
        const spreadAlongX = rack ? rack.width >= rack.depth : true;
        const longSpan = rack ? Math.max(rack.width, rack.depth) : 3.2;
        const step = Math.min(1.15, Math.max(0.85, (longSpan - 0.6) / group.length));
        const offset = (indexInRack - (group.length - 1) / 2) * step;
        if (spreadAlongX) pinX += offset;
        else pinZ += offset;
      }
      return {
        pinX,
        pinZ,
        pinY: rack ? rack.totalHeight : stop.level.y0 + stop.level.height,
        label: String(stopNumber),
        color: '#2f7cf6',
      };
    });
    this.effects.setStops(markers);
    this.fitRoute();
  }

  private applySelection(): void {
    const layout = this.warehouse?.layout;
    const level = this.selectedSpaceId && layout ? (layout.levelBySpaceId.get(this.selectedSpaceId) ?? null) : null;
    const rack = level && layout ? (layout.racks[level.rackIndex] ?? null) : null;
    this.effects.select(level, rack);
    if (level && level.spaceId !== this.lastAnimatedSelectionId) {
      this.lastAnimatedSelectionId = level.spaceId;
      this.warehouse?.loads.flashLevel(level.spaceId);
      const rackKey = `${level.rackIndex}:${level.side ?? ''}`;
      const targetAz = targetAzimuthForLevel(level, this.rig.goal.az);
      if (
        rackKey !== this.lastFocusedRackKey ||
        Math.abs(shortestAngleDelta(this.rig.goal.az, targetAz)) > 0.05 ||
        this.rig.goal.zoom < LEVEL_FOCUS_ZOOM - 0.1
      ) {
        this.lastFocusedRackKey = rackKey;
        void this.rig.flyTo(
          { x: level.accessPoint.x, z: level.accessPoint.z, az: targetAz, el: FOCUS_ELEVATION, zoom: Math.max(this.rig.goal.zoom, LEVEL_FOCUS_ZOOM) },
          0.75,
        );
      }
    } else if (!level) {
      this.lastAnimatedSelectionId = null;
      this.lastFocusedRackKey = null;
    }
  }

  private syncLoadHighlight(): void {
    const warehouse = this.warehouse;
    if (!warehouse) return;
    if (this.routePlan) {
      warehouse.loads.setHighlight(new Set(this.routePlan.stops.map((stop) => stop.level.spaceId)));
      return;
    }
    if (this.selectedSpaceId) {
      const level = warehouse.layout.levelBySpaceId.get(this.selectedSpaceId);
      const rack = level ? warehouse.layout.racks[level.rackIndex] : undefined;
      if (rack) {
        warehouse.loads.setHighlight(new Set(rack.levels.map((entry) => entry.spaceId)));
        return;
      }
    }
    warehouse.loads.setHighlight(null);
  }

  // ---- picking ---------------------------------------------------------------------------------
  private hitTestLevel(clientX: number, clientY: number): RackLevel | null {
    const warehouse = this.warehouse;
    if (!warehouse) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.raycaster.setFromCamera(new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1), this.camera);
    const { origin, direction } = this.raycaster.ray;
    const min = new THREE.Vector3();
    const max = new THREE.Vector3();
    let best: RackLevel | null = null;
    let bestDistance = Infinity;
    for (const level of warehouse.layout.levels) {
      min.set(level.cx - level.width / 2 - 0.05, level.y0, level.cz - level.depth / 2 - 0.05);
      max.set(level.cx + level.width / 2 + 0.05, level.y0 + level.height, level.cz + level.depth / 2 + 0.05);
      const distance = rayBoxDistance(origin, direction, min, max);
      if (distance !== null && distance < bestDistance) {
        bestDistance = distance;
        best = level;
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
        if (event.pointerType === 'mouse' && !this.rig.pointers.size) {
          this.hoverRequest = { x: event.clientX, y: event.clientY };
          this.scheduleFrame();
        } else if (this.rig.pointers.size) {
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
        const level = this.hitTestLevel(event.clientX, event.clientY);
        this.callbacks.onSelectLevel(level ? level.spaceId : null);
      },
      { signal },
    );
  }

  private setHover(level: RackLevel | null, clientX = 0, clientY = 0): void {
    const spaceId = level?.spaceId ?? null;
    if (spaceId !== this.hoveredSpaceId) {
      this.hoveredSpaceId = spaceId;
      this.effects.setHover(level);
      this.renderer.domElement.style.cursor = level ? 'pointer' : '';
      this.needsRender = true;
      if (!this.inFrame) this.scheduleFrame();
    }
    this.callbacks.onHover(spaceId ? { spaceId, clientX, clientY } : null);
  }

  // ---- loop -----------------------------------------------------------------------------------
  private clearScheduled(): void {
    if (this.frameHandle) {
      cancelAnimationFrame(this.frameHandle);
      this.frameHandle = 0;
    }
    if (this.ambientTimer !== null) {
      clearTimeout(this.ambientTimer);
      this.ambientTimer = null;
    }
    this.isRunning = false;
  }

  private scheduleFrame(): void {
    if (this.disposed || this.paused || document.hidden || this.frameHandle) return;
    if (this.ambientTimer !== null) {
      clearTimeout(this.ambientTimer);
      this.ambientTimer = null;
    }
    if (!this.isRunning) {
      this.lastTime = performance.now();
      this.isRunning = true;
    }
    this.frameHandle = requestAnimationFrame(this.frame);
  }

  private requestRender(): void {
    this.needsRender = true;
    if (!this.inFrame) this.scheduleFrame();
  }

  private scheduleAmbient(): void {
    if (this.disposed || this.paused || document.hidden || this.frameHandle || this.ambientTimer !== null) return;
    this.ambientTimer = setTimeout(() => {
      this.ambientTimer = null;
      if (!this.disposed && !this.paused && !document.hidden && !this.frameHandle) {
        this.frameHandle = requestAnimationFrame(this.frame);
      }
    }, 40);
  }

  private resize(): void {
    if (this.disposed) return;
    const width = this.container.clientWidth || 1;
    const height = this.container.clientHeight || 1;
    this.renderer.setSize(width, height);
    this.rig.setSize(width, height);
    this.requestRender();
  }

  private readonly frame = (now: number): void => {
    this.frameHandle = 0;
    if (this.disposed || this.paused || document.hidden) {
      this.isRunning = false;
      return;
    }
    this.inFrame = true;
    const dt = Math.min(0.05, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.hoverRequest) {
      const request = this.hoverRequest;
      this.hoverRequest = null;
      this.setHover(this.hitTestLevel(request.x, request.y), request.x, request.y);
    }

    const rigResult = this.rig.update(dt);
    if (rigResult.changed || this.needsRender) {
      this.warehouse?.racks.updateOrientation(this.rig.state.az);
    }
    const effectsResult = this.effects.update(dt, this.camera.zoom);
    const loadsChanged = this.warehouse?.loads.update(dt) ?? false;
    const loadsActive = this.warehouse?.loads.isAnimating ?? false;
    const agentsActive = Boolean(this.warehouse?.agents.isEnabled);
    if (agentsActive) this.warehouse?.agents.update(dt);

    const shouldRender = this.needsRender || rigResult.changed || effectsResult.changed || loadsChanged || agentsActive;
    if (shouldRender) {
      this.needsRender = false;
      this.renderer.render(this.scene, this.camera);
    }
    this.inFrame = false;

    if (this.needsRender || rigResult.active || loadsActive || agentsActive || effectsResult.activity === 'active') {
      this.scheduleFrame();
    } else if (effectsResult.activity === 'ambient') {
      this.scheduleAmbient();
    } else {
      this.isRunning = false;
    }
  };

  /** Resolves the level's warehouse code (used by UI hover tooltips). */
  static warehouseOf(spaceId: string) {
    return warehouseDataset.warehouseCodeBySpaceId.get(spaceId) ?? null;
  }
}
