// Static environment: slab + floor texture, cut-away walls, dock doors, pallet racks (instanced),
// packing cells with conveyor and staging lanes. Light, airy palette.
import * as THREE from 'three';
import { boxE, cyl, merge } from './geo.js';
import { RACK_ROWS, DOORS, BUILDING, PACK_STATIONS } from '../core/layout.js';
import { drawFloor, paintLabels, drawLights, FLOOR } from './floor.js';
import { rng } from '../core/rng.js';
import { maybeYield } from '../core/perf.js';

function planeXZ(x0, x1, z0, z1, y) {
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
  g.rotateX(-Math.PI / 2);
  g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
  const pos = g.attributes.position, uv = g.attributes.uv;
  const W = FLOOR.x1 - FLOOR.x0, H = FLOOR.z1 - FLOOR.z0;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - FLOOR.x0) / W, 1 - (pos.getZ(i) - FLOOR.z0) / H);
  return g;
}

export async function buildFloor(scene, { size, anisotropy, zoneNames }) {
  const labels = [];
  const base = await drawFloor(size, labels);
  await maybeYield(20);
  const snapshot = document.createElement('canvas');
  snapshot.width = base.canvas.width; snapshot.height = base.canvas.height;
  snapshot.getContext('2d').drawImage(base.canvas, 0, 0);
  await maybeYield(20);
  paintLabels(base, labels, zoneNames);
  await maybeYield(20);
  const tex = new THREE.CanvasTexture(base.canvas);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = anisotropy;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0 });
  const floor = new THREE.Mesh(planeXZ(BUILDING.x0 - 0.35, BUILDING.x1 + 0.35, BUILDING.z0 - 0.35, BUILDING.z1 + 0.2, 0), mat);
  floor.receiveShadow = true;
  const apron = new THREE.Mesh(planeXZ(FLOOR.x0, FLOOR.x1, FLOOR.z0, FLOOR.z1, -1.2), mat);
  apron.receiveShadow = true;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2).translate(0, -1.22, 0), new THREE.MeshStandardMaterial({ color: '#e9eff9', roughness: 1 }));
  ground.receiveShadow = true;
  scene.add(ground, apron, floor);

  await maybeYield(20);
  const lightTex = new THREE.CanvasTexture(drawLights(Math.min(1024, size)));
  const lights = new THREE.Mesh(planeXZ(BUILDING.x0, BUILDING.x1, BUILDING.z0, BUILDING.z1, 0.02),
    new THREE.MeshBasicMaterial({ map: lightTex, color: '#ffffff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  lights.renderOrder = 1;
  scene.add(lights);
  return {
    floor, lights, textures: [tex, lightTex],
    relabel(names) {
      const g = base.ctx; g.drawImage(snapshot, 0, 0);
      paintLabels(base, labels, names); tex.needsUpdate = true;
    },
  };
}

const dummy = new THREE.Object3D();
export async function buildRacks(scene) {
  const upGeo = new THREE.BoxGeometry(0.09, 1, 0.09); upGeo.translate(0, 0.5, 0);
  const beamGeo = new THREE.BoxGeometry(1, 1, 1);
  let nUp = 0, nBeam = 0;
  for (const r of RACK_ROWS) { nUp += (r.bays + 1) * 2; nBeam += r.bays * r.levels * 2; }
  const upM = new THREE.InstancedMesh(upGeo, new THREE.MeshStandardMaterial({ color: '#4a7be0', metalness: 0.2, roughness: 0.5 }), nUp);
  const beamM = new THREE.InstancedMesh(beamGeo, new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 0.1, roughness: 0.55 }), nBeam);
  const protM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 0.42, 0.24).translate(0, 0.21, 0), new THREE.MeshStandardMaterial({ color: '#e8b92f', roughness: 0.6 }), RACK_ROWS.length * 4);
  const orange = new THREE.Color('#9db9ee');
  let iu = 0, ib = 0, ip = 0;
  for (const r of RACK_ROWS) {
    await maybeYield(20);
    const H = r.levels * r.pitch + 0.18;
    for (let f = 0; f <= r.bays; f++) {
      const z = r.z0 - 2.7 * f;
      for (const dx of [-0.5, 0.5]) {
        dummy.position.set(r.x + dx, 0, z); dummy.scale.set(1, H, 1); dummy.updateMatrix(); upM.setMatrixAt(iu++, dummy.matrix);
        if (f === 0 || f === r.bays) { dummy.position.set(r.x + dx, 0, z + (f === 0 ? 0.1 : -0.1)); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); protM.setMatrixAt(ip++, dummy.matrix); }
      }
    }
    for (let k = 0; k < r.bays; k++) {
      const z = r.z0 - 2.7 * (k + 0.5);
      for (let l = 1; l <= r.levels; l++) {
        for (const dx of [-0.5, 0.5]) {
          dummy.position.set(r.x + dx, l * r.pitch - 0.06, z); dummy.scale.set(0.07, 0.12, 2.62); dummy.updateMatrix();
          beamM.setMatrixAt(ib, dummy.matrix); beamM.setColorAt(ib, orange); ib++;
        }
      }
    }
  }
  // LED light strips along the aisle-facing top beams — the "rack light".
  const ledM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 0.05, 1), new THREE.MeshBasicMaterial({ color: '#6fa0ff', transparent: true, opacity: 0.9 }), RACK_ROWS.length);
  RACK_ROWS.forEach((r, i) => {
    const len = r.bays * 2.7;
    dummy.position.set(r.x + (r.side === 0 ? 0.5 : -0.5), r.levels * r.pitch + 0.03, r.z0 - len / 2); dummy.scale.set(1, 1, len - 0.1); dummy.updateMatrix();
    ledM.setMatrixAt(i, dummy.matrix);
  });
  scene.add(ledM);
  for (const m of [upM, beamM, protM]) { m.castShadow = true; m.receiveShadow = true; m.instanceMatrix.needsUpdate = true; scene.add(m); }
  beamM.instanceColor.needsUpdate = true;
  return { upM, beamM, ledM };
}

export function buildShell(scene) {
  const P = [];
  const Z1 = BUILDING.z1;
  const wall = '#eef3fb', cap = '#ffffff', h = 1.3;
  P.push(boxE(BUILDING.x0 - 0.35, -1.2, BUILDING.z0 - 0.35, BUILDING.x1 + 0.35, -0.01, Z1 + 0.4, '#d5dfef'));
  P.push(boxE(BUILDING.x0 - 0.35, 0, BUILDING.z0 - 0.35, BUILDING.x1 + 0.35, h, BUILDING.z0, wall));
  P.push(boxE(BUILDING.x0 - 0.35, 0, BUILDING.z0, BUILDING.x0, h, Z1, wall));
  P.push(boxE(BUILDING.x1, 0, BUILDING.z0, BUILDING.x1 + 0.35, h, Z1, wall));
  P.push(boxE(BUILDING.x0 - 0.4, h, BUILDING.z0 - 0.4, BUILDING.x1 + 0.4, h + 0.06, BUILDING.z0 + 0.02, cap));
  P.push(boxE(BUILDING.x0 - 0.4, h, BUILDING.z0, BUILDING.x0 + 0.02, h + 0.06, Z1 + 0.4, cap));
  P.push(boxE(BUILDING.x1 - 0.02, h, BUILDING.z0, BUILDING.x1 + 0.4, h + 0.06, Z1 + 0.4, cap));
  const gaps = DOORS.map((d) => d.x).sort((a, b) => a - b);
  let x = BUILDING.x0 - 0.35;
  for (const gx of gaps) {
    P.push(boxE(x, 0, Z1, gx - 2.05, h, Z1 + 0.4, wall));
    P.push(boxE(x, h, Z1 - 0.02, gx - 2.05, h + 0.06, Z1 + 0.42, cap));
    x = gx + 2.05;
  }
  P.push(boxE(x, 0, Z1, BUILDING.x1 + 0.35, h, Z1 + 0.4, wall));
  P.push(boxE(x, h, Z1 - 0.02, BUILDING.x1 + 0.35, h + 0.06, Z1 + 0.42, cap));
  for (const d of DOORS) {
    const c = d.type === 'in' ? '#9db8ea' : '#a9d9c4';
    P.push(boxE(d.x - 2.25, 0, Z1 - 0.1, d.x - 2.0, 4.6, Z1 + 0.45, c));
    P.push(boxE(d.x + 2.0, 0, Z1 - 0.1, d.x + 2.25, 4.6, Z1 + 0.45, c));
    P.push(boxE(d.x - 2.3, 4.35, Z1 - 0.1, d.x + 2.3, 4.7, Z1 + 0.45, c));
    P.push(boxE(d.x - 1.8, -0.95, Z1 + 0.4, d.x - 1.45, -0.25, Z1 + 0.7, '#9aa8c2'));
    P.push(boxE(d.x + 1.45, -0.95, Z1 + 0.4, d.x + 1.8, -0.25, Z1 + 0.7, '#9aa8c2'));
    P.push(boxE(d.x - 1.95, -0.02, Z1 - 0.8, d.x + 1.95, 0.03, Z1 + 0.42, '#c4d0e4'));
  }
  const shell = new THREE.Mesh(merge(P), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.02 }));
  shell.castShadow = true; shell.receiveShadow = true;
  scene.add(shell);

  // roll-up doors + status lamps
  const doorGeo = new THREE.BoxGeometry(3.95, 1, 0.08).translate(0, 0.5, 0);
  const doorMat = new THREE.MeshStandardMaterial({ color: '#dfe7f5', metalness: 0.15, roughness: 0.5 });
  const lampGeo = new THREE.BoxGeometry(0.9, 0.16, 0.12);
  const doors = new Map();
  for (const d of DOORS) {
    const panel = new THREE.Mesh(doorGeo, doorMat);
    panel.position.set(d.x, 0, Z1 + 0.18); panel.scale.y = 4.35;
    const lamp = new THREE.Mesh(lampGeo, new THREE.MeshBasicMaterial({ color: '#9aa8c2' }));
    lamp.position.set(d.x, 4.95, Z1 + 0.2);
    scene.add(panel, lamp);
    doors.set(d.id, { d, panel, lamp, open: 0, goal: 0 });
  }
  return { shell, doors };
}

export function buildPacking(scene) {
  const r = rng('packing');
  const P = [], SCR = [];
  // main conveyor along the packing cells, then a spur to shipping
  const conv = (xa, za, xb, zb) => {
    const w = 0.9;
    const X0 = Math.min(xa, xb) - (za === zb ? 0 : w / 2), X1 = Math.max(xa, xb) + (za === zb ? 0 : w / 2);
    const Z0 = Math.min(za, zb) - (za === zb ? w / 2 : 0), Z1 = Math.max(za, zb) + (za === zb ? w / 2 : 0);
    P.push(boxE(X0, 0.62, Z0, X1, 0.82, Z1, '#b4c2da'), boxE(X0 + 0.05, 0.82, Z0 + 0.05, X1 - 0.05, 0.86, Z1 - 0.05, '#7d8dab'));
    const len = Math.max(X1 - X0, Z1 - Z0);
    for (let k = 0; k <= len; k += 2.2) {
      const lx = za === zb ? X0 + k : (X0 + X1) / 2, lz = za === zb ? (Z0 + Z1) / 2 : Z0 + k;
      P.push(boxE(lx - 0.05, 0, lz - 0.05, lx + 0.05, 0.62, lz + 0.05, '#a3b1c9'));
    }
  };
  conv(-8.5, 15.8, 11, 15.8); conv(11, 15.8, 11, 28); conv(11, 28, 13, 28);
  for (const p of PACK_STATIONS) {
    P.push(boxE(p.x - 1.7, 0.86, p.z - 0.75, p.x + 1.7, 0.94, p.z + 0.75, '#e6d4b0'));
    for (const [lx, lz] of [[-1.6, -0.65], [1.6, -0.65], [-1.6, 0.65], [1.6, 0.65]]) P.push(boxE(p.x + lx - 0.04, 0, p.z + lz - 0.04, p.x + lx + 0.04, 0.86, p.z + lz + 0.04, '#8e9bb3'));
    P.push(boxE(p.x + 0.55, 0.94, p.z - 0.62, p.x + 0.62, 1.3, p.z - 0.55, '#6f7e98'));
    P.push(boxE(p.x + 0.2, 1.25, p.z - 0.66, p.x + 1.0, 1.72, p.z - 0.6, '#3b4863'));
    SCR.push(boxE(p.x + 0.24, 1.29, p.z - 0.595, p.x + 0.96, 1.68, p.z - 0.585, '#8fd2ff'));
    P.push(boxE(p.x - 1.4, 0.94, p.z - 0.5, p.x - 0.9, 1.12, p.z - 0.1, '#ffffff'));
    for (let k = 0; k < 3; k++) { const bw = r.range(0.35, 0.6), bh = r.range(0.2, 0.4); const bx = p.x - 0.6 + k * 0.55; P.push(boxE(bx - bw / 2, 0.94, p.z + 0.05, bx + bw / 2, 0.94 + bh, p.z + 0.05 + bw * 0.8, '#dcc293')); }
    for (let k = 0; k < 2; k++) P.push(boxE(p.x - 2.3, 0.3 * k, p.z + 0.9 - k * 0.1, p.x - 1.6, 0.3 * k + 0.28, p.z + 1.6, '#d8b98a'));
  }
  const mesh = new THREE.Mesh(merge(P), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }));
  mesh.castShadow = true; mesh.receiveShadow = true;
  const screens = new THREE.Mesh(merge(SCR), new THREE.MeshBasicMaterial({ vertexColors: true }));
  scene.add(mesh, screens);
  return { mesh };
}
