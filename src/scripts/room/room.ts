import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { N8AOPass } from 'n8ao';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Spring1, tickWhileVisible, reducedMotion } from '../motion';
import { Book, BOOK_DEPTH, type Spread, type PageTex } from './book';
import { renderPage, renderLabel, PAGE_W, PAGE_H, type PageSpec } from './pageRenderer';
import type { FigureKind } from './illustrations';
import type { ShelfData, ShelfProject } from './types';
import { surfaceMaps, HEIGHTS, windowCookie, rainbowTexture } from './textures';

export interface RoomState { project: ShelfProject | null; spread: number; count: number }

const BG = '#f3f2ef';
const SHELF_W = 0.98;
const SHELF_D = 0.235;
const SHELF_T = 0.03;
const WALL_Z = -0.14;
const SHELF_GAP = 0.52;
const TOP_Y = 1.56;

/** Three spring channels bundled for vectors. */
class Spring3 {
  x: Spring1; y: Spring1; z: Spring1;
  constructor(v: THREE.Vector3, k: number, d: number) { this.x = new Spring1(v.x, k, d); this.y = new Spring1(v.y, k, d); this.z = new Spring1(v.z, k, d); }
  step(t: THREE.Vector3, out: THREE.Vector3) { return out.set(this.x.step(t.x), this.y.step(t.y), this.z.step(t.z)); }
  set(v: THREE.Vector3) { this.x.x = v.x; this.y.x = v.y; this.z.x = v.z; }
}

function canvasTex(c: HTMLCanvasElement, renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}


/** Page content for one book. Each spread is two block lists, drawn by the shared page renderer. */
async function buildSpreads(p: ShelfProject, renderer: THREE.WebGLRenderer): Promise<Spread[]> {
  let stats: { total: number | null; versions: Record<string, number> } = { total: null, versions: {} };
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 1500);
    stats = await (await fetch(`/api/projects/${p.id}/stats.json`, { signal: ctl.signal })).json();
    clearTimeout(timer);
  } catch { /* stats are optional */ }

  // Very dark spines would make the accent invisible on paper, so those use the house accent
  const accent = ['#1a1814', '#4a4540'].includes(p.spine.toLowerCase()) ? undefined : p.spine;
  const page = (spec: Omit<PageSpec, 'accent'>): PageTex => {
    const r = renderPage({ ...spec, accent });
    return { tex: canvasTex(r.canvas, renderer), hits: r.hits };
  };
  const rel = p.releases;
  const latest = rel[0];
  const kind = (['tools', 'games', 'mods', 'simulations'].includes(p.category) ? p.category : 'tools') as FigureKind;

  const specs: [string, string][] = [];
  if (latest) specs.push(['Latest', latest.version], ['Runs on', latest.platform], ['Released', latest.date]);
  if (p.stack.length) specs.push(['Built with', p.stack.join(', ')]);
  specs.push(['Shelf', p.categoryName]);

  return [
    {
      left: page({ side: 'left', head: p.categoryName, folio: 1, blocks: [
        { k: 'figure', kind, seed: p.id, h: 600, caption: `Fig. 1  ${p.title}` },
        { k: 'display', text: p.title },
        { k: 'lede', text: p.summary }
      ] }),
      right: page({ side: 'right', head: 'Overview', folio: 2, blocks: [
        { k: 'heading', text: 'Overview' },
        { k: 'body', text: p.body || p.summary, dropcap: true },
        { k: 'space', h: 20 },
        { k: 'specs', items: specs },
        ...(p.url ? [{ k: 'button' as const, label: 'Open in browser', href: p.url }] : [])
      ] })
    },
    {
      left: page({ side: 'left', head: p.title, folio: 3, blocks: [
        { k: 'heading', text: 'Downloads' },
        ...(rel.length
          ? [{ k: 'releases' as const, rows: rel.slice(0, 5).map((r) => ({ version: r.version, meta: `${r.platform}  ${r.date}`, notes: r.notes, href: r.href ?? undefined })) }]
          : [{ k: 'lede' as const, text: 'No releases yet. The first one will appear here.' }]),
        { k: 'note', text: `Update feed  /api/projects/${p.id}/latest.json` }
      ] }),
      right: page({ side: 'right', head: 'Statistics', folio: 4, blocks: [
        { k: 'heading', text: 'Statistics' },
        { k: 'stat', value: stats.total == null ? '0' : String(stats.total), label: stats.total == null ? 'Downloads, not counted yet' : 'Downloads in total' },
        ...(rel.length && (stats.total ?? 0) > 0 ? [{ k: 'bars' as const, items: [...rel].reverse().slice(-6).map((r) => ({ label: r.version, value: stats.versions[r.version] ?? 0 })) }] : [])
      ] })
    },
    {
      left: page({ side: 'left', head: p.title, folio: 5, blocks: [
        { k: 'heading', text: 'History' },
        ...(rel.length
          ? [{ k: 'timeline' as const, items: rel.map((r) => ({ date: r.date, title: `Version ${r.version}`, text: r.notes })) }]
          : [{ k: 'lede' as const, text: 'Nothing released yet.' }])
      ] }),
      right: page({ side: 'right', head: 'Devlog', folio: 6, blocks: [
        { k: 'heading', text: 'Devlog' },
        ...(p.log.length
          ? [{ k: 'timeline' as const, items: p.log.map((l) => ({ date: l.date, title: l.title })) }]
          : [{ k: 'lede' as const, text: 'Nothing logged yet.' }])
      ] })
    }
  ];
}

function edgeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f3eee6'; ctx.fillRect(0, 0, 64, 256);
  for (let y = 0; y < 256; y += 2) { ctx.fillStyle = `rgba(120,100,70,${0.05 + (y % 6 === 0 ? 0.05 : 0)})`; ctx.fillRect(0, y, 64, 1); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.rotation = Math.PI / 2;
  return t;
}

export function createRoom(container: HTMLElement, data: ShelfData, onState: (s: RoomState) => void) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  container.appendChild(renderer.domElement);
  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.touchAction = 'pan-y';
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'Bookshelf with projects, select a book to open it');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.34;

  const hq = innerWidth >= 700;
  // Daylight fill from the same side as the sun, without shadows
  const key = new THREE.DirectionalLight('#fffaf2', 0.7);
  key.position.set(-1.3, 2.7, 4.4);
  scene.add(key, key.target);

  // Sun through a window: a spotlight that projects the window (panes, mullions, color fringes)
  // and casts crisp shadows. It follows the shelf in view so its shadow map stays dense.
  const SUN_DIR = new THREE.Vector3(-1.5, 1.35, 2.2).normalize();
  const sun = new THREE.SpotLight('#fff8ee', 4.2, 0, 0.27, 0.04, 0);
  sun.map = windowCookie();
  sun.castShadow = true;
  sun.shadow.mapSize.set(hq ? 4096 : 2048, hq ? 4096 : 2048);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 9;
  sun.shadow.bias = -0.00008;
  sun.shadow.normalBias = 0.004;
  sun.shadow.radius = 1.2;
  scene.add(sun, sun.target);
  const sunAim = new Spring3(new THREE.Vector3(0, TOP_Y + 0.1, -0.05), 0.03, 0.82);
  const fill = new THREE.HemisphereLight('#ffffff', '#e3e0da', 0.24);
  scene.add(fill);

  // Room: white wall and floor
  const plaster = surfaceMaps(HEIGHTS.plaster, 512, 9, [0.82, 1]);
  plaster.normal.repeat.set(8, 6); plaster.roughness.repeat.set(8, 6);
  const lacquer = surfaceMaps(HEIGHTS.lacquer, 256, 1.5, [0.22, 0.36]);
  lacquer.normal.repeat.set(4, 1); lacquer.roughness.repeat.set(4, 1);
  const cloth = surfaceMaps(HEIGHTS.cloth, 256, 5, [0.6, 0.86]);
  cloth.normal.repeat.set(6, 6); cloth.roughness.repeat.set(6, 6);
  const paperSurf = surfaceMaps(HEIGHTS.paper, 256, 2.5, [0.86, 0.98]);
  paperSurf.normal.repeat.set(3, 3); paperSurf.roughness.repeat.set(3, 3);
  const wallMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, roughnessMap: plaster.roughness, normalMap: plaster.normal, normalScale: new THREE.Vector2(0.12, 0.12) });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(12, 8), wallMat);
  wall.position.set(0, 1, WALL_Z);
  wall.receiveShadow = true;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 8), new THREE.MeshStandardMaterial({ color: '#f3f1ed', roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -0.62, 2);
  floor.receiveShadow = true;
  scene.add(wall, floor);
  // Panel seams on the wall, the only trim in the room
  const seamMat = new THREE.MeshBasicMaterial({ color: '#e2ddd4' });
  for (const x of [-0.9, 0.9]) {
    const seam = new THREE.Mesh(new THREE.PlaneGeometry(0.003, 8), seamMat);
    seam.position.set(x, 1, WALL_Z + 0.0005);
    scene.add(seam);
  }

  // Shelves, one per category, all on the same wall
  const shelfMat = new THREE.MeshPhysicalMaterial({ color: '#fbfaf7', roughness: 1, roughnessMap: lacquer.roughness, normalMap: lacquer.normal, normalScale: new THREE.Vector2(0.12, 0.12), clearcoat: 0.5, clearcoatRoughness: 0.18 });
  const shelfY = data.categories.map((_, i) => TOP_Y - i * SHELF_GAP);
  const paperMat = new THREE.MeshStandardMaterial({ color: '#fbf8f2', roughness: 1, roughnessMap: paperSurf.roughness, normalMap: paperSurf.normal, normalScale: new THREE.Vector2(0.25, 0.25) });
  const edgeTex = edgeTexture();
  const books: Book[] = [];
  const rainbow = rainbowTexture();

  data.categories.forEach((cat, i) => {
    const y = shelfY[i];
    const plank = new THREE.Mesh(new RoundedBoxGeometry(SHELF_W, SHELF_T, SHELF_D, 3, 0.004), shelfMat);
    plank.position.set(0, y, WALL_Z + SHELF_D / 2);
    plank.castShadow = plank.receiveShadow = true;
    scene.add(plank);

    const lc = renderLabel(`${String(i + 1).padStart(2, '0')} / ${cat.name}`, 512, 64);
    const label = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.03), new THREE.MeshBasicMaterial({ map: canvasTex(lc, renderer), transparent: true, toneMapped: false }));
    label.position.set(-SHELF_W / 2 + 0.135, y - 0.001, WALL_Z + SHELF_D + 0.0006);
    scene.add(label);

    const list = data.projects.filter((pp) => pp.category === cat.id);
    const rowW = list.reduce((s, pp) => s + pp.t + 0.005, 0);
    let x = -rowW / 2 - 0.08;
    for (const p of list) {
      const b = new Book(p, paperMat, edgeTex, cloth);
      x += b.t / 2;
      b.shelfPos.set(x, y + SHELF_T / 2 + b.h / 2, WALL_Z + 0.012 + BOOK_DEPTH / 2);
      b.group.position.copy(b.shelfPos);
      x += b.t / 2 + 0.005;
      scene.add(b.group);
      books.push(b);
    }

    // Placeholder objects, replaced by your own models later
    const decoY = y + SHELF_T / 2;
    const deco = new THREE.Group();
    if (i % 2 === 0) {
      const plinth = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.05, 0.11, 2, 0.004), shelfMat);
      plinth.position.y = 0.025;
      // Glass prism: real transmission with dispersion splits the light into colors
      const tri = new THREE.Shape([new THREE.Vector2(-0.055, 0), new THREE.Vector2(0.055, 0), new THREE.Vector2(0, 0.095)]);
      const prismGeo = new THREE.ExtrudeGeometry(tri, { depth: 0.085, bevelEnabled: true, bevelThickness: 0.0025, bevelSize: 0.0025, bevelSegments: 3 });
      prismGeo.translate(0, 0.0025, -0.0425);
      const prism = new THREE.Mesh(prismGeo, new THREE.MeshPhysicalMaterial({
        color: '#ffffff', transmission: 1, thickness: 0.09, ior: 1.6, dispersion: 8, roughness: 0.01, metalness: 0, envMapIntensity: 1.6,
        specularIntensity: 1, attenuationColor: new THREE.Color('#d8e8f6'), attenuationDistance: 0.25, clearcoat: 1, clearcoatRoughness: 0
      }));
      prism.position.y = 0.05;
      prism.rotation.y = 0.25 + i * 0.3;
      prism.castShadow = false;
      // The rainbow it throws: on the wall behind and on the shelf beside it
      const rbMat = new THREE.MeshBasicMaterial({ map: rainbow, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const wallBow = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.075), rbMat);
      wallBow.position.set(0.17, 0.12, -SHELF_D / 2 + 0.002);
      wallBow.rotation.z = -0.42;
      const shelfBow = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.05), rbMat.clone());
      shelfBow.material.opacity = 0.4;
      shelfBow.rotation.set(-Math.PI / 2, 0, -0.6);
      shelfBow.position.set(0.14, 0.0015, 0.0);
      deco.add(plinth, prism, wallBow, shelfBow);
    } else {
      const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.032, 0.17, 48), new THREE.MeshPhysicalMaterial({ color: '#e9e3d8', roughness: 0.5, clearcoat: 0.3 }));
      vase.position.y = 0.085;
      deco.add(vase);
    }
    deco.position.set(x + 0.2, decoY, WALL_Z + SHELF_D / 2);
    deco.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material & { transmission?: number } | undefined;
      if (!m || m.type === 'MeshBasicMaterial') return;
      o.receiveShadow = true;
      // Glass lets light through: no hard shadow from the prism
      o.castShadow = !(m.transmission && m.transmission > 0);
    });
    scene.add(deco);
  });

  const hitList = books.flatMap((b) => b.hitMeshes);

  // Camera rig
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 30);
  const camPos = new THREE.Vector3(0, TOP_Y + 0.2, 2);
  const camLook = new THREE.Vector3(0, TOP_Y + 0.15, 0);
  const posSpring = new Spring3(camPos, 0.035, 0.8);
  const lookSpring = new Spring3(camLook, 0.035, 0.8);
  let active = 0;
  let open: Book | null = null;
  let hovered: Book | null = null;
  let panX = 0;
  const pointerN = new THREE.Vector2(0, 0);
  const still = reducedMotion();

  // Post: ambient occlusion for contact shadows where books meet shelves and wall, MSAA target, then tone mapping
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  const ao = hq && !new URLSearchParams(location.search).has('noao') ? new N8AOPass(scene, camera, 1, 1) : null;
  if (ao) {
    // N8AO renders the scene itself and adds denoised ambient occlusion
    Object.assign(ao.configuration, { aoRadius: 0.22, distanceFalloff: 0.6, intensity: 2.2, aoSamples: 16, denoiseSamples: 8, denoiseRadius: 10, gammaCorrection: false, halfRes: false });
    composer.addPass(ao);
  } else composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new OutputPass());
  if (hq) composer.addPass(new SMAAPass());

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  resize();

  const tanHalf = () => Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const shelfFitWidth = () => Math.min(1.3, Math.max(0.62, camera.aspect * 0.7));

  function targets(outPos: THREE.Vector3, outLook: THREE.Vector3) {
    if (open) {
      const c = new THREE.Vector3(open.presentPos.x - BOOK_DEPTH / 2, open.presentPos.y, open.presentPos.z);
      const dw = (BOOK_DEPTH * 2 * (camera.aspect < 0.8 ? 1.12 : 1.2)) / 2 / (tanHalf() * camera.aspect);
      const dh = (open.h * 1.3) / 2 / tanHalf();
      const dist = Math.max(dw, dh) + 0.04;
      // Look slightly above the book so it sits below the section header
      outLook.set(c.x, c.y + open.h * 0.08, c.z);
      outPos.set(c.x, c.y + open.h * 0.08 + dist * 0.16, c.z + dist);
      return;
    }
    const y = shelfY[active] + (camera.aspect < 0.8 ? 0.27 : 0.15);
    const fitW = shelfFitWidth();
    const dist = fitW / 2 / (tanHalf() * camera.aspect);
    const maxPan = Math.max(0, (SHELF_W - fitW) / 2 + 0.05);
    panX = THREE.MathUtils.clamp(panX, -maxPan, maxPan);
    const px = still ? 0 : pointerN.x * 0.06, py = still ? 0 : pointerN.y * 0.04;
    outLook.set(panX, y, 0);
    outPos.set(panX + px, y + 0.26 + py, dist + 0.1);
  }

  function emit() {
    onState({ project: open?.project ?? null, spread: open?.spread ?? 0, count: open?.spreadCount ?? 0 });
  }

  async function openBook(b: Book) {
    if (open === b) return;
    if (open) closeBook();
    open = b;
    b.hoverTarget = 0;
    const y = shelfY[active];
    b.presentPos.set(camLook.x + BOOK_DEPTH / 2, y + 0.2, 0.34);
    b.presentQuat.setFromEuler(new THREE.Euler(-0.2, -Math.PI / 2, 0, 'XYZ'));
    b.presentTarget = 1;
    if (!b.spreads) b.setSpreads(await buildSpreads(b.project, renderer));
    if (open === b) b.openTarget = 1;
    emit();
  }

  function closeBook() {
    if (!open) return;
    open.openTarget = 0;
    const b = open;
    setTimeout(() => { if (open !== b) b.presentTarget = 0; }, 450);
    open = null;
    emit();
  }

  function turn(dir: 1 | -1) {
    if (open?.turn(dir)) emit();
  }

  // Input
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let down: { x: number; y: number; pan: number } | null = null;
  function setNdc(e: PointerEvent) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    pointerN.set(ndc.x, ndc.y);
  }
  canvas.addEventListener('pointermove', (e) => {
    setNdc(e);
    if (down && !open) {
      const r = canvas.getBoundingClientRect();
      const dx = e.clientX - down.x;
      if (Math.abs(dx) > 6) panX = down.pan - (dx / r.width) * shelfFitWidth();
    }
    if (open) {
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects([open.leftPage, open.rightPage], false)[0];
      canvas.style.cursor = hit ? 'pointer' : 'default';
      return;
    }
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(hitList, false)[0];
    const b = (hit?.object.userData.book as Book | undefined) ?? null;
    if (b !== hovered) {
      if (hovered) hovered.hoverTarget = 0;
      hovered = b;
      if (b) b.hoverTarget = 1;
    }
    canvas.style.cursor = b ? 'pointer' : 'default';
  });
  canvas.addEventListener('pointerleave', () => { if (hovered) hovered.hoverTarget = 0; hovered = null; pointerN.set(0, 0); down = null; });
  canvas.addEventListener('pointerdown', (e) => { setNdc(e); down = { x: e.clientX, y: e.clientY, pan: panX }; });
  canvas.addEventListener('pointerup', (e) => {
    const moved = down ? Math.hypot(e.clientX - down.x, e.clientY - down.y) : 0;
    down = null;
    if (moved > 6) return;
    setNdc(e);
    ray.setFromCamera(ndc, camera);
    if (open) {
      const hit = ray.intersectObjects([open.leftPage, open.rightPage], false)[0];
      if (hit && hit.uv && open.spreads) {
        const side = hit.object.userData.page as 'left' | 'right';
        const s = open.spreads[open.spread][side];
        const px = hit.uv.x * PAGE_W, py = (1 - hit.uv.y) * PAGE_H;
        const link = s.hits.find((h) => px >= h.x && px <= h.x + h.w && py >= h.y && py <= h.y + h.h);
        if (link) { window.open(link.href, link.href.startsWith('/') ? '_self' : '_blank', 'noopener'); return; }
        turn(side === 'right' ? 1 : -1);
        return;
      }
      const other = ray.intersectObjects(hitList, false)[0]?.object.userData.book as Book | undefined;
      if (other && other !== open) { openBook(other); return; }
      if (!hit && other !== open) closeBook();
      return;
    }
    const b = ray.intersectObjects(hitList, false)[0]?.object.userData.book as Book | undefined;
    if (b) openBook(b);
  });

  const timer = new THREE.Timer();
  const tmpPos = new THREE.Vector3(), tmpLook = new THREE.Vector3();
  tickWhileVisible(container, () => {
    timer.update();
    const dt = Math.min(0.1, timer.getDelta());
    targets(camPos, camLook);
    const steps = Math.min(4, Math.max(1, Math.round(dt * 60)));
    for (let i = 0; i < steps; i++) { posSpring.step(camPos, tmpPos); lookSpring.step(camLook, tmpLook); }
    camera.position.copy(tmpPos);
    camera.lookAt(tmpLook);
    for (const b of books) b.update(dt);
    // While reading, the window slides so the open book sits inside one pane
    const aimTarget = open ? new THREE.Vector3(open.presentPos.x - BOOK_DEPTH / 2 + 0.55, open.presentPos.y + 0.6, -0.05) : new THREE.Vector3(panX * 0.5 + 0.26, shelfY[active] + 0.3, -0.05);
    for (let i = 0; i < steps; i++) sunAim.step(aimTarget, sun.target.position);
    sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 5);
    sun.target.updateMatrixWorld();
    composer.render();
  });

  // Start on the first shelf without a camera flight
  targets(camPos, camLook);
  posSpring.set(camPos);
  lookSpring.set(camLook);
  sun.target.position.set(0.26, shelfY[0] + 0.3, -0.05);
  sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 5);

  return {
    setCategory(id: string) {
      const i = data.categories.findIndex((c) => c.id === id);
      if (i < 0 || i === active) return;
      closeBook();
      active = i;
      panX = 0;
    },
    openProject(id: string) { const b = books.find((x) => x.project.id === id); if (b) openBook(b); },
    close: closeBook,
    turn,
    get openBook() { return open; }
  };
}
