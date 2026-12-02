'use client';

import * as THREE from 'three';
import type { BinSlot } from '../domain/warehouseLayout';
import type { Point2 } from '../domain/warehouseAnalytics';
import { disposeObject } from './rackBuilder';

const RIBBON_VERTEX = `
attribute float aDist; attribute float aSide;
varying float vDist; varying float vSide;
void main() { vDist = aDist; vSide = aSide; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const RIBBON_FRAGMENT = `
uniform vec3 uColor; uniform float uTime; uniform float uProgress; uniform float uLen; uniform float uOpacity; uniform float uDash; uniform float uHead; uniform float uSpeed;
varying float vDist; varying float vSide;
void main() {
  float reveal = uProgress * uLen;
  if (vDist > reveal) discard;
  float s = abs(vSide);
  float core = 1.0 - smoothstep(0.12, 0.34, s);
  float glow = pow(1.0 - s, 2.2) * 0.5;
  float chev = fract((vDist - uTime * uSpeed) / 2.6 - s * 0.35);
  float flow = 0.62 + 0.38 * smoothstep(0.55, 0.9, chev) * (1.0 - smoothstep(0.9, 1.0, chev));
  float dash = uDash > 0.5 ? step(0.45, fract(vDist / 1.4)) : 1.0;
  float head = uHead * exp(-max(0.0, reveal - vDist) * 0.55) * (1.0 - s);
  float a = ((core * flow + glow) * dash * uOpacity + head);
  vec3 c = mix(uColor, vec3(1.0), core * 0.12 + head * 0.25);
  gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
}`;
const BEAM_VERTEX = `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const BEAM_FRAGMENT = `
uniform vec3 uColor; uniform float uTime; uniform float uOpacity; varying vec2 vUv;
void main() {
  float edge = 1.0 - abs(vUv.x - 0.5) * 2.0;
  float fall = pow(1.0 - vUv.y, 1.6);
  float shimmer = 0.85 + 0.15 * sin(vUv.y * 40.0 - uTime * 6.0);
  float a = pow(edge, 1.8) * fall * shimmer * uOpacity;
  gl_FragColor = vec4(mix(uColor, vec3(1.0), pow(edge, 6.0) * 0.25), a * 0.7);
}`;

function chaikin(points: Point2[], iterations = 2): Point2[] {
  let current = points;
  for (let pass = 0; pass < iterations; pass++) {
    if (current.length < 3) return current;
    const next: Point2[] = [current[0]];
    for (let index = 0; index < current.length - 1; index++) {
      const a = current[index];
      const b = current[index + 1];
      next.push({ x: a.x * 0.75 + b.x * 0.25, z: a.z * 0.75 + b.z * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, z: a.z * 0.25 + b.z * 0.75 });
    }
    next.push(current[current.length - 1]);
    current = next;
  }
  return current;
}
const dedupe = (points: Point2[]) => {
  const out: Point2[] = [];
  for (const point of points) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(last.x - point.x, last.z - point.z) > 0.05) out.push(point);
  }
  return out;
};

export interface RibbonOptions {
  color?: string;
  width?: number;
  y?: number;
  dash?: boolean;
  opacity?: number;
  speed?: number;
  smooth?: number;
}

/** A glowing, animated route ribbon lying on the aisle graph (no picker character required). */
export class Ribbon {
  readonly mesh: THREE.Mesh;
  readonly length: number;
  readonly uniforms: Record<string, THREE.IUniform>;

  constructor(points: Point2[], options: RibbonOptions = {}) {
    const { color = '#2f7cf6', width = 0.45, y = 0.08, dash = false, opacity = 1, speed = 5, smooth = 2 } = options;
    const smoothed = chaikin(dedupe(points), smooth);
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
    this.uniforms = {
      uColor: { value: new THREE.Color(color) },
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uLen: { value: accumulated },
      uOpacity: { value: opacity },
      uDash: { value: dash ? 1 : 0 },
      uHead: { value: 0.9 },
      uSpeed: { value: speed },
    };
    this.mesh = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({ vertexShader: RIBBON_VERTEX, fragmentShader: RIBBON_FRAGMENT, uniforms: this.uniforms, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide }),
    );
    this.mesh.renderOrder = 20;
    this.mesh.frustumCulled = false;
  }
  setProgress(progress: number) {
    this.uniforms.uProgress.value = progress;
  }
}

function createPinTexture(label: string, color: string): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d') as CanvasRenderingContext2D;
  context.beginPath();
  context.arc(size / 2, size / 2 - 8, 46, 0, Math.PI * 2);
  context.fillStyle = color;
  context.fill();
  context.lineWidth = 7;
  context.strokeStyle = '#ffffff';
  context.stroke();
  context.beginPath();
  context.moveTo(size / 2 - 14, size / 2 + 34);
  context.lineTo(size / 2, size - 6);
  context.lineTo(size / 2 + 14, size / 2 + 34);
  context.fillStyle = color;
  context.fill();
  context.fillStyle = '#ffffff';
  context.font = '800 54px "Sofia Sans Variable", system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(label, size / 2, size / 2 - 6);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export interface RouteStopMarker {
  x: number;
  z: number;
  /** y of the pin tip (top of the rack / bin) */
  y: number;
  label: string;
  color?: string;
}

interface PulseRing {
  mesh: THREE.Mesh;
  t: number;
  duration: number;
  size: number;
}

/** Hover/selection boxes, the "rack light" beam, pulse rings, route ribbons and numbered stop pins. */
export class VisualEffects {
  readonly group = new THREE.Group();
  private readonly hoverEdges: THREE.LineSegments;
  private readonly selectEdges: THREE.LineSegments;
  private readonly hoverFill: THREE.Mesh;
  private readonly selectFill: THREE.Mesh;
  private readonly beam = new THREE.Group();
  private readonly beamUniforms: Record<string, THREE.IUniform>;
  private readonly sharedGeometries: THREE.BufferGeometry[] = [];
  private readonly ringGeometry = new THREE.RingGeometry(0.8, 1, 48).rotateX(-Math.PI / 2);
  private readonly pulses: PulseRing[] = [];
  private readonly ribbons = new Set<Ribbon>();
  private stopObjects: THREE.Object3D[] = [];
  private time = 0;
  private beamTime = 0;
  private ribbonProgress = new Map<Ribbon, number>();

  constructor(parent: THREE.Object3D) {
    parent.add(this.group);
    const boxGeometry = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const edgeGeometry = new THREE.EdgesGeometry(boxGeometry);
    this.sharedGeometries.push(boxGeometry, edgeGeometry, this.ringGeometry);
    const makeEdges = (color: string, opacity: number) => {
      const lines = new THREE.LineSegments(edgeGeometry, new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false }));
      lines.renderOrder = 30;
      lines.visible = false;
      this.group.add(lines);
      return lines;
    };
    this.hoverEdges = makeEdges('#1d4ed8', 0.85);
    this.selectEdges = makeEdges('#2f7cf6', 1);
    const makeFill = (color: string, opacity: number, order: number, depthTest: boolean) => {
      const mesh = new THREE.Mesh(boxGeometry, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest, depthWrite: false }));
      mesh.renderOrder = order;
      mesh.visible = false;
      this.group.add(mesh);
      return mesh;
    };
    this.selectFill = makeFill('#2f7cf6', 0.25, 29, false);
    this.hoverFill = makeFill('#3b82f6', 0.1, 28, true);

    this.beamUniforms = { uColor: { value: new THREE.Color('#2f7cf6') }, uTime: { value: 0 }, uOpacity: { value: 0 } };
    const beamMaterial = new THREE.ShaderMaterial({ vertexShader: BEAM_VERTEX, fragmentShader: BEAM_FRAGMENT, uniforms: this.beamUniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const beamGeometry = new THREE.PlaneGeometry(1.6, 18).translate(0, 9, 0);
    this.sharedGeometries.push(beamGeometry);
    const planeA = new THREE.Mesh(beamGeometry, beamMaterial);
    const planeB = new THREE.Mesh(beamGeometry, beamMaterial);
    planeB.rotation.y = Math.PI / 2;
    this.beam.add(planeA, planeB);
    this.beam.visible = false;
    this.beam.renderOrder = 25;
    this.group.add(this.beam);
  }

  private fitBox(object: THREE.Object3D, bin: BinSlot, pad: number) {
    object.position.set(bin.cx, bin.y0 - 0.02, bin.cz);
    object.scale.set(bin.width + 0.1 + pad, bin.height + pad, bin.depth + 0.1 + pad);
  }
  setHover(bin: BinSlot | null): void {
    this.hoverEdges.visible = this.hoverFill.visible = !!bin;
    if (bin) {
      this.fitBox(this.hoverEdges, bin, 0.08);
      this.fitBox(this.hoverFill, bin, 0.08);
    }
  }
  select(bin: BinSlot | null, withBeam = true): void {
    this.selectEdges.visible = this.selectFill.visible = !!bin;
    this.beam.visible = !!bin && withBeam;
    if (bin) {
      this.fitBox(this.selectEdges, bin, 0.14);
      this.fitBox(this.selectFill, bin, 0.14);
      if (withBeam) {
        this.beam.position.set(bin.cx, bin.y0 + bin.height, bin.cz);
        this.beamUniforms.uOpacity.value = 0;
        this.beamTime = 0;
      }
    }
  }

  pulse(x: number, z: number, options: { color?: string; size?: number; duration?: number; repeat?: number } = {}): void {
    const { color = '#2f7cf6', size = 5, duration = 1.6, repeat = 1 } = options;
    for (let index = 0; index < repeat; index++) {
      const mesh = new THREE.Mesh(this.ringGeometry, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, depthTest: false }));
      mesh.position.set(x, 0.06, z);
      mesh.renderOrder = 22;
      mesh.scale.setScalar(0.01);
      this.group.add(mesh);
      this.pulses.push({ mesh, t: -index * duration * 0.45, duration, size });
    }
  }

  addRibbon(ribbon: Ribbon, animateReveal = true): Ribbon {
    this.ribbons.add(ribbon);
    this.group.add(ribbon.mesh);
    this.ribbonProgress.set(ribbon, animateReveal ? 0 : 1);
    ribbon.setProgress(animateReveal ? 0 : 1);
    return ribbon;
  }
  clearRibbons(): void {
    for (const ribbon of this.ribbons) {
      this.group.remove(ribbon.mesh);
      ribbon.mesh.geometry.dispose();
      (ribbon.mesh.material as THREE.Material).dispose();
    }
    this.ribbons.clear();
    this.ribbonProgress.clear();
  }

  /** Numbered stop pins (floating marker + floor ring) for a pick route. */
  setStops(stops: RouteStopMarker[]): void {
    for (const object of this.stopObjects) disposeObject(object);
    this.stopObjects = [];
    for (const stop of stops) {
      const color = stop.color ?? '#2f7cf6';
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.85, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false }));
      ring.position.set(stop.x, 0.09, stop.z);
      ring.renderOrder = 23;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: createPinTexture(stop.label, color), depthTest: false, transparent: true }));
      sprite.scale.set(1.5, 1.5, 1);
      sprite.center.set(0.5, 0.05);
      sprite.position.set(stop.x, stop.y + 0.35, stop.z);
      sprite.renderOrder = 40;
      this.group.add(ring, sprite);
      this.stopObjects.push(ring, sprite);
    }
  }
  clearStops(): void {
    this.setStops([]);
  }

  update(dt: number): void {
    this.time += dt;
    for (const [ribbon, progress] of this.ribbonProgress) {
      const next = Math.min(1, progress + dt / Math.max(1.2, Math.min(3.5, ribbon.length / 18)));
      this.ribbonProgress.set(ribbon, next);
      ribbon.setProgress(next);
      ribbon.uniforms.uTime.value = this.time;
      ribbon.uniforms.uHead.value = next < 1 ? 0.9 : 0;
    }
    this.beamUniforms.uTime.value = this.time;
    if (this.beam.visible) {
      this.beamTime += dt;
      this.beamUniforms.uOpacity.value = Math.min(1, this.beamTime * 1.5) * (0.75 + 0.25 * Math.sin(this.time * 3));
    }
    if (this.selectEdges.visible) {
      const k = 0.55 + 0.45 * Math.sin(this.time * 4.2);
      (this.selectEdges.material as THREE.LineBasicMaterial).opacity = 0.6 + 0.4 * k;
      (this.selectFill.material as THREE.MeshBasicMaterial).opacity = 0.12 + 0.2 * k;
    }
    for (let index = this.pulses.length - 1; index >= 0; index--) {
      const pulse = this.pulses[index];
      pulse.t += dt;
      if (pulse.t < 0) continue;
      const u = pulse.t / pulse.duration;
      if (u >= 1) {
        this.group.remove(pulse.mesh);
        (pulse.mesh.material as THREE.Material).dispose();
        this.pulses.splice(index, 1);
        continue;
      }
      pulse.mesh.scale.setScalar(0.2 + pulse.size * (1 - Math.pow(1 - u, 3)));
      (pulse.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - u) * 0.9;
    }
  }

  dispose(): void {
    this.clearRibbons();
    this.clearStops();
    for (const pulse of this.pulses) (pulse.mesh.material as THREE.Material).dispose();
    this.pulses.length = 0;
    for (const object of [this.hoverEdges, this.selectEdges]) (object.material as THREE.Material).dispose();
    for (const object of [this.hoverFill, this.selectFill]) (object.material as THREE.Material).dispose();
    ((this.beam.children[0] as THREE.Mesh).material as THREE.Material).dispose();
    for (const geometry of this.sharedGeometries) geometry.dispose();
    this.group.removeFromParent();
  }
}
