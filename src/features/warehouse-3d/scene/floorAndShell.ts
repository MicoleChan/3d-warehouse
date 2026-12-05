'use client';

import * as THREE from 'three';
import type { FloorArea, FloorAreaKind, WarehouseLayout, WorldRect } from '../domain/warehouseLayout';
import { boxFromExtents, mergeColored } from './rackBuilder';

const AREA_FILL: Partial<Record<FloorAreaKind, string>> = {
  pallet_zone: '#ebe7df',
  return_area: '#f9e5e2',
  defective_return_area: '#f6d6d2',
  qa_area: '#e4effc',
  receiving_dispatch_area: '#dcf2e7',
  stairs: '#e7ebf3',
  printer: '#e8ecf4',
  electrical: '#e2e8f0',
  workbench: '#fdf6d6',
  window_bay: '#eef5ff',
  corridor: '#f2f6fc',
  gate_label: '#ffffff',
  area: '#eef2f9',
};
/** Sleek cutaway architectural wall height so walls frame the floor plan without occluding racks. */
const WALL_HEIGHT = 0.36;

export interface FloorScene {
  group: THREE.Group;
}

function maxTextureSizeFor(layout: WarehouseLayout): number {
  return Math.max(layout.floor.width, layout.floor.depth);
}

/** Paints the crisp floor decal: zones, functional areas, corridors, aisle labels and clean door thresholds. */
function paintFloorTexture(layout: WarehouseLayout, pixelsPerMeter: number): HTMLCanvasElement {
  const { floor } = layout;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(64, Math.round(floor.width * pixelsPerMeter));
  canvas.height = Math.max(64, Math.round(floor.depth * pixelsPerMeter));
  const context = canvas.getContext('2d') as CanvasRenderingContext2D;
  const toX = (x: number) => (x - (floor.cx - floor.width / 2)) * pixelsPerMeter;
  const toY = (z: number) => (z - (floor.cz - floor.depth / 2)) * pixelsPerMeter;
  const rectPath = (rect: WorldRect) => [toX(rect.cx - rect.width / 2), toY(rect.cz - rect.depth / 2), rect.width * pixelsPerMeter, rect.depth * pixelsPerMeter] as const;
  const fontFamily = '-apple-system, BlinkMacSystemFont, "Segoe UI Variable", "Segoe UI", "PingFang SC", "Microsoft YaHei UI", sans-serif';

  context.fillStyle = '#e6edf8';
  context.fillRect(0, 0, canvas.width, canvas.height);

  // building floor with a subtle 5 m structural grid
  const [bx, by, bw, bh] = rectPath(layout.building);
  context.fillStyle = '#f8fafe';
  context.fillRect(bx, by, bw, bh);
  context.strokeStyle = 'rgba(71, 98, 150, 0.065)';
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

  // floor zones (light logical zone tints such as W05 upper/lower W06-palette areas)
  for (const area of layout.areas) {
    if (area.kind !== 'floor_zone') continue;
    const [x, y, w, h] = rectPath(area);
    context.fillStyle = area.fill ?? '#eaf0fa';
    context.fillRect(x, y, w, h);
  }

  // zones
  for (const zone of layout.zones) {
    const [x, y, w, h] = rectPath(zone);
    context.fillStyle = zone.tint;
    context.fillRect(x, y, w, h);
    context.strokeStyle = 'rgba(47, 124, 246, 0.4)';
    context.lineWidth = Math.max(2, pixelsPerMeter * 0.1);
    context.setLineDash([pixelsPerMeter * 0.8, pixelsPerMeter * 0.5]);
    context.strokeRect(x, y, w, h);
    context.setLineDash([]);
  }
  const ZONE_TAB_COLORS: Record<string, { ink: string; border: string }> = {
    'W06.Z01': { ink: '#1d4ed8', border: 'rgba(59, 130, 246, 0.45)' },
    'W06.Z02': { ink: '#15803d', border: 'rgba(34, 197, 94, 0.45)' },
    'W06.Z03': { ink: '#b45309', border: 'rgba(217, 119, 6, 0.45)' },
    'W06.Z04': { ink: '#a21caf', border: 'rgba(192, 38, 211, 0.42)' },
    'W06.Z05': { ink: '#334155', border: 'rgba(100, 116, 139, 0.48)' },
  };
  for (const zone of layout.zones) {
    const [x, y, , h] = rectPath(zone);
    context.font = `800 ${pixelsPerMeter * 0.86}px ${fontFamily}`;
    const textW = context.measureText(zone.label).width;
    const boxW = Math.max(pixelsPerMeter * 2.4, textW + pixelsPerMeter * 0.85);
    const boxH = pixelsPerMeter * 1.4;
    const r = pixelsPerMeter * 0.26;
    const seam = pixelsPerMeter * 0.14;
    const isNorthWing = zone.cz < layout.building.cz;
    const bx0 = x;
    const by0 = isNorthWing ? y + h : y - boxH;
    const palette = ZONE_TAB_COLORS[zone.zoneCode] ?? { ink: '#1f63d8', border: 'rgba(47, 124, 246, 0.45)' };

    context.fillStyle = zone.tint;
    context.beginPath();
    if (isNorthWing) {
      context.roundRect(bx0, by0 - seam, boxW, boxH + seam, [0, 0, r, r]);
    } else {
      context.roundRect(bx0, by0, boxW, boxH + seam, [r, r, 0, 0]);
    }
    context.fill();

    context.strokeStyle = palette.border;
    context.lineWidth = Math.max(1.5, pixelsPerMeter * 0.06);
    context.beginPath();
    if (isNorthWing) {
      context.moveTo(bx0, by0);
      context.lineTo(bx0, by0 + boxH - r);
      context.arcTo(bx0, by0 + boxH, bx0 + r, by0 + boxH, r);
      context.lineTo(bx0 + boxW - r, by0 + boxH);
      context.arcTo(bx0 + boxW, by0 + boxH, bx0 + boxW, by0 + boxH - r, r);
      context.lineTo(bx0 + boxW, by0);
    } else {
      context.moveTo(bx0, by0 + boxH);
      context.lineTo(bx0, by0 + r);
      context.arcTo(bx0, by0, bx0 + r, by0, r);
      context.lineTo(bx0 + boxW - r, by0);
      context.arcTo(bx0 + boxW, by0, bx0 + boxW, by0 + r, r);
      context.lineTo(bx0 + boxW, by0 + boxH);
    }
    context.stroke();

    context.fillStyle = palette.ink;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(zone.label, bx0 + boxW / 2, by0 + boxH / 2 + 1);
  }

  const drawRedThreshold = (x: number, y: number, w: number, h: number) => {
    context.fillStyle = 'rgba(239, 108, 108, 0.08)';
    context.fillRect(x, y, w, h);
    context.strokeStyle = 'rgba(229, 115, 115, 0.58)';
    context.lineWidth = Math.max(1.4, pixelsPerMeter * 0.055);
    context.setLineDash([pixelsPerMeter * 0.36, pixelsPerMeter * 0.24]);
    context.beginPath();
    if (h > w) {
      context.moveTo(x + w * 0.25, y);
      context.lineTo(x + w * 0.25, y + h);
      context.moveTo(x + w * 0.75, y);
      context.lineTo(x + w * 0.75, y + h);
    } else {
      context.moveTo(x, y + h * 0.25);
      context.lineTo(x + w, y + h * 0.25);
      context.moveTo(x, y + h * 0.75);
      context.lineTo(x + w, y + h * 0.75);
    }
    context.stroke();
    context.setLineDash([]);
  };

  // functional areas
  const drawArea = (area: FloorArea) => {
    if (area.kind === 'floor_zone' || area.kind === 'workbench' || area.kind === 'glass_partition') return;
    const [x, y, w, h] = rectPath(area);
    if (area.kind === 'zone_divider') {
      context.strokeStyle = 'rgba(148, 163, 184, 0.78)';
      context.lineWidth = Math.max(2, pixelsPerMeter * 0.1);
      context.setLineDash([pixelsPerMeter * 0.45, pixelsPerMeter * 0.32]);
      context.beginPath();
      if (w >= h) {
        context.moveTo(x, y + h / 2);
        context.lineTo(x + w, y + h / 2);
      } else {
        context.moveTo(x + w / 2, y);
        context.lineTo(x + w / 2, y + h);
      }
      context.stroke();
      context.setLineDash([]);
      return;
    }
    if (area.kind === 'open_entry') {
      drawRedThreshold(x, y, w, h);
      return;
    }
    if (area.kind === 'qa_area' && area.fill === 'none') {
      if (!area.label) return;
      context.fillStyle = 'rgba(51, 65, 85, 0.72)';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      const size = Math.max(pixelsPerMeter * 0.6, Math.min(pixelsPerMeter * 1.15, w * 0.22));
      context.font = `700 ${size}px ${fontFamily}`;
      context.fillText(area.label, x + w / 2, y + h / 2);
      return;
    }
    if (area.id === 'page-w06-c-425') {
      if (area.label) {
        const size = pixelsPerMeter * 0.56;
        context.fillStyle = 'rgba(38, 54, 88, 0.8)';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.font = `700 ${size}px ${fontFamily}`;
        context.fillText(area.label, x + w / 2, y + h / 2 - pixelsPerMeter * 0.64);
      }
      return;
    }
    if (area.id === 'page-w06-packroom-ext') {
      context.fillStyle = AREA_FILL.area ?? '#eef2f9';
      context.fillRect(x, y, w + pixelsPerMeter * 0.25, h);
      return;
    }
    const areaFill =
      area.id === 'page-w06-c-377'
        ? '#e5e9f0'
        : (AREA_FILL[area.kind] ?? '#f3f6fb');
    context.fillStyle = areaFill;
    context.fillRect(x, y, w, h);
    if (area.id !== 'page-w06-c-341') {
      context.strokeStyle = 'rgba(71, 98, 150, 0.28)';
      context.lineWidth = Math.max(1.2, pixelsPerMeter * 0.05);
      context.strokeRect(x, y, w, h);
    }
    if (area.id === 'page-w06-ce-pallet') {
      if (area.label) {
        const size = Math.min(pixelsPerMeter * 0.54, (w * 0.84) / (area.label.length * 0.58 + 0.3));
        context.fillStyle = 'rgba(38, 54, 88, 0.8)';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.font = `700 ${size}px ${fontFamily}`;
        context.fillText(area.label, x + w / 2, y + h / 2);
      }
      return;
    }
    if (area.kind === 'stairs') {
      const landingH = h * 0.26;
      const flightTop = y + h * 0.07;
      const flightBottom = y + h - landingH - h * 0.03;
      const midX = x + w / 2;
      const sidePad = Math.max(2, w * 0.09);
      const flightW = w / 2 - sidePad - Math.max(2, w * 0.04);
      // 2D switchback treads across left & right flights
      context.strokeStyle = '#94a3b8';
      context.lineWidth = Math.max(1, pixelsPerMeter * 0.045);
      const treadCount = 9;
      for (let i = 0; i < treadCount; i++) {
        const ty = flightTop + ((flightBottom - flightTop) * i) / (treadCount - 1);
        context.beginPath();
        context.moveTo(x + sidePad, ty);
        context.lineTo(x + sidePad + flightW, ty);
        context.moveTo(midX + Math.max(2, w * 0.04), ty);
        context.lineTo(x + w - sidePad, ty);
        context.stroke();
      }
      // Center stringer / handrail dividing the two opposite runs
      context.strokeStyle = '#64748b';
      context.lineWidth = Math.max(1.6, pixelsPerMeter * 0.085);
      context.beginPath();
      context.moveTo(midX, flightTop - 2);
      context.lineTo(midX, flightBottom + 2);
      context.stroke();
      // Landing divider line + up/down directional arrows
      context.strokeStyle = 'rgba(100, 116, 139, 0.45)';
      context.lineWidth = Math.max(1, pixelsPerMeter * 0.045);
      context.beginPath();
      context.moveTo(x + sidePad * 0.6, y + h - landingH);
      context.lineTo(x + w - sidePad * 0.6, y + h - landingH);
      context.stroke();

      const arrowSize = Math.max(pixelsPerMeter * 0.34, Math.min(pixelsPerMeter * 0.56, flightW * 0.56));
      context.fillStyle = '#475569';
      context.font = `700 ${arrowSize}px ${fontFamily}`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      const midFlightY = (flightTop + flightBottom) / 2;
      context.fillText('↑', x + sidePad + flightW / 2, midFlightY);
      context.fillText('↓', x + w - sidePad - flightW / 2, midFlightY);

      if (area.label) {
        const roomSize = Math.min(pixelsPerMeter * 0.56, (w * 0.84) / (area.label.length * 0.58 + 0.4));
        context.fillStyle = 'rgba(38, 54, 88, 0.8)';
        context.font = `700 ${roomSize}px ${fontFamily}`;
        context.fillText(area.label, midX, y + h - landingH / 2);
      }
      return;
    }
    if (!area.label) return;
    context.fillStyle = 'rgba(38, 54, 88, 0.8)';
    context.textAlign = 'center';
    context.textBaseline = 'middle';

    const roomLabels = new Set(['Sealing room', 'Office', 'Mask room', 'Restroom', 'Pantry', 'Elevator', 'IQC']);
    const isRoom = area.kind === 'qa_area' || roomLabels.has(area.label);
    if (isRoom) {
      const targetSize = pixelsPerMeter * 0.56;
      const singleMax = (w * 0.84) / (area.label.length * 0.58 + 0.3);
      if (area.label.includes(' ') && singleMax < targetSize * 0.88) {
        const splitAt = area.label.lastIndexOf(' ');
        const lines = [area.label.slice(0, splitAt), area.label.slice(splitAt + 1)];
        const maxLen = Math.max(lines[0].length, lines[1].length);
        const size = Math.min(targetSize, (w * 0.84) / (maxLen * 0.58 + 0.3), (h * 0.72) / 2.3);
        const lineGap = size * 1.18;
        context.font = `700 ${size}px ${fontFamily}`;
        context.fillText(lines[0], x + w / 2, y + h / 2 - lineGap / 2);
        context.fillText(lines[1], x + w / 2, y + h / 2 + lineGap / 2);
      } else {
        const size = Math.min(targetSize, singleMax, h * 0.52);
        context.font = `700 ${size}px ${fontFamily}`;
        context.fillText(area.label, x + w / 2, y + h / 2);
      }
      return;
    }

    const vertical = h > w * 1.45;
    const major = vertical ? h : w;
    const minor = vertical ? w : h;
    const targetStripSize = pixelsPerMeter * 0.44;
    if (!vertical && area.label.includes(' ') && (area.width < 2.4 || w * 0.86 < area.label.length * targetStripSize * 0.54)) {
      const splitAt = area.label.lastIndexOf(' ');
      const lines = [area.label.slice(0, splitAt), area.label.slice(splitAt + 1)];
      const maxLen = Math.max(lines[0].length, lines[1].length);
      const size = Math.max(
        pixelsPerMeter * 0.32,
        Math.min(pixelsPerMeter * 0.48, (w * 0.86) / (maxLen * 0.58), (h * 0.76) / 2.25),
      );
      const lineGap = size * 1.16;
      context.font = `700 ${size}px ${fontFamily}`;
      context.fillText(lines[0], x + w / 2, y + h / 2 - lineGap / 2);
      context.fillText(lines[1], x + w / 2, y + h / 2 + lineGap / 2);
      return;
    }
    const size = Math.max(
      pixelsPerMeter * 0.32,
      Math.min(pixelsPerMeter * 0.48, (major * 0.88) / (area.label.length * 0.58 + 0.4), minor * 0.52),
    );
    context.font = `700 ${size}px ${fontFamily}`;
    context.save();
    context.translate(x + w / 2, y + h / 2);
    if (vertical) context.rotate(-Math.PI / 2);
    context.fillText(area.label, 0, 0);
    context.restore();
  };
  for (const area of layout.areas) if (area.kind === 'area') drawArea(area);
  for (const area of layout.areas) if (area.kind !== 'area') drawArea(area);

  // unified red door threshold floor markings (kept text-free so gate_label stays legible)
  for (const door of layout.doors) {
    const [x, y, w, h] = rectPath(door);
    drawRedThreshold(x, y, w, h);
  }

  // compact A01/A02 entrance aisle badges
  for (const label of layout.aisleLabels) {
    const x = toX(label.cx);
    const y = toY(label.cz);
    const fontSize = pixelsPerMeter * 0.44;
    context.font = `800 ${fontSize}px ${fontFamily}`;
    const textW = context.measureText(label.text).width;
    const pillW = Math.max(pixelsPerMeter * 1.05, textW + pixelsPerMeter * 0.42);
    const pillH = pixelsPerMeter * 0.82;
    context.fillStyle = 'rgba(255, 255, 255, 0.94)';
    context.strokeStyle = 'rgba(47, 124, 246, 0.55)';
    context.lineWidth = Math.max(1.3, pixelsPerMeter * 0.045);
    context.beginPath();
    context.roundRect(x - pillW / 2, y - pillH / 2, pillW, pillH, pillH / 2);
    context.fill();
    context.stroke();
    context.fillStyle = '#1f63d8';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(label.text, x, y + 0.5);
  }

  return canvas;
}

/** Appends a refined workbench / desk with legs (and optional monitor, adapting to wide or deep footprints). */
function addWorkbench(
  parts: THREE.BufferGeometry[],
  cx: number,
  cz: number,
  width: number,
  depth: number,
  topColor: string,
  withMonitor = false,
): void {
  const vertical = depth > width * 1.25;
  const deskW = vertical ? Math.min(width * 0.82, 1.15) : Math.min(width * 0.72, 2.2);
  const deskD = vertical ? Math.min(depth * 0.86, 2.2) : Math.min(depth * 0.72, 1.15);
  const x0 = cx - deskW / 2;
  const x1 = cx + deskW / 2;
  const z0 = cz - deskD / 2;
  const z1 = cz + deskD / 2;
  // tabletop + slim legs
  parts.push(boxFromExtents(x0, 0.72, z0, x1, 0.79, z1, topColor));
  for (const lx of [x0 + 0.06, x1 - 0.06]) {
    for (const lz of [z0 + 0.06, z1 - 0.06]) {
      parts.push(boxFromExtents(lx - 0.035, 0.01, lz - 0.035, lx + 0.035, 0.72, lz + 0.035, '#8e9bb3'));
    }
  }
  if (!withMonitor) return;
  if (vertical) {
    parts.push(boxFromExtents(cx - 0.18, 0.79, cz - 0.04, cx - 0.12, 1.06, cz + 0.04, '#64748b'));
    parts.push(boxFromExtents(cx - 0.2, 0.98, cz - 0.34, cx - 0.14, 1.38, cz + 0.34, '#3b4863'));
    parts.push(boxFromExtents(cx - 0.135, 1.01, cz - 0.31, cx - 0.125, 1.35, cz + 0.31, '#8fd2ff'));
  } else {
    parts.push(boxFromExtents(cx - 0.04, 0.79, cz - 0.18, cx + 0.04, 1.06, cz - 0.12, '#64748b'));
    parts.push(boxFromExtents(cx - 0.34, 0.98, cz - 0.2, cx + 0.34, 1.38, cz - 0.14, '#3b4863'));
    parts.push(boxFromExtents(cx - 0.31, 1.01, cz - 0.135, cx + 0.31, 1.35, cz - 0.125, '#8fd2ff'));
  }
}

/** Floor slab + decal texture, sleek cutaway walls, columns, clean door markers and interior workstations. */
export function buildFloorAndShell(layout: WarehouseLayout, options: { anisotropy: number }): FloorScene {
  const group = new THREE.Group();
  group.name = `floor-${layout.code}`;
  const { floor } = layout;

  const pixelsPerMeter = Math.min(30, 4096 / maxTextureSizeFor(layout));
  const texture = new THREE.CanvasTexture(paintFloorTexture(layout, pixelsPerMeter));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = options.anisotropy;
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(floor.width, floor.depth).rotateX(-Math.PI / 2).translate(floor.cx, 0, floor.cz),
    new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.92,
      metalness: 0,
    }),
  );
  plane.receiveShadow = true;
  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(floor.width, 0.22, floor.depth).translate(floor.cx, -0.17, floor.cz),
    new THREE.MeshStandardMaterial({ color: '#d4dceb', roughness: 0.95 }),
  );
  const outer = new THREE.Mesh(
    new THREE.PlaneGeometry(1200, 1200).rotateX(-Math.PI / 2).translate(0, -0.29, 0),
    new THREE.MeshStandardMaterial({ color: '#e9eff8', roughness: 1 }),
  );
  group.add(outer, slab, plane);

  const parts: THREE.BufferGeometry[] = [];
  // single clean solid grey cutaway walls (no protruding inner white cap)
  for (const wall of layout.walls) {
    const x0 = wall.cx - wall.width / 2;
    const x1 = wall.cx + wall.width / 2;
    const z0 = wall.cz - wall.depth / 2;
    const z1 = wall.cz + wall.depth / 2;
    parts.push(boxFromExtents(x0, 0, z0, x1, WALL_HEIGHT, z1, '#cbd5e1'));
  }
  // structural columns (subtle height matching rack roofline)
  for (const column of layout.columns) {
    const halfD = Math.min(column.depth, 0.85) / 2;
    const maxW = column.width > column.depth * 1.5 ? 1.7 : 0.85;
    const halfW = Math.min(column.width, maxW) / 2;
    parts.push(boxFromExtents(column.cx - halfW, 0, column.cz - halfD, column.cx + halfW, 2.75, column.cz + halfD, '#c2cde2'));
  }
  // slim soft-red threshold markers & door jambs for actual doors (W01/W02/W06)
  for (const door of layout.doors) {
    const alongZ = door.depth >= door.width;
    const span = (alongZ ? door.depth : door.width) / 2;
    if (alongZ) {
      parts.push(boxFromExtents(door.cx - 0.1, 0.01, door.cz - span, door.cx + 0.1, 0.035, door.cz + span, '#f3a6a6'));
      parts.push(boxFromExtents(door.cx - 0.08, 0.01, door.cz - span, door.cx + 0.08, 0.42, door.cz - span + 0.11, '#e57373'));
      parts.push(boxFromExtents(door.cx - 0.08, 0.01, door.cz + span - 0.11, door.cx + 0.08, 0.42, door.cz + span, '#e57373'));
    } else {
      parts.push(boxFromExtents(door.cx - span, 0.01, door.cz - 0.1, door.cx + span, 0.035, door.cz + 0.1, '#f3a6a6'));
      parts.push(boxFromExtents(door.cx - span, 0.01, door.cz - 0.08, door.cx - span + 0.11, 0.42, door.cz + 0.08, '#e57373'));
      parts.push(boxFromExtents(door.cx + span - 0.11, 0.01, door.cz - 0.08, door.cx + span, 0.42, door.cz + 0.08, '#e57373'));
    }
  }
  // refined workbench / equipment geometry & translucent glass screens
  const glassParts: THREE.BufferGeometry[] = [];
  for (const area of layout.areas) {
    const x0 = area.cx - area.width / 2 + 0.12;
    const x1 = area.cx + area.width / 2 - 0.12;
    const z0 = area.cz - area.depth / 2 + 0.12;
    const z1 = area.cz + area.depth / 2 - 0.12;
    switch (area.kind) {
      case 'workbench': {
        const count = area.depth > area.width * 2.2 ? Math.max(1, Math.min(3, Math.floor(area.depth / 3.4))) : 1;
        const withMonitor = area.hasMonitor ?? false;
        const deskCx = area.id === 'page-w06-c-349' ? area.cx + 1.32 : area.cx;
        for (let i = 0; i < count; i++) {
          const offsetZ = count === 1 ? 0 : (i - (count - 1) / 2) * (area.depth / count);
          addWorkbench(parts, deskCx, area.cz + offsetZ, area.width, area.depth / count, '#e5d4b3', withMonitor);
        }
        break;
      }
      case 'glass_partition': {
        const alongZ = area.depth >= area.width;
        const halfThick = 0.04;
        const panelHeight = 1.52;
        if (alongZ) {
          const gz0 = area.cz - area.depth / 2;
          const gz1 = area.cz + area.depth / 2;
          parts.push(boxFromExtents(area.cx - halfThick, 0.01, gz0, area.cx + halfThick, 0.07, gz1, '#94a3b8'));
          parts.push(boxFromExtents(area.cx - halfThick, panelHeight - 0.05, gz0, area.cx + halfThick, panelHeight, gz1, '#94a3b8'));
          const bays = Math.max(2, Math.round(area.depth / 3));
          for (let i = 0; i <= bays; i++) {
            const pz = gz0 + (area.depth * i) / bays;
            parts.push(boxFromExtents(area.cx - 0.03, 0.07, pz - 0.03, area.cx + 0.03, panelHeight - 0.05, pz + 0.03, '#94a3b8'));
          }
          glassParts.push(boxFromExtents(area.cx - 0.015, 0.07, gz0 + 0.03, area.cx + 0.015, panelHeight - 0.05, gz1 - 0.03, '#bae6fd'));
        } else {
          const gx0 = area.cx - area.width / 2;
          const gx1 = area.cx + area.width / 2;
          parts.push(boxFromExtents(gx0, 0.01, area.cz - halfThick, gx1, 0.07, area.cz + halfThick, '#94a3b8'));
          parts.push(boxFromExtents(gx0, panelHeight - 0.05, area.cz - halfThick, gx1, panelHeight, area.cz + halfThick, '#94a3b8'));
          const bays = Math.max(2, Math.round(area.width / 3));
          for (let i = 0; i <= bays; i++) {
            const px = gx0 + (area.width * i) / bays;
            parts.push(boxFromExtents(px - 0.03, 0.07, area.cz - 0.03, px + 0.03, panelHeight - 0.05, area.cz + 0.03, '#94a3b8'));
          }
          glassParts.push(boxFromExtents(gx0 + 0.03, 0.07, area.cz - 0.015, gx1 - 0.03, panelHeight - 0.05, area.cz + 0.015, '#bae6fd'));
        }
        break;
      }
      case 'window_bay':
        parts.push(boxFromExtents(area.cx - area.width / 2, 0.01, area.cz - area.depth / 2, area.cx + area.width / 2, 0.14, area.cz - area.depth / 2 + 0.14, '#cbd5e1'));
        parts.push(boxFromExtents(area.cx - area.width / 2 + 0.06, 0.14, area.cz - area.depth / 2 + 0.03, area.cx + area.width / 2 - 0.06, WALL_HEIGHT, area.cz - area.depth / 2 + 0.11, '#b9daf8'));
        break;
      case 'printer':
        parts.push(boxFromExtents(area.cx - 0.45, 0.01, area.cz - 0.35, area.cx + 0.45, 0.85, area.cz + 0.35, '#cfd8e8'));
        parts.push(boxFromExtents(area.cx - 0.38, 0.85, area.cz - 0.28, area.cx + 0.38, 1.0, area.cz + 0.28, '#9aa8c4'));
        break;
      case 'electrical': {
        const panelInset = Math.min(0.08, (x1 - x0) * 0.12);
        parts.push(boxFromExtents(x0, 0.01, z0, x1, 1.42, z1, '#64748b'));
        parts.push(boxFromExtents(x0 + 0.03, 1.42, z0 + 0.03, x1 - 0.03, 1.5, z1 - 0.03, '#475569'));
        parts.push(boxFromExtents(x0 + panelInset, 0.18, z1 - 0.02, x1 - panelInset, 1.24, z1 + 0.01, '#94a3b8'));
        break;
      }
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
  if (glassParts.length) {
    const glass = new THREE.Mesh(
      mergeColored(glassParts),
      new THREE.MeshStandardMaterial({
        color: '#bae6fd',
        transparent: true,
        opacity: 0.34,
        roughness: 0.15,
        metalness: 0.05,
        depthWrite: false,
      }),
    );
    glass.renderOrder = 3;
    group.add(glass);
  }
  return { group };
}
