'use client';

import * as THREE from 'three';
import type { HeatMode } from '../domain/types';
import type { BinSlot, WarehouseLayout } from '../domain/warehouseLayout';
import { getBinStock, STOCK_STATUS_COLOR } from '../domain/warehouseAnalytics';
import type { BinStockInfo } from '../domain/warehouseAnalytics';

const PICK_HEAT_STOPS: [number, string][] = [
  [0, '#dbe5f8'],
  [0.35, '#9b8af4'],
  [0.7, '#f472b6'],
  [1, '#f59e0b'],
];
const DIMMED_COLOR = '#dde4f1';
const ROUTE_STOP_COLOR = '#f59e0b';

function sampleRamp(stops: [number, string][], value: number, target: THREE.Color): THREE.Color {
  const clamped = Math.max(0, Math.min(1, value));
  for (let index = 1; index < stops.length; index++) {
    if (clamped <= stops[index][0]) {
      const [t0, c0] = stops[index - 1];
      const [t1, c1] = stops[index];
      return target.set(c0).lerp(new THREE.Color(c1), (clamped - t0) / (t1 - t0));
    }
  }
  return target.set(stops[stops.length - 1][1]);
}

interface LoadInstance {
  bin: BinSlot;
  stock: BinStockInfo;
}

/** Instanced stock boxes sitting in every occupied bin, recoloured by stock level / pick activity. */
export class PalletLoads {
  readonly group = new THREE.Group();
  private readonly mesh: THREE.InstancedMesh | null;
  private readonly instances: LoadInstance[] = [];
  private readonly scratch = new THREE.Color();
  private heatMode: HeatMode = 'stock';
  private highlight: Set<string> | null = null;

  constructor(layout: WarehouseLayout) {
    for (const bin of layout.bins) {
      const stock = getBinStock(bin.spaceId);
      if (stock.quantity > 0) this.instances.push({ bin, stock });
    }
    if (!this.instances.length) {
      this.mesh = null;
      return;
    }
    const geometry = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const material = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.04 });
    this.mesh = new THREE.InstancedMesh(geometry, material, this.instances.length);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    const matrix = new THREE.Matrix4();
    const maxByUnit = new Map<string, number>();
    for (const { stock } of this.instances) {
      const unit = stock.unitOfMeasurement ?? '';
      maxByUnit.set(unit, Math.max(maxByUnit.get(unit) ?? 0, stock.quantity));
    }
    this.instances.forEach(({ bin, stock }, index) => {
      const ratio = Math.log10(1 + stock.quantity) / Math.log10(1 + (maxByUnit.get(stock.unitOfMeasurement ?? '') ?? 1));
      const fill = 0.5 + 0.42 * Math.min(1, ratio);
      matrix.compose(
        new THREE.Vector3(bin.cx, bin.y0 + 0.03, bin.cz),
        new THREE.Quaternion(),
        new THREE.Vector3(bin.width * 0.86, Math.max(0.12, bin.height * fill), bin.depth * 0.86),
      );
      this.mesh?.setMatrixAt(index, matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.mesh);
    this.recolor();
  }

  setHeatMode(mode: HeatMode): void {
    this.heatMode = mode;
    this.recolor();
  }

  /** Emphasise a set of bin ids (e.g. pick-route stops); everything else is dimmed. `null` resets. */
  setHighlight(spaceIds: Set<string> | null): void {
    this.highlight = spaceIds && spaceIds.size ? spaceIds : null;
    this.recolor();
  }

  private recolor(): void {
    if (!this.mesh) return;
    this.instances.forEach(({ bin, stock }, index) => {
      if (this.highlight) {
        this.scratch.set(this.highlight.has(bin.spaceId) ? ROUTE_STOP_COLOR : DIMMED_COLOR);
      } else if (this.heatMode === 'pick') {
        sampleRamp(PICK_HEAT_STOPS, stock.pickHeat, this.scratch);
      } else {
        this.scratch.set(STOCK_STATUS_COLOR[stock.status]);
      }
      this.mesh?.setColorAt(index, this.scratch);
    });
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
