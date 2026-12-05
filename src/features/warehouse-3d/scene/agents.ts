'use client';

import * as THREE from 'three';
import type { WarehouseLayout } from '../domain/warehouseLayout';
import { WAREHOUSE_3D_FEATURE_FLAGS } from '../domain/featureFlags';
import { findWalkPath } from '../domain/warehouseAnalytics';
import type { Point2 } from '../domain/warehouseAnalytics';
import { boxFromExtents, createBlobTexture, cylinderGeometry, disposeObject, mergeColored, sphereGeometry } from './rackBuilder';

/**
 * Picker (people), vehicle (forklift) and AGV models plus path-following movers.
 * Everything here is RETAINED but gated behind `WAREHOUSE_3D_FEATURE_FLAGS` — with the default flags nothing is
 * spawned, rendered, updated or scheduled. Pick-path ribbons and bin highlighting do not depend on this file.
 */
type AgentFlags = { readonly [K in keyof typeof WAREHOUSE_3D_FEATURE_FLAGS]: boolean };

const TAU = Math.PI * 2;
const wrapAngle = (angle: number) => {
  let wrapped = angle;
  while (wrapped > Math.PI) wrapped -= TAU;
  while (wrapped < -Math.PI) wrapped += TAU;
  return wrapped;
};
const randomBetween = (min: number, max: number) => min + Math.random() * (max - min);

function pickerGeometry(vestColor: string): THREE.BufferGeometry {
  return mergeColored([
    cylinderGeometry(0.15, 0.82, -0.1, 0.41, 0, '#54607a'),
    cylinderGeometry(0.15, 0.82, 0.1, 0.41, 0, '#54607a'),
    cylinderGeometry(0.24, 0.66, 0, 1.15, 0, vestColor),
    sphereGeometry(0.15, 0, 1.64, 0, '#e8c4a6'),
    cylinderGeometry(0.155, 0.08, 0, 1.73, 0, '#ffffff'),
    // cart in front
    boxFromExtents(-0.3, 0.12, 0.35, 0.3, 0.16, 1.25, '#9aa8bf'),
    boxFromExtents(-0.3, 0.72, 0.35, 0.3, 0.76, 1.25, '#9aa8bf'),
    boxFromExtents(-0.3, 0.12, 0.33, -0.26, 1.05, 0.37, '#b9c4d6'),
    boxFromExtents(0.26, 0.12, 0.33, 0.3, 1.05, 0.37, '#b9c4d6'),
    boxFromExtents(-0.26, 0.76, 0.45, 0.26, 1.02, 0.85, '#3b82f6'),
  ]);
}

function forkliftGeometry(): THREE.BufferGeometry {
  return mergeColored([
    boxFromExtents(-0.55, 0.25, -0.9, 0.55, 0.85, 0.7, '#f5b54a'),
    boxFromExtents(-0.5, 0.85, -0.9, 0.5, 1.9, -0.85, '#4b5568'),
    boxFromExtents(-0.5, 1.85, -0.9, 0.5, 1.92, 0.1, '#4b5568'),
    boxFromExtents(-0.5, 0.85, 0.1, -0.44, 1.9, 0.16, '#4b5568'),
    boxFromExtents(0.44, 0.85, 0.1, 0.5, 1.9, 0.16, '#4b5568'),
    boxFromExtents(-0.4, 0.08, 0.7, -0.25, 0.14, 1.9, '#8793a9'),
    boxFromExtents(0.25, 0.08, 0.7, 0.4, 0.14, 1.9, '#8793a9'),
    boxFromExtents(-0.45, 0.14, 0.7, 0.45, 1.6, 0.76, '#8793a9'),
    cylinderGeometry(0.28, 0.2, -0.55, 0.28, -0.4, '#2c3342', 'x'),
    cylinderGeometry(0.28, 0.2, 0.55, 0.28, -0.4, '#2c3342', 'x'),
    cylinderGeometry(0.22, 0.2, -0.55, 0.22, 0.45, '#2c3342', 'x'),
    cylinderGeometry(0.22, 0.2, 0.55, 0.22, 0.45, '#2c3342', 'x'),
  ]);
}

function agvGeometry(): THREE.BufferGeometry {
  return mergeColored([
    boxFromExtents(-0.45, 0.1, -0.7, 0.45, 0.4, 0.7, '#2f7cf6'),
    boxFromExtents(-0.4, 0.4, -0.65, 0.4, 0.48, 0.65, '#dbe6fa'),
    boxFromExtents(-0.12, 0.48, 0.55, 0.12, 0.54, 0.64, '#14a05f'),
  ]);
}

type AgentKind = 'picker' | 'vehicle' | 'agv';

/** Follows polylines at constant speed, offset into a right-hand lane so opposite traffic does not overlap. */
class Mover {
  private points: Point2[] = [];
  private cursor = 0;
  private yawGoal: number;
  private onArrive: (() => void) | null = null;
  waitSeconds = 0;

  constructor(
    private readonly object: THREE.Object3D,
    private readonly speed: number,
    private readonly lane = 0.35,
  ) {
    this.yawGoal = object.rotation.y;
  }
  get isBusy(): boolean {
    return this.cursor < this.points.length - 1 || this.waitSeconds > 0;
  }
  go(path: Point2[], onArrive: () => void): void {
    const lanePath: Point2[] = path.map((point, index) => {
      const before = path[Math.max(0, index - 1)];
      const after = path[Math.min(path.length - 1, index + 1)];
      let dx = after.x - before.x;
      let dz = after.z - before.z;
      const length = Math.hypot(dx, dz) || 1;
      dx /= length;
      dz /= length;
      return { x: point.x - dz * this.lane, z: point.z + dx * this.lane };
    });
    const position = this.object.position;
    if (lanePath.length && Math.hypot(lanePath[0].x - position.x, lanePath[0].z - position.z) > 0.01) lanePath.unshift({ x: position.x, z: position.z });
    this.points = lanePath;
    this.cursor = 0;
    this.onArrive = onArrive;
  }
  update(dt: number): void {
    const object = this.object;
    if (this.waitSeconds > 0) {
      this.waitSeconds -= dt;
    } else if (this.cursor < this.points.length - 1) {
      let step = this.speed * dt;
      while (step > 0 && this.cursor < this.points.length - 1) {
        const target = this.points[this.cursor + 1];
        const dx = target.x - object.position.x;
        const dz = target.z - object.position.z;
        const distance = Math.hypot(dx, dz);
        if (distance > 1e-4) this.yawGoal = Math.atan2(dx, dz);
        if (distance <= step) {
          object.position.x = target.x;
          object.position.z = target.z;
          step -= distance;
          this.cursor++;
        } else {
          object.position.x += (dx / distance) * step;
          object.position.z += (dz / distance) * step;
          step = 0;
        }
      }
      if (this.cursor >= this.points.length - 1) this.fireArrive();
    } else {
      this.fireArrive();
    }
    object.rotation.y += wrapAngle(this.yawGoal - object.rotation.y) * (1 - Math.exp(-dt * 10));
  }
  private fireArrive() {
    const callback = this.onArrive;
    this.onArrive = null;
    callback?.();
  }
}

interface Agent {
  kind: AgentKind;
  object: THREE.Group;
  mover: Mover;
}

export class WarehouseAgents {
  readonly group = new THREE.Group();
  private readonly agents: Agent[] = [];
  private readonly disposables: { dispose(): void }[] = [];
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private readonly material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
  private readonly blobGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private readonly blobMaterial: THREE.MeshBasicMaterial;
  private readonly stockedPoints: Point2[];
  private disposed = false;

  constructor(
    parent: THREE.Object3D,
    private readonly layout: WarehouseLayout,
    private readonly flags: AgentFlags = WAREHOUSE_3D_FEATURE_FLAGS,
  ) {
    this.group.name = `agents-${layout.code}`;
    const blobTexture = createBlobTexture(64);
    this.blobMaterial = new THREE.MeshBasicMaterial({ map: blobTexture, color: '#5a6b8c', transparent: true, opacity: 0.4, depthWrite: false });
    this.disposables.push(this.material, this.blobGeometry, this.blobMaterial, blobTexture);
    this.stockedPoints = layout.levels.map((level) => ({ x: level.cx, z: level.cz }));
    parent.add(this.group);
  }

  /** True when at least one agent flag is on. */
  get isEnabled(): boolean {
    return this.flags.enablePickers || this.flags.enableVehicles || this.flags.enableAgv;
  }

  spawn(counts = { pickers: 6, vehicles: 2, agvs: 3 }): void {
    if (!this.isEnabled) return;
    if (this.flags.enablePickers) {
      const geometry = pickerGeometry('#4f8ff7');
      this.disposables.push(geometry);
      for (let index = 0; index < counts.pickers; index++) this.addAgent('picker', geometry, 1.6, randomBetween(1.7, 2.2));
    }
    if (this.flags.enableVehicles) {
      const geometry = forkliftGeometry();
      this.disposables.push(geometry);
      for (let index = 0; index < counts.vehicles; index++) this.addAgent('vehicle', geometry, 2.2, randomBetween(2.4, 3.2));
    }
    if (this.flags.enableAgv) {
      const geometry = agvGeometry();
      this.disposables.push(geometry);
      for (let index = 0; index < counts.agvs; index++) this.addAgent('agv', geometry, 1.6, randomBetween(1.8, 2.4));
    }
  }

  private addAgent(kind: AgentKind, geometry: THREE.BufferGeometry, blobSize: number, speed: number): void {
    const object = new THREE.Group();
    const shadow = new THREE.Mesh(this.blobGeometry, this.blobMaterial);
    shadow.scale.set(blobSize, 1, blobSize * 1.35);
    shadow.position.y = 0.015;
    object.add(new THREE.Mesh(geometry, this.material), shadow);
    object.position.set(this.layout.dispatchPoint.x, 0, this.layout.dispatchPoint.z);
    this.group.add(object);
    const agent: Agent = { kind, object, mover: new Mover(object, speed) };
    this.agents.push(agent);
    // Idle until the live simulation is switched on.
    if (this.flags.enableLiveSimulation) this.scheduleNextTask(agent, randomBetween(0, 3));
  }

  private randomStop(): Point2 {
    return this.stockedPoints[Math.floor(Math.random() * this.stockedPoints.length)] ?? this.layout.dispatchPoint;
  }
  private scheduleNextTask(agent: Agent, delay: number): void {
    if (this.disposed || !this.flags.enableLiveSimulation) return;
    agent.mover.waitSeconds = delay;
    const from = { x: agent.object.position.x, z: agent.object.position.z };
    const destination = agent.kind === 'vehicle' ? this.layout.dispatchPoint : this.randomStop();
    const path = findWalkPath(this.layout.nav, from, destination);
    agent.mover.go(path, () => this.scheduleNextTask(agent, randomBetween(1.2, 2.8)));
  }

  /**
   * Simulated pallet move (no vehicle drawn): `onPick` fires first, `onDrop` after a travel time matching the
   * route length. All timers are tracked so `dispose()` cancels them.
   */
  simulateStockMove(options: { from: Point2; to: Point2; onPick?: () => void; onDrop?: () => void; speed?: number }): Promise<void> {
    if (!this.flags.enableLiveSimulation) return Promise.resolve();
    const { from, to, onPick, onDrop, speed = 9 } = options;
    const distance = Math.hypot(to.x - from.x, to.z - from.z);
    const travelMs = Math.min(5200, Math.max(700, (distance / speed) * 1000));
    const later = (callback: () => void, delay: number) => {
      const timer = setTimeout(() => {
        this.timers.delete(timer);
        if (!this.disposed) callback();
      }, delay);
      this.timers.add(timer);
    };
    return new Promise((resolve) => {
      later(() => {
        onPick?.();
        later(() => {
          onDrop?.();
          later(resolve, 250);
        }, travelMs);
      }, 500);
    });
  }

  update(dt: number): void {
    if (!this.isEnabled || !this.agents.length) return;
    for (const agent of this.agents) agent.mover.update(dt);
  }

  dispose(): void {
    this.disposed = true;
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    this.agents.length = 0;
    disposeObject(this.group);
    for (const item of this.disposables) item.dispose();
  }
}
