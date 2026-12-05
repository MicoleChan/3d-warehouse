'use client';

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getLevelStock } from '../domain/warehouseAnalytics';
import type { RackBlock, WarehouseLayout } from '../domain/warehouseLayout';

// ---------------------------------------------------------------------------------------------
// Shared geometry helpers (merged, vertex-coloured geometry = one draw call per object type)
// ---------------------------------------------------------------------------------------------
const tempColor = new THREE.Color();

export function paintGeometry(geometry: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  tempColor.set(hex);
  const vertexCount = geometry.attributes.position.count;
  const colors = new Float32Array(vertexCount * 3);
  for (let index = 0; index < vertexCount; index++) {
    colors[index * 3] = tempColor.r;
    colors[index * 3 + 1] = tempColor.g;
    colors[index * 3 + 2] = tempColor.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** Box defined by extents (x0..x1, y0..y1, z0..z1). */
export function boxFromExtents(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, hex: string): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
  geometry.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return paintGeometry(geometry, hex);
}

export function cylinderGeometry(radius: number, height: number, x: number, y: number, z: number, hex: string, axis: 'x' | 'y' | 'z' = 'y', segments = 12): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(radius, radius, height, segments);
  if (axis === 'x') geometry.rotateZ(Math.PI / 2);
  if (axis === 'z') geometry.rotateX(Math.PI / 2);
  geometry.translate(x, y, z);
  return paintGeometry(geometry, hex);
}

export function sphereGeometry(radius: number, x: number, y: number, z: number, hex: string): THREE.BufferGeometry {
  const geometry = new THREE.SphereGeometry(radius, 12, 8);
  geometry.translate(x, y, z);
  return paintGeometry(geometry, hex);
}

export function mergeColored(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = list.map((geometry) => (geometry.index ? geometry.toNonIndexed() : geometry));
  const merged = mergeGeometries(flat, false);
  merged.computeBoundingSphere();
  return merged;
}

/** Soft round blob texture for fake contact shadows and glows. */
export function createBlobTexture(size = 128, inner = 0): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d') as CanvasRenderingContext2D;
  const gradient = context.createRadialGradient(size / 2, size / 2, size * inner, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.5, 'rgba(255,255,255,0.45)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Frees every geometry, material and texture below `root` and detaches it from its parent. */
export function disposeObject(root: THREE.Object3D): void {
  root.traverse((object) => {
    const renderable = object as THREE.Mesh;
    renderable.geometry?.dispose();
    const materials = Array.isArray(renderable.material) ? renderable.material : renderable.material ? [renderable.material] : [];
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) value.dispose();
      }
      material.dispose();
    }
    (object as THREE.InstancedMesh).dispose?.();
  });
  root.removeFromParent();
}

// ---------------------------------------------------------------------------------------------
// Open industrial pallet racks (no coplanar plinth/shelf Z-fighting, no opaque roof caps)
// ---------------------------------------------------------------------------------------------
const FRAME_COLORS = {
  post: '#5c82d6',
  postLayoutOnly: '#b4c1d8',
  footpad: '#e6b83a',
  beam: '#a5b9e0',
  beamLayoutOnly: '#d5deef',
  board: '#e3eaf7',
  boardLayoutOnly: '#eef2f9',
  sideA: '#2f7cf6',
  sideB: '#334155',
};

function rackFrameGeometries(rack: RackBlock, parts: THREE.BufferGeometry[]): void {
  const layoutOnly = rack.spaceId === null;
  const postColor = layoutOnly ? FRAME_COLORS.postLayoutOnly : FRAME_COLORS.post;
  const beamColor = layoutOnly ? FRAME_COLORS.beamLayoutOnly : FRAME_COLORS.beam;
  const boardColor = layoutOnly ? FRAME_COLORS.boardLayoutOnly : FRAME_COLORS.board;
  const x0 = rack.cx - rack.width / 2;
  const x1 = rack.cx + rack.width / 2;
  const z0 = rack.cz - rack.depth / 2;
  const z1 = rack.cz + rack.depth / 2;
  const top = rack.totalHeight;
  const postSize = 0.065;

  // 4 corner uprights starting strictly above floor y=0 (at y=0.015) + corner footpads (no full-floor plinth)
  for (const x of [x0 + postSize / 2, x1 - postSize / 2]) {
    for (const z of [z0 + postSize / 2, z1 - postSize / 2]) {
      parts.push(boxFromExtents(x - postSize / 2, 0.015, z - postSize / 2, x + postSize / 2, top, z + postSize / 2, postColor));
      if (!layoutOnly) {
        parts.push(boxFromExtents(x - postSize * 0.85, 0.015, z - postSize * 0.85, x + postSize * 0.85, 0.055, z + postSize * 0.85, FRAME_COLORS.footpad));
      }
    }
  }

  // Open top perimeter tie-beams (keeps top open so shelf contents and aisle geometry stay readable)
  const railH = 0.045;
  parts.push(boxFromExtents(x0, top - railH, z0, x1, top, z0 + 0.045, postColor));
  parts.push(boxFromExtents(x0, top - railH, z1 - 0.045, x1, top, z1, postColor));
  parts.push(boxFromExtents(x0, top - railH, z0, x0 + 0.045, top, z1, postColor));
  parts.push(boxFromExtents(x1 - 0.045, top - railH, z0, x1, top, z1, postColor));

  // Thin shelf decks starting at y=0.08 (no coplanar overlap with floor y=0 or other levels)
  const deckThickness = Math.min(0.022, rack.levelHeight * 0.18);
  const beamHeight = Math.min(0.04, rack.levelHeight * 0.22);
  for (let level = 0; level < rack.levelCount; level++) {
    const yBottom = 0.08 + level * rack.levelHeight;
    const yTop = yBottom + deckThickness;
    // Slight inset inside uprights so posts frame the shelf cleanly
    parts.push(boxFromExtents(x0 + 0.055, yBottom, z0 + 0.055, x1 - 0.055, yTop, z1 - 0.055, boardColor));
    // Front/back longitudinal beams (drawn on every level up to 10 levels, or every 2nd level on 12..20-level high-density racks)
    const openNorthSouth = rack.hasExplicitFace ? (rack.aSideAxis === 'north' || rack.aSideAxis === 'south') : rack.width >= rack.depth;
    if (rack.levelCount <= 10 || level % 2 === 0) {
      if (openNorthSouth) {
        parts.push(boxFromExtents(x0 + 0.02, yBottom - beamHeight * 0.4, z0 + 0.01, x1 - 0.02, yTop, z0 + 0.05, beamColor));
        parts.push(boxFromExtents(x0 + 0.02, yBottom - beamHeight * 0.4, z1 - 0.05, x1 - 0.02, yTop, z1 - 0.01, beamColor));
      } else {
        parts.push(boxFromExtents(x0 + 0.01, yBottom - beamHeight * 0.4, z0 + 0.02, x0 + 0.05, yTop, z1 - 0.02, beamColor));
        parts.push(boxFromExtents(x1 - 0.05, yBottom - beamHeight * 0.4, z0 + 0.02, x1 - 0.01, yTop, z1 - 0.02, beamColor));
      }
    }
  }

  // AB double-sided racks: slim coloured side rails along A (blue) and B (slate) edges without covering top labels
  if (rack.isDoubleSided) {
    const splitAlongX = rack.hasExplicitFace ? (rack.aSideAxis === 'west' || rack.aSideAxis === 'east') : rack.width <= rack.depth;
    const aSign = rack.aSideAxis === 'east' || rack.aSideAxis === 'south' ? 1 : -1;
    for (const [sign, color] of [[aSign, FRAME_COLORS.sideA], [-aSign, FRAME_COLORS.sideB]] as const) {
      if (splitAlongX) {
        const edge = rack.cx + sign * (rack.width / 2);
        parts.push(boxFromExtents(edge - 0.03, top - 0.06, z0 + 0.02, edge + 0.03, top + 0.015, z1 - 0.02, color));
        parts.push(boxFromExtents(edge - 0.025, 0.08, z0 + 0.02, edge + 0.025, 0.14, z1 - 0.02, color));
      } else {
        const edge = rack.cz + sign * (rack.depth / 2);
        parts.push(boxFromExtents(x0 + 0.02, top - 0.06, edge - 0.03, x1 - 0.02, top + 0.015, edge + 0.03, color));
        parts.push(boxFromExtents(x0 + 0.02, 0.08, edge - 0.025, x1 - 0.02, 0.14, edge + 0.025, color));
      }
    }
  }
}

function floorPalletGeometries(rack: RackBlock, parts: THREE.BufferGeometry[], isEmpty: boolean): void {
  const hw = 0.64;
  const hd = 0.54;
  const { cx, cz } = rack;
  const runnerXs: [number, number] = [cx - hw, cx + hw];
  const skidZs = [cz - hd + 0.055, cz, cz + hd - 0.055];
  const blockXs = [cx - hw + 0.06, cx, cx + hw - 0.06];

  // 3 bottom runner skids (X direction)
  for (const zc of skidZs) {
    parts.push(boxFromExtents(runnerXs[0], 0.014, zc - 0.052, runnerXs[1], 0.036, zc + 0.052, '#b49263'));
  }
  // 9 corner/center spacer blocks
  for (const xc of blockXs) {
    for (const zc of skidZs) {
      parts.push(boxFromExtents(xc - 0.058, 0.036, zc - 0.052, xc + 0.058, 0.098, zc + 0.052, '#937045'));
    }
  }
  // 3 stringer boards (Z direction)
  for (const xc of blockXs) {
    parts.push(boxFromExtents(xc - 0.052, 0.098, cz - hd, xc + 0.052, 0.118, cz + hd, '#be9d6d'));
  }
  // 5 top deck slats (X direction, gapped planks)
  for (const dz of [-0.46, -0.23, 0, 0.23, 0.46]) {
    parts.push(boxFromExtents(runnerXs[0], 0.118, cz + dz - 0.072, runnerXs[1], 0.142, cz + dz + 0.072, '#d9be92'));
  }

  // Painted floor bay L-corner locator brackets (no solid floating blue cube)
  const bx = hw + 0.06;
  const bz = hd + 0.06;
  const leg = 0.2;
  const stripe = 0.038;
  const cornerColor = isEmpty ? '#3b82f6' : '#d4a72c';
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const xEdge = cx + sx * bx;
      const zEdge = cz + sz * bz;
      parts.push(
        boxFromExtents(
          sx > 0 ? xEdge - leg : xEdge,
          0.012,
          sz > 0 ? zEdge - stripe : zEdge,
          sx > 0 ? xEdge : xEdge + leg,
          0.016,
          sz > 0 ? zEdge : zEdge + stripe,
          cornerColor,
        ),
      );
      parts.push(
        boxFromExtents(
          sx > 0 ? xEdge - stripe : xEdge,
          0.012,
          sz > 0 ? zEdge - leg : zEdge,
          sx > 0 ? xEdge : xEdge + stripe,
          0.016,
          sz > 0 ? zEdge : zEdge + leg,
          cornerColor,
        ),
      );
    }
  }
}

function splitDoubleSidedLabel(rack: RackBlock): [string, string] | null {
  if (!rack.isDoubleSided) return null;
  const aMatch = /\b(A\d+)\b/.exec(rack.label);
  const bMatch = /\b(B\d+)\b/.exec(rack.label);
  if (!aMatch || !bMatch) return null;
  return [aMatch[1], bMatch[1]];
}

/** Builds a crisp high-contrast 4:3 pill-label atlas laid over each rack along its longest edge, auto-orienting to the camera. */
function buildRackLabels(racks: RackBlock[]): { mesh: THREE.Mesh; updateOrientation: (azimuth: number) => void } | null {
  const isEmptyFloorSpot = (rack: RackBlock) =>
    rack.kind === 'floorSpot' && rack.levels.every((level) => getLevelStock(level.spaceId).quantity === 0);

  const labelSet = new Set<string>();
  for (const rack of racks) {
    if (rack.kind !== 'rack' && !isEmptyFloorSpot(rack)) continue;
    const split = splitDoubleSidedLabel(rack);
    if (split) {
      labelSet.add(split[0]);
      labelSet.add(split[1]);
    } else {
      labelSet.add(rack.label);
    }
  }
  const labels = [...labelSet];
  if (!labels.length) return null;
  const cellW = 160;
  const cellH = 120;
  const columns = Math.min(10, labels.length);
  const rows = Math.ceil(labels.length / columns);
  const canvas = document.createElement('canvas');
  canvas.width = columns * cellW;
  canvas.height = rows * cellH;
  const context = canvas.getContext('2d') as CanvasRenderingContext2D;
  context.textAlign = 'center';
  context.textBaseline = 'middle';

  labels.forEach((label, index) => {
    const cx = (index % columns) * cellW + cellW / 2;
    const cy = Math.floor(index / columns) * cellH + cellH / 2;
    const padX = 12;
    const padY = 12;
    const isSideA = /^A\d+$/.test(label);
    const isSideB = /^B\d+$/.test(label);
    context.fillStyle = 'rgba(255, 255, 255, 0.92)';
    context.strokeStyle = isSideA ? 'rgba(2, 132, 199, 0.55)' : isSideB ? 'rgba(30, 41, 59, 0.55)' : 'rgba(100, 116, 148, 0.5)';
    context.lineWidth = 3;
    context.beginPath();
    context.roundRect((index % columns) * cellW + padX, Math.floor(index / columns) * cellH + padY, cellW - padX * 2, cellH - padY * 2, 22);
    context.fill();
    context.stroke();
    const fontSize = label.length > 5 ? 30 : label.length > 3 ? 38 : 44;
    context.font = `700 ${fontSize}px "SF Mono", Menlo, Monaco, "Cascadia Mono", Consolas, ui-monospace, monospace`;
    context.fillStyle = isSideA ? '#0369a1' : isSideB ? '#1e293b' : '#1b2b4b';
    context.fillText(label, cx, cy + 1);
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  const positions: number[] = [];
  const labelMetas: { isTall: boolean; u0: number; v0: number; u1: number; v1: number }[] = [];
  const du = 1 / columns;
  const dv = 1 / rows;
  const pushLabelQuad = (label: string, cx: number, cz: number, y: number, spanW: number, spanD: number, isDoubleHalf: boolean) => {
    const index = labels.indexOf(label);
    const u0 = (index % columns) / columns;
    const v1 = 1 - Math.floor(index / columns) / rows;
    const v0 = v1 - dv;
    const u1 = u0 + du;
    const isTall = spanD > spanW * 1.25;
    const majorSpan = isTall ? spanD : spanW;
    const minorSpan = isTall ? spanW : spanD;
    const minorFill = isDoubleHalf ? 0.82 : 0.86;
    const scale = Math.min((majorSpan * 0.86) / 4, (minorSpan * minorFill) / 3, 0.36);
    const halfMajor = (scale * 4) / 2;
    const halfMinor = (scale * 3) / 2;
    const hx = isTall ? halfMinor : halfMajor;
    const hz = isTall ? halfMajor : halfMinor;
    // CCW from above (+Y): SW, SE, NE then SW, NE, NW
    positions.push(
      cx - hx, y, cz + hz,
      cx + hx, y, cz + hz,
      cx + hx, y, cz - hz,
      cx - hx, y, cz + hz,
      cx + hx, y, cz - hz,
      cx - hx, y, cz - hz,
    );
    labelMetas.push({ isTall, u0, v0, u1, v1 });
  };

  for (const rack of racks) {
    if (rack.kind !== 'rack' && !isEmptyFloorSpot(rack)) continue;
    const y = rack.kind === 'floorSpot' ? rack.totalHeight + 0.015 : rack.totalHeight + 0.035;
    const split = splitDoubleSidedLabel(rack);
    if (split) {
      const splitAlongX = rack.hasExplicitFace ? (rack.aSideAxis === 'west' || rack.aSideAxis === 'east') : rack.width <= rack.depth;
      const aSign = rack.aSideAxis === 'east' || rack.aSideAxis === 'south' ? 1 : -1;
      const [labelA, labelB] = split;
      if (splitAlongX) {
        const offset = rack.width * 0.26;
        pushLabelQuad(labelA, rack.cx + aSign * offset, rack.cz, y, rack.width / 2, rack.depth, true);
        pushLabelQuad(labelB, rack.cx - aSign * offset, rack.cz, y, rack.width / 2, rack.depth, true);
      } else {
        const offset = rack.depth * 0.26;
        pushLabelQuad(labelA, rack.cx, rack.cz + aSign * offset, y, rack.width, rack.depth / 2, true);
        pushLabelQuad(labelB, rack.cx, rack.cz - aSign * offset, y, rack.width, rack.depth / 2, true);
      }
    } else {
      pushLabelQuad(rack.label, rack.cx, rack.cz, y, rack.width, rack.depth, false);
    }
  }
  const uvs = new Float32Array(labelMetas.length * 12);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const uvAttr = new THREE.BufferAttribute(uvs, 2);
  geometry.setAttribute('uv', uvAttr);

  let lastFlipH: boolean | null = null;
  let lastFlipV: boolean | null = null;
  const updateOrientation = (azimuth: number) => {
    const flipH = Math.cos(azimuth) < 0;
    const flipV = Math.sin(azimuth) < 0;
    if (flipH === lastFlipH && flipV === lastFlipV) return;
    lastFlipH = flipH;
    lastFlipV = flipV;
    let offset = 0;
    for (const meta of labelMetas) {
      const { isTall, u0, v0, u1, v1 } = meta;
      let swU: number, swV: number, seU: number, seV: number, neU: number, neV: number, nwU: number, nwV: number;
      if (!isTall) {
        if (!flipH) {
          swU = u0; swV = v0; seU = u1; seV = v0; neU = u1; neV = v1; nwU = u0; nwV = v1;
        } else {
          swU = u1; swV = v1; seU = u0; seV = v1; neU = u0; neV = v0; nwU = u1; nwV = v0;
        }
      } else if (!flipV) {
        swU = u0; swV = v1; seU = u0; seV = v0; neU = u1; neV = v0; nwU = u1; nwV = v1;
      } else {
        swU = u1; swV = v0; seU = u1; seV = v1; neU = u0; neV = v1; nwU = u0; nwV = v0;
      }
      uvs[offset++] = swU; uvs[offset++] = swV;
      uvs[offset++] = seU; uvs[offset++] = seV;
      uvs[offset++] = neU; uvs[offset++] = neV;
      uvs[offset++] = swU; uvs[offset++] = swV;
      uvs[offset++] = neU; uvs[offset++] = neV;
      uvs[offset++] = nwU; uvs[offset++] = nwV;
    }
    uvAttr.needsUpdate = true;
  };
  updateOrientation(0.58);

  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
  );
  mesh.renderOrder = 4;
  return { mesh, updateOrientation };
}

export interface RackScene {
  group: THREE.Group;
  updateOrientation: (azimuth: number) => void;
}

/** Racks, AB side accents, pallet bases and rack-number labels for one warehouse. */
export function buildRacks(layout: WarehouseLayout): RackScene {
  const group = new THREE.Group();
  group.name = `racks-${layout.code}`;
  const frameParts: THREE.BufferGeometry[] = [];
  for (const rack of layout.racks) {
    if (rack.kind === 'rack') {
      rackFrameGeometries(rack, frameParts);
    } else {
      const isEmpty = rack.levels.every((level) => getLevelStock(level.spaceId).quantity === 0);
      floorPalletGeometries(rack, frameParts, isEmpty);
    }
  }
  if (frameParts.length) {
    const frames = new THREE.Mesh(mergeColored(frameParts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.06 }));
    frames.castShadow = true;
    frames.receiveShadow = true;
    group.add(frames);
  }
  const labels = buildRackLabels(layout.racks);
  if (labels) group.add(labels.mesh);
  return {
    group,
    updateOrientation: labels ? labels.updateOrientation : () => undefined,
  };
}
