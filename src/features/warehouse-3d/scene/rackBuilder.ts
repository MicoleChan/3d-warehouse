'use client';

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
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
// Racks
// ---------------------------------------------------------------------------------------------
const FRAME_COLORS = { post: '#8ea3c9', postLayoutOnly: '#b9c5db', board: '#d3ddf1', boardLayoutOnly: '#e3e9f4', plinth: '#9aabc9', sideA: '#2f7cf6', sideB: '#3b4658' };

function rackFrameGeometries(rack: RackBlock, parts: THREE.BufferGeometry[]): void {
  const layoutOnly = rack.spaceId === null;
  const postColor = layoutOnly ? FRAME_COLORS.postLayoutOnly : FRAME_COLORS.post;
  const boardColor = layoutOnly ? FRAME_COLORS.boardLayoutOnly : FRAME_COLORS.board;
  const x0 = rack.cx - rack.width / 2;
  const x1 = rack.cx + rack.width / 2;
  const z0 = rack.cz - rack.depth / 2;
  const z1 = rack.cz + rack.depth / 2;
  const top = rack.totalHeight - 0.1;
  const postSize = 0.07;
  // plinth + posts
  parts.push(boxFromExtents(x0, 0, z0, x1, 0.1, z1, FRAME_COLORS.plinth));
  for (const x of [x0 + postSize / 2, x1 - postSize / 2]) {
    for (const z of [z0 + postSize / 2, z1 - postSize / 2]) {
      parts.push(boxFromExtents(x - postSize / 2, 0.1, z - postSize / 2, x + postSize / 2, top, z + postSize / 2, postColor));
    }
  }
  // shelf boards (one per level, plus the top cap)
  for (let level = 0; level <= rack.levels; level++) {
    const y = 0.1 + level * rack.levelHeight;
    parts.push(boxFromExtents(x0 + 0.02, y - 0.04, z0 + 0.02, x1 - 0.02, y, z1 - 0.02, boardColor));
  }
  parts.push(boxFromExtents(x0, top, z0, x1, top + 0.1, z1, rack.capColor));

  // AB double-sided racks: blue accent strip on side A, dark slate strip on side B
  if (rack.isDoubleSided) {
    const splitAlongX = rack.width <= rack.depth;
    const aSign = rack.aSideAxis === 'east' || rack.aSideAxis === 'south' ? 1 : -1;
    for (const [side, sign, color] of [['A', aSign, FRAME_COLORS.sideA], ['B', -aSign, FRAME_COLORS.sideB]] as const) {
      void side;
      for (let level = 0; level < rack.levels; level++) {
        const y = 0.1 + level * rack.levelHeight + 0.01;
        if (splitAlongX) {
          const edge = rack.cx + sign * (rack.width / 2);
          parts.push(boxFromExtents(edge - 0.035, y, z0, edge + 0.035, y + 0.07, z1, color));
        } else {
          const edge = rack.cz + sign * (rack.depth / 2);
          parts.push(boxFromExtents(x0, y, edge - 0.035, x1, y + 0.07, edge + 0.035, color));
        }
      }
      // cap stripe so the side is readable from above
      const capY = top + 0.1;
      if (splitAlongX) {
        const centre = rack.cx + (sign * rack.width) / 4;
        parts.push(boxFromExtents(centre - rack.width / 4 + 0.05, capY, z0 + 0.05, centre + rack.width / 4 - 0.05, capY + 0.03, z1 - 0.05, color));
      } else {
        const centre = rack.cz + (sign * rack.depth) / 4;
        parts.push(boxFromExtents(x0 + 0.05, capY, centre - rack.depth / 4 + 0.05, x1 - 0.05, capY + 0.03, centre + rack.depth / 4 - 0.05, color));
      }
    }
  }
}

/** Builds a canvas atlas of rack labels and a single quad mesh that lays each label on top of its rack. */
function buildRackLabels(racks: RackBlock[]): THREE.Mesh | null {
  const labels = [...new Set(racks.filter((rack) => rack.kind === 'rack').map((rack) => rack.label))];
  if (!labels.length) return null;
  const cell = 128;
  const columns = Math.min(10, labels.length);
  const rows = Math.ceil(labels.length / columns);
  const canvas = document.createElement('canvas');
  canvas.width = columns * cell;
  canvas.height = rows * cell;
  const context = canvas.getContext('2d') as CanvasRenderingContext2D;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  labels.forEach((label, index) => {
    const x = (index % columns) * cell + cell / 2;
    const y = Math.floor(index / columns) * cell + cell / 2;
    context.font = `700 ${label.length > 5 ? 34 : 54}px "Martian Mono Variable", ui-monospace, monospace`;
    context.fillStyle = 'rgba(30, 48, 90, 0.82)';
    context.fillText(label, x, y);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const positions: number[] = [];
  const uvs: number[] = [];
  for (const rack of racks) {
    if (rack.kind !== 'rack') continue;
    const index = labels.indexOf(rack.label);
    const u0 = (index % columns) / columns;
    const v1 = 1 - Math.floor(index / columns) / rows;
    const du = 1 / columns;
    const dv = 1 / rows;
    const half = Math.min(rack.width, rack.depth, 2.2) / 2;
    const y = rack.totalHeight + 0.06;
    const { cx, cz } = rack;
    positions.push(cx - half, y, cz + half, cx + half, y, cz + half, cx + half, y, cz - half, cx - half, y, cz + half, cx + half, y, cz - half, cx - half, y, cz - half);
    uvs.push(u0, v1 - dv, u0 + du, v1 - dv, u0 + du, v1, u0, v1 - dv, u0 + du, v1, u0, v1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
  mesh.renderOrder = 4;
  return mesh;
}

export interface RackScene {
  group: THREE.Group;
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
      frameParts.push(boxFromExtents(rack.cx - 0.65, 0, rack.cz - 0.55, rack.cx + 0.65, 0.14, rack.cz + 0.55, '#cdb893'));
      frameParts.push(boxFromExtents(rack.cx - 0.65, 0.05, rack.cz - 0.12, rack.cx + 0.65, 0.09, rack.cz + 0.12, '#b79f78'));
    }
  }
  if (frameParts.length) {
    const frames = new THREE.Mesh(mergeColored(frameParts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.05 }));
    frames.castShadow = true;
    frames.receiveShadow = true;
    group.add(frames);
  }
  const labels = buildRackLabels(layout.racks);
  if (labels) group.add(labels);
  return { group };
}
