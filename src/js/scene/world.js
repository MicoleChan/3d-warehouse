// The 3D workspace: renderer, lights, environment, stock, agents, overlays, picking and the public API
// the UI talks to. Lazy-loaded so the shell paints before three.js arrives.
import * as THREE from 'three';
import { Rig } from './camera.js';
import { buildFloor, buildRacks, buildShell, buildPacking } from './build.js';
import { Loads } from './loads.js';
import { Agents } from './agents.js';
import { Fx, Ribbon } from './fx.js';
import { buildFactory, SPOTS, GATE_VIEW } from './factory.js';
import { BINS, DOORS, NODES, BUILDING } from '../core/layout.js';
import { store } from '../core/store.js';
import { apptStatus } from '../core/ops.js';
import { pathPoints, nearestNode, distance } from '../core/graph.js';
import { mark, maybeYield, yieldTask } from '../core/perf.js';

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export async function createWorld(container, { mobile = false, reduced = false, zoneNames, onHover, onSelect, onDoor }) {
  await yieldTask();
  // Context creation and three's capability probing are each a heavy, synchronous chunk: keep them in separate tasks.
  const glCanvas = document.createElement('canvas');
  const gl = glCanvas.getContext('webgl2', { antialias: true, alpha: true, depth: true, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
  mark('w:context');
  await yieldTask();
  const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, context: gl || undefined, antialias: true, powerPreference: 'high-performance', stencil: false, alpha: true });
  renderer.setClearColor(0x000000, 0);
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  let cw = container.clientWidth, ch = container.clientHeight;
  renderer.setSize(cw, ch);
  renderer.debug.checkShaderErrors = !!import.meta.env.DEV; // info-log queries stall on the GPU; only useful while developing
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // r186 swaps PCFSoft for PCF on the first shadow render (recompiling every program); pick it up front
  renderer.shadowMap.autoUpdate = false;
  container.appendChild(renderer.domElement);
  renderer.domElement.className = 'stage-canvas';

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 600);
  const rig = new Rig(camera, renderer.domElement, { minZoom: mobile ? 0.36 : 0.7, maxZoom: mobile ? 6 : 7.5 });
  rig.setSize(cw, ch);

  // lights: bright sky / pale blue bounce, one soft key with gentle shadows, a cool rim
  const L = { hemi: 1.75, key: 1.5, rim: 0.3 };
  const hemi = new THREE.HemisphereLight('#ffffff', '#c3d1ec', L.hemi);
  const key = new THREE.DirectionalLight('#fffaf2', L.key);
  key.position.set(-32, 80, 52); key.target.position.set(0, 0, 4);
  key.castShadow = true;
  const sc = key.shadow.camera; sc.left = -56; sc.right = 56; sc.top = 56; sc.bottom = -56; sc.near = 20; sc.far = 240;
  key.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  key.shadow.bias = -0.0006; key.shadow.normalBias = 0.04; key.shadow.radius = 4;
  const rim = new THREE.DirectionalLight('#cfe0ff', L.rim); rim.position.set(60, 40, -70);
  scene.add(hemi, key, key.target, rim);

  const uniforms = { uReveal: { value: 2 } };
  mark('w:renderer');
  await yieldTask();
  // Built in slices with yields in between, so no single task blocks a slow phone for long.
  const floor = await buildFloor(scene, { size: mobile ? 1536 : 2048, anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()), zoneNames });
  mark('w:floor');
  await yieldTask();
  await buildRacks(scene);
  mark('w:racks');
  await yieldTask();
  const shell = buildShell(scene);
  await maybeYield(20);
  buildPacking(scene);
  mark('w:shell+packing');
  await yieldTask();
  const loads = new Loads(scene, uniforms);
  mark('w:loads');
  await yieldTask();
  const agents = new Agents(scene, { pickers: mobile ? 4 : 8, reduced });
  await maybeYield(20);
  await agents.spawn(() => maybeYield(20));
  const fx = new Fx(scene);
  mark('w:agents+fx');

  // ---------- factory (second scene, same renderer / rig) ----------
  // Everything built so far belongs to the warehouse. The factory group stays hidden until its tab is opened;
  // switching just flips visibility and shifts the per-frame work to the factory animations.
  const factory = buildFactory({ anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()), mobile });
  scene.add(factory.group);
  const whObjs = scene.children.filter((o) => !o.isLight && o !== factory.group && o !== key.target);
  let mode = 'warehouse';
  mark('w:factory');
  await yieldTask();

  // ---------- docks ----------
  const doorState = (id) => {
    const now = Date.now();
    const list = store.appts.filter((a) => a.door === id);
    const cur = list.find((a) => ['atDoor', 'late'].includes(apptStatus(a, now)) && apptStatus(a, now) === 'atDoor');
    const soon = list.find((a) => apptStatus(a, now) === 'arriving' || apptStatus(a, now) === 'late');
    return { cur, soon };
  };
  const LAMP = { busy: new THREE.Color('#2f7cf6'), soon: new THREE.Color('#ffb443'), free: new THREE.Color('#5fd39a') };
  function syncDocks(instant = false) {
    for (const d of DOORS) {
      const { cur, soon } = doorState(d.id);
      const ds = shell.doors.get(d.id);
      ds.goal = cur ? 1 : 0;
      ds.lamp.material.color.copy(cur ? LAMP.busy : soon ? LAMP.soon : LAMP.free);
      if (instant) ds.open = ds.goal;
    }
  }
  syncDocks(true);

  // ---------- picking ----------
  const ray = new THREE.Raycaster();
  function rayBox(o, d, x0, y0, z0, x1, y1, z1) {
    let t0 = -Infinity, t1 = Infinity;
    const lo = [x0, y0, z0], hi = [x1, y1, z1], oo = [o.x, o.y, o.z], dd = [d.x, d.y, d.z];
    for (let k = 0; k < 3; k++) {
      if (Math.abs(dd[k]) < 1e-9) { if (oo[k] < lo[k] || oo[k] > hi[k]) return null; continue; }
      let a = (lo[k] - oo[k]) / dd[k], b = (hi[k] - oo[k]) / dd[k];
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      if (t0 > t1) return null;
    }
    return t0;
  }
  function pick(clientX, clientY) {
    if (mode !== 'warehouse') return null;
    const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), camera);
    const o = ray.ray.origin, d = ray.ray.direction;
    let best = null, bt = Infinity;
    for (const b of BINS) {
      const t = rayBox(o, d, b.x - 0.56, b.y, b.z - 1.3, b.x + 0.56, b.y + b.slotH - 0.14, b.z + 1.3);
      if (t != null && t < bt) { bt = t; best = { bin: b }; }
    }
    for (const dr of DOORS) {
      const tt = rayBox(o, d, dr.x - 2.05, -0.2, BUILDING.z1 - 0.4, dr.x + 2.05, 4.6, BUILDING.z1 + 2.2);
      if (tt != null && tt < bt) { bt = tt; best = { door: dr.id }; }
    }
    return best;
  }
  let hoverReq = null, hovered = null;
  const canvas = renderer.domElement;
  canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !rig.pointers.size) hoverReq = { x: e.clientX, y: e.clientY }; else if (rig.pointers.size) { hoverReq = null; setHover(null); } });
  canvas.addEventListener('pointerleave', () => { hoverReq = null; setHover(null); });
  canvas.addEventListener('pointerup', (e) => {
    if (rig.moved > 5) return;
    const hit = pick(e.clientX, e.clientY);
    if (hit && hit.bin) onSelect && onSelect(hit.bin.i);
    else if (hit && hit.door) onDoor && onDoor(hit.door);
    else onSelect && onSelect(null);
  });
  function setHover(h, x, y) {
    const key = h ? (h.bin ? 'b' + h.bin.i : 'd' + h.door) : null;
    if (key !== (hovered && hovered.key)) {
      hovered = h ? { ...h, key } : null;
      fx.setHover(h && h.bin ? h.bin : null);
      canvas.style.cursor = h ? 'pointer' : '';
    }
    onHover && onHover(hovered, x, y);
  }

  // ---------- time-based helpers ----------
  const anims = [];
  const animate = (dur, fn) => new Promise((res) => anims.push({ t: 0, dur, fn, res }));
  const frameHooks = new Set();

  // ---------- views ----------
  const HOME_PTS = [];
  for (const x of [BUILDING.x0, BUILDING.x1]) for (const z of [BUILDING.z0, BUILDING.z1 + 6]) for (const y of [0, 8.5]) HOME_PTS.push(new THREE.Vector3(x, y, z));
  const homeGoal = () => rig.fit(HOME_PTS, { az: app_az(), el: mobile ? 0.95 : 0.62, pad: mobile ? 0.76 : 0.95 });
  const app_az = () => (mobile ? 0.2 : 0.52);
  const boxPts = ([x0, z0, x1, z1, h]) => { const P = []; for (const x of [x0, x1]) for (const z of [z0, z1]) for (const y of [0, h]) P.push(new THREE.Vector3(x, y, z)); return P; };
  const facHome = () => rig.fit(factory.homePts, { az: app_az(), el: mobile ? 0.95 : 0.62, pad: mobile ? 0.9 : 1.12 });
  const facSpot = (s) => rig.fit(boxPts(s.box), { az: s.az, el: mobile ? Math.max(s.el, 0.7) : s.el, pad: s.pad, maxZoom: 4.5 });
  const curHome = () => (mode === 'factory' ? facHome() : homeGoal());
  const binGoal = (b, zoom) => {
    const az = b.face > 0 ? 0.62 : -0.62;
    return { x: b.x + b.face * 1.2, z: b.z + 2.5, az, el: 0.74, zoom: zoom || (mobile ? 3.2 : 3.6) };
  };

  // ---------- loop ----------
  let booted = false;
  let raf = 0, last = performance.now(), active = true, time = 0, shadowDirty = 3, frames = 0, ftAcc = 0, ftN = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now; time += dt;
    frames++;
    ftAcc += dt; ftN++;
    if (ftN >= 120) {
      const avg = ftAcc / ftN; ftAcc = 0; ftN = 0;
      if (avg > 0.026 && dpr > 1) { dpr = Math.max(1, dpr - 0.25); renderer.setPixelRatio(dpr); }
    }
    for (let i = anims.length - 1; i >= 0; i--) {
      const a = anims[i]; a.t += dt;
      const u = Math.min(1, a.t / a.dur); a.fn(u);
      if (u >= 1) { anims.splice(i, 1); a.res(); }
    }
    if (hoverReq) { const h = pick(hoverReq.x, hoverReq.y); setHover(h, hoverReq.x, hoverReq.y); hoverReq = null; }
    rig.update(dt);
    if (mode === 'factory') {
      factory.update(dt, time); // static site: nothing moves, so the shadow map is not refreshed per frame
    } else {
      if (loads.update(dt) && frames % 4 === 0) shadowDirty = 1;
      agents.update(dt, time);
      fx.update(dt);
      for (const ds of shell.doors.values()) {
        ds.open += (ds.goal - ds.open) * (1 - Math.exp(-dt * 3));
        ds.panel.scale.y = 4.35 - 4.05 * ds.open; ds.panel.position.y = 4.05 * ds.open;
      }
    }
    if (shadowDirty > 0) { renderer.shadowMap.needsUpdate = true; shadowDirty--; }
    renderer.render(scene, camera);
    if (frames < 4) mark('w:frame' + frames);
    for (const fn of frameHooks) fn(dt, time);
  }
  function start() { if (!raf && active && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; }
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  new ResizeObserver((entries) => {
    const r = entries[0].contentRect;
    cw = Math.round(r.width); ch = Math.round(r.height);
    rig.setSize(cw, ch);
    renderer.setSize(cw, ch);
    rig.apply();
    // Only repaint a paused view after boot; an early render here would compile every shader in one blocking task.
    if (!raf && booted) renderer.render(scene, camera);
  }).observe(container);

  // ---------- API ----------
  const api = {
    rig, loads, agents, fx, renderer, scene, camera, uniforms,
    get time() { return time; },
    start, stop,
    setActive(on) {
      active = on;
      if (on) { start(); return; }
      // Pausing must never strand a running animation (intro, fly-to, reveals): finish them first.
      for (const a of anims.splice(0)) { a.fn(1); a.res(); }
      if (rig.tween) { const tw = rig.tween; rig.tween = null; rig.jump(tw.to); tw.res(); }
      rig.update(0);
      renderer.render(scene, camera); stop();
    },
    onFrame(fn) { frameHooks.add(fn); return () => frameHooks.delete(fn); },
    setSafe(s) { rig.setSafe(s); },
    home(dur = reduced ? 0 : 1.2) { return rig.flyTo(curHome(), dur); },
    homeGoal: curHome,
    get mode() { return mode; },
    // Switch between the two scenes. Only visibility changes; the caller decides where the camera goes next.
    setMode(m) {
      if (m === mode) return;
      mode = m;
      const fac = m === 'factory';
      for (const o of whObjs) o.visible = !fac;
      factory.group.visible = fac;
      shadowDirty = 3;
      if (!raf && booted) { rig.update(0); renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera); }
    },
    // Factory camera presets: 'aerial' (the overview), 'gate' (low, from the street) or a named spot.
    factoryView(name, dur = reduced ? 0 : 1.3) {
      if (name === 'aerial') return rig.flyTo(facHome(), dur);
      if (name === 'gate') return rig.flyTo(facSpot(GATE_VIEW), dur);
      const s = SPOTS[name]; return s ? rig.flyTo(facSpot(s), dur) : Promise.resolve();
    },
    flyToBin(i, opts = {}) { return rig.flyTo(binGoal(BINS[i], opts.zoom), reduced ? 0 : opts.dur ?? 1.3); },
    flyToPoints(pts, opts = {}) {
      const P = [];
      for (const p of pts) { P.push(new THREE.Vector3(p.x, 0, p.z), new THREE.Vector3(p.x, p.y ?? 4, p.z)); }
      const g = rig.fit(P, { az: opts.az ?? rig.g.az, el: opts.el ?? 0.8, pad: opts.pad ?? 1.25, maxZoom: opts.maxZoom ?? 4 });
      return rig.flyTo(g, reduced ? 0 : opts.dur ?? 1.3);
    },
    flyToDoor(id) { const d = DOORS.find((x) => x.id === id); return api.flyToPoints([{ x: d.x - 8, z: BUILDING.z1 - 11 }, { x: d.x + 8, z: BUILDING.z1 + 7 }], { az: 0.5, el: 0.7, pad: 1.1 }); },
    refreshBins(list) { loads.refresh(list); shadowDirty = 2; },
    setHeat(on) { loads.setHeat(on); },
    setDim(fn) { loads.setDim(fn); },
    select(i, beam = true) { fx.select(i == null ? null : BINS[i], beam); },
    pulseBin(i, color) { const b = BINS[i]; fx.pulse(b.ax, b.z, { color, size: 5, repeat: 3, dur: 1.5 }); loads.flash[i] = 1.4; loads.animating = true; },
    nearestPicker(node) {
      let best = null;
      for (const p of agents.positions('picker')) { const n = nearestNode(p.x, p.z); const d = distance(n, node); if (!best || d < best.d) best = { ...p, node: n, d }; }
      return best;
    },
    ribbon(pts, opts) { return fx.addRibbon(new Ribbon(pts, opts)); },
    removeRibbon(r) { fx.removeRibbon(r); },
    clearRibbons() { fx.clearRibbons(); },
    revealRibbon(r, dur = 1.2) { r.u.uProgress.value = 0; r.u.uHead.value = 1; return animate(reduced ? 0.01 : dur, (u) => { r.u.uProgress.value = easeInOut(u); if (u >= 1) r.u.uHead.value = 0; }); },
    // A hero picker walks a ribbon; `stops` are distances along it where they pause.
    walk(r, stops = [], { speed, onStop } = {}) {
      const a = agents.addPicker(0, true);
      a.obj.position.set(r.pts[0].x, 0, r.pts[0].z);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.25, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#2f7cf6', transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
      ring.position.y = 0.05; a.obj.add(ring);
      const v = speed || Math.max(6, r.len / 8.5);
      let d = 0, si = 0, pause = 0;
      r.u.uProgress.value = 0; r.u.uHead.value = 1;
      return new Promise((res) => {
        const off = api.onFrame((dt) => {
          if (pause > 0) { pause -= dt; return; }
          d = Math.min(r.len, d + v * dt * (reduced ? 0.7 : 1));
          if (si < stops.length && d >= stops[si]) { d = stops[si]; pause = reduced ? 0.2 : 0.42; onStop && onStop(si); si++; }
          const p = r.at(d);
          a.obj.position.set(p.x, 0, p.z);
          a.obj.rotation.y += (((p.yaw - a.obj.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * 0.25;
          r.u.uProgress.value = Math.max(0.0001, d / r.len);
          if (d >= r.len && pause <= 0) {
            off(); r.u.uHead.value = 0;
            setTimeout(() => { scene.remove(a.obj); }, 900);
            res();
          }
        });
        api._walker = { stop: () => { off(); scene.remove(a.obj); res(); } };
      });
    },
    stopWalk() { if (api._walker) { api._walker.stop(); api._walker = null; } },
    stops(list) { fx.setStops(list); },
    pulse(x, z, o) { fx.pulse(x, z, o); },
    project(x, y, z) {
      const v = new THREE.Vector3(x, y, z).project(camera);
      const r = renderer.domElement.getBoundingClientRect();
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, on: Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05 };
    },
    syncDocks,
    openDoor(id, open = true) { const ds = shell.doors.get(id); if (ds) ds.goal = open ? 1 : 0; },
    pathPoints,
    relabel(names) { floor.relabel(names); },
    measure(ms = 2000) {
      return new Promise((res) => { const f0 = frames, t0 = performance.now(); setTimeout(() => res(((frames - f0) * 1000) / (performance.now() - t0)), ms); });
    },
    // cinematic lights-on: bays switch on in a wave while the camera settles
    async intro(dur = 2.6) {
      const home = homeGoal();
      uniforms.uReveal.value = -0.05;
      floor.lights.material.opacity = 0;
      hemi.intensity = L.hemi * 0.55; key.intensity = L.key * 0.35; rim.intensity = L.rim * 0.3;
      rig.jump({ ...home, az: home.az - 0.62, el: 1.08, zoom: home.zoom * 0.74, x: home.x - 6, z: home.z - 10 });
      shadowDirty = 999;
      const cam = rig.flyTo(home, dur);
      const light = animate(dur * 0.9, (u) => {
        const e = Math.min(1, u * 1.7);
        hemi.intensity = L.hemi * (0.55 + 0.45 * e); key.intensity = L.key * (0.35 + 0.65 * e); rim.intensity = L.rim * (0.3 + 0.7 * e);
        const flick = u < 0.18 ? 0 : u < 0.22 ? 0.9 : u < 0.26 ? 0.2 : Math.min(1, (u - 0.26) * 3 + 0.5);
        floor.lights.material.opacity = 0.1 * flick;
        uniforms.uReveal.value = -0.05 + 1.12 * easeInOut(Math.min(1, u * 1.08));
      });
      await Promise.all([cam, light]);
      shadowDirty = 2;
    },
    finishIntro() {
      anims.length = 0;
      uniforms.uReveal.value = 2; floor.lights.material.opacity = 0.1;
      hemi.intensity = L.hemi; key.intensity = L.key; rim.intensity = L.rim;
      if (rig.tween) { const to = rig.tween.to; rig.tween.res(); rig.tween = null; rig.jump(to); }
      shadowDirty = 2;
    },
    lightsOn() { floor.lights.material.opacity = 0.1; },
  };
  // first frame: compile programs off the main thread (KHR_parallel_shader_compile), upload the big
  // canvas textures in their own tasks, prime the shadow map, then start the loop.
  rig.jump(homeGoal());
  floor.lights.material.opacity = 0.1;
  await yieldTask();
  // One object per material/program at a time, yielding in between, then wait for the driver without blocking.
  try {
    const seen = new Set();
    const list = [];
    scene.traverse((o) => {
      if (!(o.isMesh || o.isLine || o.isPoints) || !o.material) return;
      const k = o.material.uuid + (o.isInstancedMesh ? ':i' : '') + (o.instanceColor ? ':c' : '');
      if (!seen.has(k)) { seen.add(k); list.push(o); }
    });
    mark('w:compile-prep ' + list.length);
    for (const o of list) { renderer.compile(o, camera, scene); mark('c:' + (o.material.type || '') + (o.isInstancedMesh ? '/inst' : '')); await maybeYield(24); }
    await renderer.compileAsync(scene, camera);
  } catch (e) { /* older drivers: compile on first render */ }
  mark('w:compile');
  // The shadow pass would compile its depth programs synchronously on the first shadow render. Compile matching
  // variants ahead of time (same program keys: shadow render target bound, back faces, instancing / instance colour /
  // receiveShadow as in the scene); the proxies stay alive so their programs stay cached.
  try {
    const proxies = new THREE.Group();
    const rt = new THREE.WebGLRenderTarget(4, 4);
    const box = new THREE.BoxGeometry(1, 1, 1);
    const depth = () => { const m = new THREE.MeshDepthMaterial(); m.side = THREE.BackSide; return m; };
    const inst = (geo, mat, color, receive) => { const im = new THREE.InstancedMesh(geo, mat, 1); if (color) im.setColorAt(0, new THREE.Color()); im.receiveShadow = receive; proxies.add(im); };
    inst(box, depth(), false, true); inst(box, depth(), true, true);
    const ld = loads.mesh.customDepthMaterial; ld.side = THREE.BackSide;
    inst(loads.mesh.geometry, ld, true, true);
    for (const receive of [true, false]) { const m = new THREE.Mesh(box, depth()); m.receiveShadow = receive; proxies.add(m); }
    renderer.setRenderTarget(rt);
    const ready = renderer.compileAsync(proxies, camera, scene);
    renderer.setRenderTarget(null);
    await ready;
    api._depthProxies = proxies;
  } catch (e) { /* falls back to compiling in the first shadow render */ }
  mark('w:depth programs ' + (renderer.info.programs || []).length);
  // Fetching uniform/attribute locations is a synchronous GPU round-trip per program — do it one program per slice.
  for (const p of renderer.info.programs || []) { p.getUniforms(); p.getAttributes(); await maybeYield(24); }
  mark('w:program info');
  for (const tex of [...floor.textures, ...factory.textures]) { await yieldTask(); renderer.initTexture(tex); }
  mark('w:textures');
  // First frames, built up in slices: each render uploads the buffers of the newly visible objects, then shadow
  // casters join group by group so every shadow-depth program compiles in its own task. The canvas stays hidden
  // (behind the splash, or at opacity 0) until the full frame is ready, so the end result is unchanged.
  const top = scene.children.filter((o) => o.visible && !o.isLight);
  const casters = []; scene.traverse((o) => { if (o.castShadow && (o.isMesh || o.isInstancedMesh)) casters.push(o); });
  for (const o of casters) o.castShadow = false;
  for (const o of top) o.visible = false;
  for (let i = 0; i < top.length; i += 4) {
    for (const o of top.slice(i, i + 4)) o.visible = true;
    await yieldTask();
    renderer.render(scene, camera);
  }
  mark('w:first render');
  const groups = [casters.filter((o) => o.isInstancedMesh && !o.customDepthMaterial), casters.filter((o) => o.customDepthMaterial), casters.filter((o) => !o.isInstancedMesh)];
  for (const grp of groups) {
    if (!grp.length) continue;
    for (const o of grp) o.castShadow = true;
    await yieldTask();
    renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
  }
  shadowDirty = 0;
  renderer.domElement.classList.add('is-live');
  mark('w:first shadow ' + (renderer.info.programs || []).length);
  await yieldTask();
  booted = true;
  start();
  return api;
}
