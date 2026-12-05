'use client';

import * as THREE from 'three';
import type { RackBlock, RackLevel } from '../domain/warehouseLayout';
import type { Point2 } from '../domain/warehouseAnalytics';
import { disposeObject } from './rackBuilder';

const RIBBON_VERTEX = `
attribute float aDist; attribute float aSide;
varying float vDist; varying float vSide;
void main() { vDist = aDist; vSide = aSide; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const RIBBON_FRAGMENT = `
uniform vec3 uColor; uniform float uTime; uniform float uProgress; uniform float uLen; uniform float uOpacity; uniform float uDash; uniform float uHead; uniform float uSpeed; uniform float uGlowScale;
varying float vDist; varying float vSide;
void main() {
  float reveal = uProgress * uLen;
  if (vDist > reveal) discard;
  float s = abs(vSide);
  float core = 1.0 - smoothstep(0.12, 0.34, s);
  float glow = pow(1.0 - s, 2.2) * 0.5 * uGlowScale;
  float chev = fract((vDist - uTime * uSpeed) / 2.6 - s * 0.35);
  float flow = 0.62 + 0.38 * smoothstep(0.55, 0.9, chev) * (1.0 - smoothstep(0.9, 1.0, chev));
  float dash = uDash > 0.5 ? step(0.45, fract(vDist / 1.4)) : 1.0;
  float head = uHead * exp(-max(0.0, reveal - vDist) * 0.55) * (1.0 - s);
  float a = ((core * flow + glow) * dash * uOpacity + head);
  vec3 c = mix(uColor, vec3(1.0), core * 0.12 + head * 0.25);
  gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
}`;

const dedupe = (points: Point2[]) => {
  const out: Point2[] = [];
  for (const point of points) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(last.x - point.x, last.z - point.z) > 0.04) out.push(point);
  }
  return out;
};

/** Small fixed-radius corner fillets so orthogonal aisle paths turn smoothly without cutting through racks. */
function roundCorners(points: Point2[], radius = 0.35, segments = 4): Point2[] {
  const clean = dedupe(points);
  if (clean.length < 3) return clean;
  const out: Point2[] = [clean[0]];
  for (let i = 1; i < clean.length - 1; i++) {
    const a = clean[i - 1];
    const b = clean[i];
    const c = clean[i + 1];
    const len1 = Math.hypot(a.x - b.x, a.z - b.z);
    const len2 = Math.hypot(c.x - b.x, c.z - b.z);
    const r = Math.min(radius, len1 * 0.42, len2 * 0.42);
    if (r < 0.05) {
      out.push(b);
      continue;
    }
    const p0 = { x: b.x + ((a.x - b.x) / len1) * r, z: b.z + ((a.z - b.z) / len1) * r };
    const p2 = { x: b.x + ((c.x - b.x) / len2) * r, z: b.z + ((c.z - b.z) / len2) * r };
    for (let s = 0; s <= segments; s++) {
      const t = s / segments;
      const u = 1 - t;
      out.push({
        x: u * u * p0.x + 2 * u * t * b.x + t * t * p2.x,
        z: u * u * p0.z + 2 * u * t * b.z + t * t * p2.z,
      });
    }
  }
  out.push(clean[clean.length - 1]);
  return dedupe(out);
}

export interface RibbonOptions {
  color?: string;
  width?: number;
  y?: number;
  dash?: boolean;
  opacity?: number;
  speed?: number;
}

/** A glowing, animated route ribbon lying along the aisle graph with occluded-segment X-ray rendering. */
export class Ribbon {
  readonly group = new THREE.Group();
  readonly mesh: THREE.Mesh;
  private readonly occludedMesh: THREE.Mesh;
  readonly length: number;
  readonly uniforms: Record<string, THREE.IUniform>;

  constructor(points: Point2[], options: RibbonOptions = {}) {
    const { color = '#2f7cf6', width = 0.42, y = 0.08, dash = false, opacity = 1, speed = 5 } = options;
    const smoothed = roundCorners(points, 0.35, 4);
    const positions: number[] = [];
    const distances: number[] = [];
    const sides: number[] = [];
    const indices: number[] = [];
    let accumulated = 0;
    for (let index = 0; index < smoothed.length; index++) {
      if (index > 0) accumulated += Math.hypot(smoothed[index].x - smoothed[index - 1].x, smoothed[index].z - smoothed[index - 1].z);
      const a = smoothed[Math.max(0, index - 1)];
      const b = smoothed[Math.min(smoothed.length - 1, index + 1)];
      let dx = b.x - a.x;
      let dz = b.z - a.z;
      const norm = Math.hypot(dx, dz) || 1;
      dx /= norm;
      dz /= norm;
      const nx = -dz;
      const nz = dx;
      positions.push(smoothed[index].x + nx * width, y, smoothed[index].z + nz * width, smoothed[index].x - nx * width, y, smoothed[index].z - nz * width);
      distances.push(accumulated, accumulated);
      sides.push(1, -1);
      if (index > 0) {
        const k = index * 2;
        indices.push(k - 2, k - 1, k, k - 1, k + 1, k);
      }
    }
    this.length = accumulated;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('aDist', new THREE.Float32BufferAttribute(distances, 1));
    geometry.setAttribute('aSide', new THREE.Float32BufferAttribute(sides, 1));
    geometry.setIndex(indices);

    const sharedTime = { value: 0 };
    const sharedProgress = { value: 0 };
    const sharedLen = { value: accumulated };
    const sharedHead = { value: 0.9 };
    const sharedSpeed = { value: speed };
    const dashValue = dash ? 1 : 0;

    this.uniforms = {
      uColor: { value: new THREE.Color(color) },
      uTime: sharedTime,
      uProgress: sharedProgress,
      uLen: sharedLen,
      uOpacity: { value: opacity },
      uDash: { value: dashValue },
      uHead: sharedHead,
      uSpeed: sharedSpeed,
      uGlowScale: { value: 1 },
    };

    const occludedUniforms: Record<string, THREE.IUniform> = {
      uColor: { value: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.28) },
      uTime: sharedTime,
      uProgress: sharedProgress,
      uLen: sharedLen,
      uOpacity: { value: opacity * 0.28 },
      uDash: { value: dashValue },
      uHead: sharedHead,
      uSpeed: sharedSpeed,
      uGlowScale: { value: 0.35 },
    };

    this.occludedMesh = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        vertexShader: RIBBON_VERTEX,
        fragmentShader: RIBBON_FRAGMENT,
        uniforms: occludedUniforms,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        depthFunc: THREE.GreaterDepth,
        side: THREE.DoubleSide,
      }),
    );
    this.occludedMesh.renderOrder = 20;
    this.occludedMesh.frustumCulled = false;

    this.mesh = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        vertexShader: RIBBON_VERTEX,
        fragmentShader: RIBBON_FRAGMENT,
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        depthFunc: THREE.LessEqualDepth,
        side: THREE.DoubleSide,
      }),
    );
    this.mesh.renderOrder = 21;
    this.mesh.frustumCulled = false;

    this.group.add(this.occludedMesh, this.mesh);
  }

  setProgress(progress: number) {
    this.uniforms.uProgress.value = progress;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    (this.occludedMesh.material as THREE.Material).dispose();
  }
}

function createPinTexture(label: string, color: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d') as CanvasRenderingContext2D;
  const cx = size / 2;
  const cy = size / 2 - 20;
  const radius = 84;

  context.save();
  context.shadowColor = 'rgba(15, 23, 42, 0.22)';
  context.shadowBlur = 14;
  context.shadowOffsetY = 6;

  // Tail triangle + body circle drawn together for crisp silhouette and soft drop shadow
  context.beginPath();
  context.arc(cx, cy, radius, 0, Math.PI * 2);
  context.fillStyle = color;
  context.fill();

  context.beginPath();
  context.moveTo(cx - 28, cy + radius - 14);
  context.lineTo(cx, size - 14);
  context.lineTo(cx + 28, cy + radius - 14);
  context.closePath();
  context.fill();
  context.restore();

  context.beginPath();
  context.arc(cx, cy, radius - 3, 0, Math.PI * 2);
  context.lineWidth = 10;
  context.strokeStyle = '#ffffff';
  context.stroke();

  context.fillStyle = '#ffffff';
  context.font = '800 96px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(label, cx, cy + 3);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export interface RouteStopMarker {
  pinX: number;
  pinZ: number;
  pinY: number;
  label: string;
  color?: string;
}

export type EffectsActivity = 'idle' | 'ambient' | 'active';
export interface EffectsUpdateResult {
  changed: boolean;
  activity: EffectsActivity;
}

function formatSelectionPillLabel(code: string): string {
  const parts = code.split('.');
  return parts.length >= 2 ? `${parts[parts.length - 2]} · ${parts[parts.length - 1]}` : code;
}

function createSelectionPillTexture(label: string): { texture: THREE.CanvasTexture; aspect: number } {
  const height = 128;
  const pillH = 92;
  const topPad = 14;
  const sideShadowPad = 16;
  const probe = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
  const font = '800 54px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  probe.font = font;
  const textWidth = probe.measureText(label).width;
  const pillW = Math.ceil(Math.max(pillH * 1.8, textWidth + 64));
  const width = pillW + sideShadowPad * 2;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d') as CanvasRenderingContext2D;

  context.save();
  context.shadowColor = 'rgba(15, 23, 42, 0.24)';
  context.shadowBlur = 14;
  context.shadowOffsetY = 5;
  context.beginPath();
  context.roundRect(sideShadowPad, topPad, pillW, pillH, pillH / 2);
  context.fillStyle = '#2f7cf6';
  context.fill();
  context.restore();

  context.beginPath();
  context.roundRect(sideShadowPad, topPad, pillW, pillH, pillH / 2);
  context.lineWidth = 6;
  context.strokeStyle = '#ffffff';
  context.stroke();

  context.font = font;
  context.fillStyle = '#ffffff';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(label, width / 2, topPad + pillH / 2 + 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return { texture, aspect: width / height };
}

/**
 * Hover/selection boxes, parent rack frame highlight, overhead selection pill + vertical stem,
 * aisle route ribbons and numbered stop pins.
 */
export class VisualEffects {
  readonly group = new THREE.Group();
  private readonly hoverEdges: THREE.LineSegments;
  private readonly selectEdges: THREE.LineSegments;
  private readonly rackEdges: THREE.LineSegments;
  private readonly hoverFill: THREE.Mesh;
  private readonly selectFill: THREE.Mesh;
  private readonly selectStem: THREE.Mesh;
  private readonly selectAnchor: THREE.Mesh;
  private readonly selectPill: THREE.Sprite;
  private readonly sharedGeometries: THREE.BufferGeometry[] = [];
  private readonly ribbons = new Set<Ribbon>();
  private stopObjects: THREE.Object3D[] = [];
  private time = 0;
  private ribbonProgress = new Map<Ribbon, number>();
  private selectLabel: string | null = null;
  private selectPillHeight = 1.02;
  private selectPillAspect = 2.4;
  private selectRoofY = 0;
  private selectStemBottomY = 0;
  private selectHasRoutes = false;
  private selectedSpaceId: string | null = null;
  private selectElapsed = 0;
  private readonly selectPulseDuration = 2.2;
  private selectSettled = true;
  private lastCameraZoom = -1;

  constructor(parent: THREE.Object3D) {
    parent.add(this.group);
    const boxGeometry = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const edgeGeometry = new THREE.EdgesGeometry(boxGeometry);
    const stemGeometry = new THREE.CylinderGeometry(0.032, 0.032, 1, 8).translate(0, 0.5, 0);
    const anchorGeometry = new THREE.SphereGeometry(0.095, 16, 12);
    this.sharedGeometries.push(boxGeometry, edgeGeometry, stemGeometry, anchorGeometry);

    const makeEdges = (color: string, opacity: number, order: number) => {
      const lines = new THREE.LineSegments(edgeGeometry, new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false }));
      lines.renderOrder = order;
      lines.visible = false;
      this.group.add(lines);
      return lines;
    };
    this.hoverEdges = makeEdges('#1d4ed8', 0.85, 30);
    this.selectEdges = makeEdges('#2f7cf6', 1, 31);
    this.rackEdges = makeEdges('#60a5fa', 0.45, 27);

    const makeFill = (color: string, opacity: number, order: number, depthTest: boolean) => {
      const mesh = new THREE.Mesh(boxGeometry, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest, depthWrite: false }));
      mesh.renderOrder = order;
      mesh.visible = false;
      this.group.add(mesh);
      return mesh;
    };
    this.selectFill = makeFill('#2f7cf6', 0.24, 29, false);
    this.hoverFill = makeFill('#3b82f6', 0.1, 28, true);

    this.selectStem = new THREE.Mesh(
      stemGeometry,
      new THREE.MeshBasicMaterial({ color: '#2f7cf6', transparent: true, opacity: 0.85, depthTest: true, depthWrite: false }),
    );
    this.selectStem.renderOrder = 26;
    this.selectStem.visible = false;

    this.selectAnchor = new THREE.Mesh(
      anchorGeometry,
      new THREE.MeshBasicMaterial({ color: '#2f7cf6', transparent: true, opacity: 0.95, depthTest: true, depthWrite: false }),
    );
    this.selectAnchor.renderOrder = 26;
    this.selectAnchor.visible = false;

    this.selectPill = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true }));
    this.selectPill.center.set(0.5, 0.17);
    this.selectPill.renderOrder = 42;
    this.selectPill.visible = false;

    this.group.add(this.selectStem, this.selectAnchor, this.selectPill);
  }

  private fitBox(object: THREE.Object3D, level: RackLevel, pad: number) {
    object.position.set(level.cx, level.y0, level.cz);
    object.scale.set(level.width + 0.08 + pad, Math.max(0.12, level.height) + pad, level.depth + 0.08 + pad);
  }

  setHover(level: RackLevel | null): void {
    this.hoverEdges.visible = this.hoverFill.visible = !!level;
    if (level) {
      this.fitBox(this.hoverEdges, level, 0.06);
      this.fitBox(this.hoverFill, level, 0.06);
    }
  }

  select(level: RackLevel | null, rack: RackBlock | null = null, retriggerPulse = false): void {
    this.selectEdges.visible = this.selectFill.visible = !!level;
    this.selectStem.visible = this.selectAnchor.visible = this.selectPill.visible = !!level;
    this.rackEdges.visible = !!rack;
    this.lastCameraZoom = -1;
    if (!level) {
      this.selectedSpaceId = null;
      this.selectSettled = true;
      this.selectElapsed = this.selectPulseDuration;
    } else if (level.spaceId !== this.selectedSpaceId || retriggerPulse) {
      this.selectedSpaceId = level.spaceId;
      this.selectElapsed = 0;
      this.selectSettled = false;
    }
    if (level) {
      this.fitBox(this.selectEdges, level, 0.12);
      this.fitBox(this.selectFill, level, 0.12);

      const label = formatSelectionPillLabel(level.code);
      const pillMaterial = this.selectPill.material as THREE.SpriteMaterial;
      if (label !== this.selectLabel) {
        pillMaterial.map?.dispose();
        const { texture, aspect } = createSelectionPillTexture(label);
        pillMaterial.map = texture;
        pillMaterial.needsUpdate = true;
        this.selectLabel = label;
        this.selectPillAspect = aspect;
      }

      const levelTopY = level.y0 + level.height;
      const roofY = Math.max(levelTopY, rack ? rack.totalHeight : levelTopY);
      this.selectStemBottomY = levelTopY;
      this.selectRoofY = roofY;
      this.selectHasRoutes = this.stopObjects.length > 0;
      const initialBaseY = roofY + (this.selectHasRoutes ? 1.8 : 0.78);
      const stemHeight = Math.max(0.05, initialBaseY - this.selectStemBottomY);

      this.selectStem.position.set(level.cx, this.selectStemBottomY, level.cz);
      this.selectStem.scale.set(1, stemHeight, 1);
      this.selectAnchor.position.set(level.cx, roofY + 0.03, level.cz);
      this.selectPill.position.set(level.cx, initialBaseY, level.cz);
      this.selectPill.scale.set(this.selectPillHeight * this.selectPillAspect, this.selectPillHeight, 1);
    }
    if (rack) {
      this.rackEdges.position.set(rack.cx, 0.08, rack.cz);
      this.rackEdges.scale.set(rack.width + 0.12, Math.max(0.2, rack.totalHeight - 0.08), rack.depth + 0.12);
    }
  }

  addRibbon(ribbon: Ribbon, animateReveal = true): Ribbon {
    this.ribbons.add(ribbon);
    this.group.add(ribbon.group);
    this.ribbonProgress.set(ribbon, animateReveal ? 0 : 1);
    ribbon.setProgress(animateReveal ? 0 : 1);
    return ribbon;
  }

  clearRibbons(): void {
    for (const ribbon of this.ribbons) {
      this.group.remove(ribbon.group);
      ribbon.dispose();
    }
    this.ribbons.clear();
    this.ribbonProgress.clear();
  }

  /** Numbered stop pins floating neatly above each target rack for a pick route. */
  setStops(stops: RouteStopMarker[]): void {
    for (const object of this.stopObjects) disposeObject(object);
    this.stopObjects = [];
    for (const stop of stops) {
      const color = stop.color ?? '#2f7cf6';
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: createPinTexture(stop.label, color), depthTest: false, transparent: true }));
      sprite.scale.set(0.92, 0.92, 1);
      sprite.center.set(0.5, 0.04);
      sprite.position.set(stop.pinX, stop.pinY + 0.16, stop.pinZ);
      sprite.renderOrder = 40;
      this.group.add(sprite);
      this.stopObjects.push(sprite);
    }
  }

  clearStops(): void {
    this.setStops([]);
  }

  update(dt: number, cameraZoom = 1): EffectsUpdateResult {
    this.time += dt;
    let changed = false;
    let hasRevealingRibbon = false;
    for (const [ribbon, progress] of this.ribbonProgress) {
      const next = Math.min(1, progress + dt / Math.max(1.0, Math.min(3.0, ribbon.length / 18)));
      this.ribbonProgress.set(ribbon, next);
      ribbon.setProgress(next);
      ribbon.uniforms.uTime.value = this.time;
      ribbon.uniforms.uHead.value = next < 1 ? 0.9 : 0;
      changed = true;
      if (next < 1) hasRevealingRibbon = true;
    }

    let selectionAnimating = false;
    if (this.selectEdges.visible) {
      const zoomChanged = Math.abs(cameraZoom - this.lastCameraZoom) > 1e-4;
      const isPulsing = !this.selectSettled && this.selectElapsed < this.selectPulseDuration;
      if (isPulsing) {
        this.selectElapsed = Math.min(this.selectPulseDuration, this.selectElapsed + dt);
        const fade = 0.5 * (1 + Math.cos(Math.PI * Math.min(1, this.selectElapsed / this.selectPulseDuration)));
        const zoomFactor = Math.min(4.8, Math.max(0.85, 2.2 / Math.max(0.22, cameraZoom)));
        const pillHeight = this.selectPillHeight * zoomFactor;
        const stemFactor = Math.min(2.6, Math.max(1, zoomFactor));
        const clearance = (this.selectHasRoutes ? 1.8 : 0.78) * stemFactor;
        const bob = 0.045 * stemFactor * fade * Math.sin(this.selectElapsed * 3.0);
        const pillY = this.selectRoofY + clearance + bob;
        const stemWidth = Math.min(2.4, Math.max(1, stemFactor * 0.75));
        (this.selectEdges.material as THREE.LineBasicMaterial).opacity =
          0.95 - 0.22 * fade * (0.5 - 0.5 * Math.sin(this.selectElapsed * 4.5));
        (this.selectFill.material as THREE.MeshBasicMaterial).opacity =
          0.22 + 0.1 * fade * Math.sin(this.selectElapsed * 4.5);
        this.selectPill.position.y = pillY;
        this.selectPill.scale.set(pillHeight * this.selectPillAspect, pillHeight, 1);
        this.selectStem.scale.set(stemWidth, Math.max(0.05, pillY - this.selectStemBottomY), stemWidth);
        this.selectAnchor.scale.setScalar(stemWidth);
        changed = true;
        if (this.selectElapsed < this.selectPulseDuration) {
          selectionAnimating = true;
        } else {
          this.selectSettled = true;
          (this.selectEdges.material as THREE.LineBasicMaterial).opacity = 0.95;
          (this.selectFill.material as THREE.MeshBasicMaterial).opacity = 0.22;
          const settledY = this.selectRoofY + clearance;
          this.selectPill.position.y = settledY;
          this.selectStem.scale.set(stemWidth, Math.max(0.05, settledY - this.selectStemBottomY), stemWidth);
        }
      } else if (zoomChanged) {
        const zoomFactor = Math.min(4.8, Math.max(0.85, 2.2 / Math.max(0.22, cameraZoom)));
        const pillHeight = this.selectPillHeight * zoomFactor;
        const stemFactor = Math.min(2.6, Math.max(1, zoomFactor));
        const clearance = (this.selectHasRoutes ? 1.8 : 0.78) * stemFactor;
        const pillY = this.selectRoofY + clearance;
        const stemWidth = Math.min(2.4, Math.max(1, stemFactor * 0.75));
        (this.selectEdges.material as THREE.LineBasicMaterial).opacity = 0.95;
        (this.selectFill.material as THREE.MeshBasicMaterial).opacity = 0.22;
        this.selectPill.position.y = pillY;
        this.selectPill.scale.set(pillHeight * this.selectPillAspect, pillHeight, 1);
        this.selectStem.scale.set(stemWidth, Math.max(0.05, pillY - this.selectStemBottomY), stemWidth);
        this.selectAnchor.scale.setScalar(stemWidth);
        changed = true;
      }
      this.lastCameraZoom = cameraZoom;
    }

    const activity: EffectsActivity =
      hasRevealingRibbon || selectionAnimating ? 'active' : this.ribbonProgress.size > 0 ? 'ambient' : 'idle';
    return { changed, activity };
  }

  dispose(): void {
    this.clearRibbons();
    this.clearStops();
    for (const object of [this.hoverEdges, this.selectEdges, this.rackEdges]) (object.material as THREE.Material).dispose();
    for (const object of [this.hoverFill, this.selectFill, this.selectStem, this.selectAnchor]) {
      (object.material as THREE.Material).dispose();
    }
    const pillMaterial = this.selectPill.material as THREE.SpriteMaterial;
    pillMaterial.map?.dispose();
    pillMaterial.dispose();
    for (const geometry of this.sharedGeometries) geometry.dispose();
    this.group.removeFromParent();
  }
}
