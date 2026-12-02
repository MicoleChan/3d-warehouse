'use client';

import * as THREE from 'three';
import type { FloorArea, FloorAreaKind, WarehouseLayout, WorldRect } from '../domain/warehouseLayout';
import { boxFromExtents, mergeColored } from './rackBuilder';

const AREA_FILL: Partial<Record<FloorAreaKind, string>> = {
  pallet_zone: '#ebe7df',
  return_area: '#f9e3e0',
  defective_return_area: '#f6d3cf',
  qa_area: '#dcebfb',
  receiving_dispatch_area: '#d9f0e4',
  staff_desk: '#e8e4f6',
  stairs: '#e6eaf2',
  printer: '#e6eaf2',
  electrical: '#fbecc9',
  computer_station: '#e8e4f6',
  corridor: '#f1f5fb',
  gate_label: '#ffffff',
  area: '#f3f6fb',
};
const WALL_HEIGHT = 2.2;

export interface FloorScene {
  group: THREE.Group;
}

function maxTextureSizeFor(layout: WarehouseLayout): number {
  return Math.max(layout.floor.width, layout.floor.depth);
}

/** Paints the crisp floor decal: zones, functional areas, corridors, aisle labels, doors and the annex strip. */
function paintFloorTexture(layout: WarehouseLayout, pixelsPerMeter: number): HTMLCanvasElement {
  const { floor } = layout;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(64, Math.round(floor.width * pixelsPerMeter));
  canvas.height = Math.max(64, Math.round(floor.depth * pixelsPerMeter));
  const context = canvas.getContext('2d') as CanvasRenderingContext2D;
  const toX = (x: number) => (x - (floor.cx - floor.width / 2)) * pixelsPerMeter;
  const toY = (z: number) => (z - (floor.cz - floor.depth / 2)) * pixelsPerMeter;
  const rectPath = (rect: WorldRect) => [toX(rect.cx - rect.width / 2), toY(rect.cz - rect.depth / 2), rect.width * pixelsPerMeter, rect.depth * pixelsPerMeter] as const;
  const fontFamily = '"Sofia Sans Variable", "Sofia Sans Condensed Variable", system-ui, sans-serif';

  // outside / base
  context.fillStyle = '#e6edf8';
  context.fillRect(0, 0, canvas.width, canvas.height);
  // building floor with a faint 5 m grid
  const [bx, by, bw, bh] = rectPath(layout.building);
  context.fillStyle = '#f7f9fd';
  context.fillRect(bx, by, bw, bh);
  context.strokeStyle = 'rgba(71, 98, 150, 0.07)';
  context.lineWidth = 1;
  for (let x = layout.building.cx - layout.building.width / 2; x <= layout.building.cx + layout.building.width / 2; x += 5) {
    context.beginPath();
    context.moveTo(toX(x), by);
    context.lineTo(toX(x), by + bh);
    context.stroke();
  }
  for (let z = layout.building.cz - layout.building.depth / 2; z <= layout.building.cz + layout.building.depth / 2; z += 5) {
    context.beginPath();
    context.moveTo(bx, toY(z));
    context.lineTo(bx + bw, toY(z));
    context.stroke();
  }

  // zones
  for (const zone of layout.zones) {
    const [x, y, w, h] = rectPath(zone);
    context.fillStyle = zone.tint;
    context.fillRect(x, y, w, h);
    context.strokeStyle = 'rgba(47, 124, 246, 0.45)';
    context.lineWidth = Math.max(2, pixelsPerMeter * 0.12);
    context.setLineDash([pixelsPerMeter * 0.8, pixelsPerMeter * 0.5]);
    context.strokeRect(x, y, w, h);
    context.setLineDash([]);
  }
  for (const zone of layout.zones) {
    const [x, y] = rectPath(zone);
    context.font = `800 ${pixelsPerMeter * 1.1}px ${fontFamily}`;
    context.fillStyle = 'rgba(31, 99, 216, 0.78)';
    context.textAlign = 'left';
    context.textBaseline = 'top';
    context.fillText(zone.label, x + pixelsPerMeter * 0.5, y + pixelsPerMeter * 0.4);
  }

  // functional areas
  const drawArea = (area: FloorArea) => {
    const [x, y, w, h] = rectPath(area);
    context.fillStyle = AREA_FILL[area.kind] ?? '#f3f6fb';
    context.fillRect(x, y, w, h);
    if (area.kind === 'area' || area.kind === 'corridor') return;
    context.strokeStyle = 'rgba(71, 98, 150, 0.35)';
    context.lineWidth = Math.max(1.5, pixelsPerMeter * 0.06);
    context.strokeRect(x, y, w, h);
    if (!area.label) return;
    context.fillStyle = 'rgba(40, 56, 92, 0.78)';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    const vertical = h > w * 1.6;
    const size = Math.max(pixelsPerMeter * 0.5, Math.min(pixelsPerMeter * 0.9, (vertical ? h : w) / (area.label.length * 0.62 + 1)));
    context.font = `700 ${size}px ${fontFamily}`;
    context.save();
    context.translate(x + w / 2, y + h / 2);
    if (vertical) context.rotate(-Math.PI / 2);
    context.fillText(area.label, 0, 0);
    context.restore();
  };
  for (const area of layout.areas) if (area.kind === 'area' || area.kind === 'corridor') drawArea(area);
  for (const area of layout.areas) if (area.kind !== 'area' && area.kind !== 'corridor') drawArea(area);

  // doors
  for (const door of layout.doors) {
    const [x, y, w, h] = rectPath(door);
    context.fillStyle = 'rgba(20, 160, 95, 0.28)';
    context.fillRect(x, y, w, h);
    context.strokeStyle = '#14a05f';
    context.lineWidth = Math.max(2, pixelsPerMeter * 0.1);
    context.strokeRect(x, y, w, h);
  }

  // aisle labels
  for (const label of layout.aisleLabels) {
    const x = toX(label.cx);
    const y = toY(label.cz);
    context.font = `700 ${pixelsPerMeter * 0.62}px ${fontFamily}`;
    const width = context.measureText(label.text).width + pixelsPerMeter * 0.6;
    const height = pixelsPerMeter * 0.95;
    context.fillStyle = 'rgba(255,255,255,0.92)';
    context.strokeStyle = 'rgba(47, 124, 246, 0.5)';
    context.lineWidth = 1.5;
    context.beginPath();
    context.roundRect(x - width / 2, y - height / 2, width, height, height / 2);
    context.fill();
    context.stroke();
    context.fillStyle = '#1f63d8';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(label.text, x, y + 1);
  }

  // annex strip for racks that the CAD drawing does not contain
  if (layout.annex) {
    const [x, y, w, h] = rectPath(layout.annex);
    context.fillStyle = '#eef1f8';
    context.fillRect(x, y, w, h);
    context.strokeStyle = 'rgba(71, 98, 150, 0.4)';
    context.lineWidth = Math.max(2, pixelsPerMeter * 0.08);
    context.setLineDash([pixelsPerMeter * 0.7, pixelsPerMeter * 0.5]);
    context.strokeRect(x + 2, y + 2, w - 4, h - 4);
    context.setLineDash([]);
    context.font = `700 ${pixelsPerMeter * 0.9}px ${fontFamily}`;
    context.fillStyle = 'rgba(71, 86, 114, 0.8)';
    context.textAlign = 'left';
    context.textBaseline = 'top';
    context.fillText('Annex · racks in master data but not drawn in the CAD floor plan', x + pixelsPerMeter * 0.8, y + pixelsPerMeter * 0.5);
  }
  return canvas;
}

/** Floor slab + decal texture, perimeter walls, columns, doorways and low equipment blocks. */
export function buildFloorAndShell(layout: WarehouseLayout, options: { anisotropy: number }): FloorScene {
  const group = new THREE.Group();
  group.name = `floor-${layout.code}`;
  const { floor } = layout;

  const pixelsPerMeter = Math.min(30, 4096 / maxTextureSizeFor(layout));
  const texture = new THREE.CanvasTexture(paintFloorTexture(layout, pixelsPerMeter));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = options.anisotropy;
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(floor.width, floor.depth).rotateX(-Math.PI / 2).translate(floor.cx, 0.002, floor.cz),
    new THREE.MeshStandardMaterial({ map: texture, roughness: 0.92, metalness: 0 }),
  );
  plane.receiveShadow = true;
  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(floor.width + 0.8, 0.5, floor.depth + 0.8).translate(floor.cx, -0.25, floor.cz),
    new THREE.MeshStandardMaterial({ color: '#c9d4e8', roughness: 0.95 }),
  );
  slab.receiveShadow = true;
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200).rotateX(-Math.PI / 2).translate(0, -0.52, 0), new THREE.MeshStandardMaterial({ color: '#e9eff8', roughness: 1 }));
  outer.receiveShadow = true;
  group.add(outer, slab, plane);

  const parts: THREE.BufferGeometry[] = [];
  // walls
  for (const wall of layout.walls) {
    const x0 = wall.cx - wall.width / 2;
    const x1 = wall.cx + wall.width / 2;
    const z0 = wall.cz - wall.depth / 2;
    const z1 = wall.cz + wall.depth / 2;
    parts.push(boxFromExtents(x0, 0, z0, x1, WALL_HEIGHT, z1, '#d5deef'));
    parts.push(boxFromExtents(x0 - 0.04, WALL_HEIGHT, z0 - 0.04, x1 + 0.04, WALL_HEIGHT + 0.08, z1 + 0.04, '#ffffff'));
  }
  // columns
  for (const column of layout.columns) {
    parts.push(boxFromExtents(column.cx - Math.min(column.width, 1.2) / 2, 0, column.cz - Math.min(column.depth, 1.2) / 2, column.cx + Math.min(column.width, 1.2) / 2, 4.2, column.cz + Math.min(column.depth, 1.2) / 2, '#b9c5dc'));
  }
  // doorways: frame + lintel
  for (const door of layout.doors) {
    const x0 = door.cx - door.width / 2;
    const x1 = door.cx + door.width / 2;
    const z0 = door.cz - door.depth / 2;
    const z1 = door.cz + door.depth / 2;
    for (const [px, pz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) parts.push(boxFromExtents(px - 0.1, 0, pz - 0.1, px + 0.1, 2.6, pz + 0.1, '#14a05f'));
    parts.push(boxFromExtents(x0 - 0.1, 2.6, z0 - 0.1, x1 + 0.1, 2.78, z1 + 0.1, '#14a05f'));
  }
  // low equipment blocks
  for (const area of layout.areas) {
    const x0 = area.cx - area.width / 2 + 0.1;
    const x1 = area.cx + area.width / 2 - 0.1;
    const z0 = area.cz - area.depth / 2 + 0.1;
    const z1 = area.cz + area.depth / 2 - 0.1;
    switch (area.kind) {
      case 'staff_desk':
      case 'computer_station':
        parts.push(boxFromExtents(x0, 0, z0, x1, 0.76, z1, '#b9aee8'));
        break;
      case 'qa_area':
        parts.push(boxFromExtents(x0, 0, z0, x1, 0.5, z1, '#a9c8ee'));
        break;
      case 'printer':
        parts.push(boxFromExtents(x0, 0, z0, x1, 0.9, z1, '#c6cfdf'));
        break;
      case 'electrical':
        parts.push(boxFromExtents(x0, 0, z0, x1, 1.9, z1, '#e8b94d'));
        break;
      case 'stairs': {
        const steps = 6;
        const alongZ = area.depth >= area.width;
        for (let step = 0; step < steps; step++) {
          const t0 = step / steps;
          const t1 = (step + 1) / steps;
          if (alongZ) parts.push(boxFromExtents(x0, 0, z0 + (z1 - z0) * t0, x1, 0.3 * (step + 1), z0 + (z1 - z0) * t1, '#cbd4e6'));
          else parts.push(boxFromExtents(x0 + (x1 - x0) * t0, 0, z0, x0 + (x1 - x0) * t1, 0.3 * (step + 1), z1, '#cbd4e6'));
        }
        break;
      }
      case 'receiving_dispatch_area':
        parts.push(boxFromExtents(x0, 0, z0, x1, 0.05, z1, '#7fd2a8'));
        break;
      default:
        break;
    }
  }
  if (parts.length) {
    const details = new THREE.Mesh(mergeColored(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.03 }));
    details.castShadow = true;
    details.receiveShadow = true;
    group.add(details);
  }
  return { group };
}
