'use client';

import * as THREE from 'three';
import type { HeatMode } from '../domain/types';
import type { RackLevel, WarehouseLayout } from '../domain/warehouseLayout';
import { getLevelStock, STOCK_STATUS_COLOR } from '../domain/warehouseAnalytics';
import type { LevelStockInfo } from '../domain/warehouseAnalytics';

const PICK_HEAT_STOPS: [number, string][] = [
  [0, '#dbe5f8'],
  [0.35, '#9b8af4'],
  [0.7, '#f472b6'],
  [1, '#f59e0b'],
];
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

const VERT_HEAD = `#include <common>
attribute float aDim;
attribute float aGlow;
attribute float aNoPalletSkirt;
varying vec3 vBox;
varying vec3 vBoxSize;
varying vec3 vN;
varying float vDim;
varying float vGlow;
varying float vNoSkirt;`;

const VERT_BODY = `#include <begin_vertex>
#ifdef USE_INSTANCING
vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
#else
vec3 sc = vec3(1.0);
#endif
vBox = position * sc;
vBoxSize = sc;
vN = normal;
vDim = aDim;
vGlow = aGlow;
vNoSkirt = aNoPalletSkirt;`;

const FRAG_HEAD = `#include <common>
varying vec3 vBox;
varying vec3 vBoxSize;
varying vec3 vN;
varying float vDim;
varying float vGlow;
varying float vNoSkirt;`;

const FRAG_COLOR = `#include <color_fragment>
{
  vec3 an = abs(vN);
  float isTop = step(0.5, an.y);
  vec2 fc = an.x > 0.5 ? vBox.zy : (an.z > 0.5 ? vBox.xy : vBox.xz);
  float isTallPallet = step(0.32, vBoxSize.y) * (1.0 - step(0.5, vNoSkirt));
  float palletBand = min(0.12, vBoxSize.y * 0.22);
  if (isTallPallet > 0.5 && vBox.y < palletBand && isTop < 0.5) {
    float slat = step(0.45, fract(fc.x / 0.34 + 0.2)) * step(0.02, vBox.y) * step(vBox.y, palletBand * 0.85);
    diffuseColor.rgb = mix(vec3(0.46, 0.38, 0.28), vec3(0.80, 0.69, 0.52), 1.0 - slat);
  } else {
    vec2 cs = isTop > 0.5 ? vec2(0.41, 0.41) : vec2(0.41, max(0.08, min(0.28, vBoxSize.y * 0.55)));
    vec2 q = fc - (isTop > 0.5 ? vec2(0.0) : vec2(0.0, isTallPallet * palletBand));
    vec2 gd = abs(fract(q / cs + 0.5) - 0.5) * cs;
    vec2 fw = max(fwidth(q), vec2(1e-4));
    float ln = 1.0 - min(1.0, min(gd.x / fw.x, gd.y / fw.y) * 0.8);
    float fade = 1.0 - smoothstep(0.035, 0.085, max(fw.x, fw.y));
    diffuseColor.rgb *= 1.0 - 0.23 * ln * fade;
    float seam = 1.0 - smoothstep(0.015, 0.05, abs(vBox.z));
    diffuseColor.rgb *= 1.0 - 0.28 * seam * (1.0 - step(0.5, an.z));
    float ao = mix(0.76, 1.0, smoothstep(0.02, max(0.12, vBoxSize.y * 0.65), vBox.y));
    diffuseColor.rgb *= isTop > 0.5 ? 1.04 : ao;
  }
  float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.90, 0.96) + vec3(lum * 0.07), vDim);
}
`;

const FRAG_EMIT = `#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * vGlow * (1.0 - vDim * 0.6);`;

function spaceTintDelta(spaceId: string): number {
  let hash = 0;
  for (let i = 0; i < spaceId.length; i++) {
    hash = (hash * 31 + spaceId.charCodeAt(i)) | 0;
  }
  const norm = ((hash >>> 0) % 1000) / 1000;
  return -0.035 + norm * 0.065;
}

function createLoadMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.84, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', VERT_HEAD)
      .replace('#include <begin_vertex>', VERT_BODY);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', FRAG_HEAD)
      .replace('#include <color_fragment>', FRAG_COLOR)
      .replace('#include <emissivemap_fragment>', FRAG_EMIT);
  };
  material.customProgramCacheKey = () => 'wh3d-pallet-load-v3';
  return material;
}

interface LoadInstance {
  level: RackLevel;
  stock: LevelStockInfo;
}

/**
 * Instanced pallet/carton loads with procedural wood-pallet slats, carton seams,
 * contact AO, focus dimming (`aDim`) and selection flash (`aGlow`).
 */
export class PalletLoads {
  readonly group = new THREE.Group();
  private readonly mesh: THREE.InstancedMesh | null;
  private readonly instances: LoadInstance[] = [];
  private readonly indexBySpaceId = new Map<string, number>();
  private readonly scratch = new THREE.Color();
  private readonly dimValues: Float32Array;
  private readonly dimGoals: Float32Array;
  private readonly glowValues: Float32Array;
  private readonly dimAttr: THREE.InstancedBufferAttribute | null = null;
  private readonly glowAttr: THREE.InstancedBufferAttribute | null = null;
  private heatMode: HeatMode = 'stock';
  private highlight: Set<string> | null = null;
  private animating = false;

  constructor(layout: WarehouseLayout) {
    for (const level of layout.levels) {
      const stock = getLevelStock(level.spaceId);
      if (stock.quantity > 0) {
        this.indexBySpaceId.set(level.spaceId, this.instances.length);
        this.instances.push({ level, stock });
      }
    }
    const count = this.instances.length;
    this.dimValues = new Float32Array(count);
    this.dimGoals = new Float32Array(count);
    this.glowValues = new Float32Array(count);
    if (!count) {
      this.mesh = null;
      return;
    }

    const geometry = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const noSkirtValues = new Float32Array(count);
    for (let index = 0; index < count; index++) {
      const rack = layout.racks[this.instances[index].level.rackIndex];
      noSkirtValues[index] = rack?.kind === 'floorSpot' ? 1 : 0;
    }
    this.dimAttr = new THREE.InstancedBufferAttribute(this.dimValues, 1);
    this.glowAttr = new THREE.InstancedBufferAttribute(this.glowValues, 1);
    geometry.setAttribute('aDim', this.dimAttr);
    geometry.setAttribute('aGlow', this.glowAttr);
    geometry.setAttribute('aNoPalletSkirt', new THREE.InstancedBufferAttribute(noSkirtValues, 1));

    const material = createLoadMaterial();
    this.mesh = new THREE.InstancedMesh(geometry, material, count);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;

    const matrix = new THREE.Matrix4();
    const maxByUnit = new Map<string, number>();
    for (const { stock } of this.instances) {
      const unit = stock.unitOfMeasurement ?? '';
      maxByUnit.set(unit, Math.max(maxByUnit.get(unit) ?? 0, stock.quantity));
    }

    this.instances.forEach(({ level, stock }, index) => {
      const ratio = Math.log10(1 + stock.quantity) / Math.log10(1 + (maxByUnit.get(stock.unitOfMeasurement ?? '') ?? 1));
      const fill = 0.55 + 0.37 * Math.min(1, ratio);
      const loadHeight = Math.max(0.08, level.height * fill);
      // Place strictly above the shelf deck top (y0 + <=0.022) so zero Z-fighting occurs
      matrix.compose(
        new THREE.Vector3(level.cx, level.y0 + 0.028, level.cz),
        new THREE.Quaternion(),
        new THREE.Vector3(level.width * 0.84, loadHeight, level.depth * 0.84),
      );
      this.mesh?.setMatrixAt(index, matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.mesh);
    this.recolor();
  }

  get isAnimating(): boolean {
    return this.animating;
  }

  setHeatMode(mode: HeatMode): void {
    this.heatMode = mode;
    this.recolor();
  }

  /** Emphasise a set of level space ids (e.g. pick-route stops or selected level); others gently dim. `null` resets. */
  setHighlight(spaceIds: Set<string> | null): void {
    this.highlight = spaceIds && spaceIds.size ? spaceIds : null;
    for (let index = 0; index < this.instances.length; index++) {
      const id = this.instances[index].level.spaceId;
      this.dimGoals[index] = this.highlight ? (this.highlight.has(id) ? 0 : 0.84) : 0;
    }
    this.animating = true;
    this.recolor();
  }

  /** Triggers a brief warm glow pulse on a specific stocked level. */
  flashLevel(spaceId: string): void {
    const index = this.indexBySpaceId.get(spaceId);
    if (index === undefined) return;
    this.glowValues[index] = 1.35;
    if (this.glowAttr) this.glowAttr.needsUpdate = true;
    this.animating = true;
  }

  update(dt: number): boolean {
    if (!this.animating || !this.mesh) return false;
    let dimChanged = false;
    let glowChanged = false;
    let stillActive = false;
    const dimBlend = Math.min(1, dt * 8);
    for (let index = 0; index < this.instances.length; index++) {
      const dimDiff = this.dimGoals[index] - this.dimValues[index];
      if (Math.abs(dimDiff) > 0.004) {
        this.dimValues[index] += dimDiff * dimBlend;
        dimChanged = true;
        stillActive = true;
      } else if (this.dimValues[index] !== this.dimGoals[index]) {
        this.dimValues[index] = this.dimGoals[index];
        dimChanged = true;
      }
      if (this.glowValues[index] > 0) {
        this.glowValues[index] = Math.max(0, this.glowValues[index] - dt * 1.4);
        glowChanged = true;
        if (this.glowValues[index] > 0) stillActive = true;
      }
    }
    if (dimChanged && this.dimAttr) this.dimAttr.needsUpdate = true;
    if (glowChanged && this.glowAttr) this.glowAttr.needsUpdate = true;
    this.animating = stillActive;
    return dimChanged || glowChanged;
  }

  private recolor(): void {
    if (!this.mesh) return;
    this.instances.forEach(({ level, stock }, index) => {
      if (this.highlight && this.highlight.has(level.spaceId) && this.heatMode !== 'pick') {
        this.scratch.set(STOCK_STATUS_COLOR[stock.status]);
        if (stock.status === 'empty') this.scratch.set(ROUTE_STOP_COLOR);
      } else if (this.heatMode === 'pick') {
        sampleRamp(PICK_HEAT_STOPS, stock.pickHeat, this.scratch);
      } else {
        this.scratch.set(STOCK_STATUS_COLOR[stock.status]);
        if (stock.status === 'healthy') {
          this.scratch.offsetHSL(0, 0, spaceTintDelta(level.spaceId));
        }
      }
      this.mesh?.setColorAt(index, this.scratch);
    });
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
