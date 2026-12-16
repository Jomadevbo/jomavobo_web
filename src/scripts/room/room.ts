import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { N8AOPass } from 'n8ao';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CATEGORY_COLORS } from '../../lib/categories';
import { settings } from '../settings';
import { StylePass, LOOKS, NO_INK, type LookName } from './stylePass';
import { Spring1, tickWhileVisible, reducedMotion } from '../motion';
import { Book, BOOK_DEPTH, type Spread, type PageTex } from './book';
import { renderPage, renderLabel, PAGE_W, PAGE_H, type PageSpec } from './pageRenderer';
import type { FigureKind } from './illustrations';
import type { ShelfData, ShelfProject } from './types';
import { surfaceMaps, HEIGHTS, windowCookie, woodMaps, type SurfaceMaps } from './textures';
import { createMonitor } from './terminal';
import { dressShelf, dressSideboard, fairyLights } from './props';
import { objectEvents, createObject, specOf, type RoomObjectSpec } from './objects';

/** ready: the book is open and the camera has arrived, the flat reader can take over */
export interface RoomState { project: ShelfProject | null; spread: number; count: number; ready: boolean }

// Evening room: warm low sun, darker plaster, oak and amber LED strips
const BG = '#1c1612';
const SHELF_W = 0.98;
const SHELF_D = 0.235;
const SHELF_T = 0.03;
const WALL_Z = -0.14;
const SHELF_GAP = 0.52;
const TOP_Y = 1.56;
const FLOOR_Y = -0.82;
const SIDE_X = -1.35;
const SIDEBOARD_TOP = -0.3;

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
      // Same layout as the flat reader's first spread, so the hand over does not jump
      left: page({ side: 'left', head: p.categoryName, folio: 1, blocks: [
        { k: 'space', h: 40 },
        { k: 'display', text: p.title },
        { k: 'lede', text: p.summary }
      ] }),
      right: page({ side: 'right', head: ' ', folio: 2, blocks: [
        { k: 'space', h: 120 },
        { k: 'figure', kind, seed: p.id + '0', h: 700, caption: p.shots[0]?.caption ?? (p.shots.length ? '' : 'Screenshots coming soon') }
      ] })
    },
    {
      left: page({ side: 'left', head: p.title, folio: 3, blocks: [
        { k: 'heading', text: 'Overview' },
        { k: 'body', text: p.body || p.summary },
        { k: 'space', h: 20 },
        { k: 'specs', items: specs }
      ] }),
      right: page({ side: 'right', head: 'Screens', folio: 4, blocks: [{ k: 'figure', kind, seed: p.id + '99', h: 700, caption: '' }] })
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

/**
 * The room around the shelves: oak floor, a side wall with a tall window the sun shines
 * through, a skirting board and a white sideboard with an oak top under the shelves.
 */
function buildArchitecture(scene: THREE.Scene, wallMat: THREE.Material, lacquer: SurfaceMaps) {
  const add = (m: THREE.Mesh, cast = true) => { m.castShadow = cast; m.receiveShadow = true; scene.add(m); return m; };
  const oak = woodMaps();
  const floorMaps = (rx: number, ry: number) => {
    const c = { map: oak.map.clone(), normalMap: oak.normal.clone(), roughnessMap: oak.roughness.clone() };
    Object.values(c).forEach((t) => { t.repeat.set(rx, ry); t.needsUpdate = true; });
    return c;
  };
  const floor = add(new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshStandardMaterial({ ...floorMaps(6, 6), roughness: 1, normalScale: new THREE.Vector2(0.3, 0.3) })), false);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0.5, FLOOR_Y, 3.8);

  // Skirting along the back wall
  const white = new THREE.MeshPhysicalMaterial({ color: '#e6dccd', roughness: 1, roughnessMap: lacquer.roughness, normalMap: lacquer.normal, normalScale: new THREE.Vector2(0.1, 0.1), clearcoat: 0.4, clearcoatRoughness: 0.2 });
  add(new THREE.Mesh(new THREE.BoxGeometry(6, 0.08, 0.015), white)).position.set(1.6, FLOOR_Y + 0.04, WALL_Z + 0.0075);

  // Side wall with a tall window opening, built as four blocks around the hole
  const T = 0.14, Z0 = WALL_Z, Z1 = 4.2, WZ0 = 0.6, WZ1 = 3.0, WY0 = 1.2, WY1 = 3.9, Y0 = FLOOR_Y, Y1 = 4.3;
  const block = (z0: number, z1: number, y0: number, y1: number) => {
    const m = add(new THREE.Mesh(new THREE.BoxGeometry(T, y1 - y0, z1 - z0), wallMat));
    m.position.set(SIDE_X - T / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  };
  block(Z0, WZ0, Y0, Y1);
  block(WZ1, Z1, Y0, Y1);
  block(WZ0, WZ1, Y0, WY0);
  block(WZ0, WZ1, WY1, Y1);

  // Window: slim white frame, two mullions and glass that lets the light through
  const frame = (w: number, h: number, d: number, x: number, y: number, z: number) => add(new THREE.Mesh(new THREE.BoxGeometry(d, h, w), white)).position.set(x, y, z);
  const fx = SIDE_X - T / 2, fw = 0.05;
  frame(WZ1 - WZ0, fw, T * 0.6, fx, WY0 + fw / 2, (WZ0 + WZ1) / 2);
  frame(WZ1 - WZ0, fw, T * 0.6, fx, WY1 - fw / 2, (WZ0 + WZ1) / 2);
  frame(fw, WY1 - WY0, T * 0.6, fx, (WY0 + WY1) / 2, WZ0 + fw / 2);
  frame(fw, WY1 - WY0, T * 0.6, fx, (WY0 + WY1) / 2, WZ1 - fw / 2);
  frame(0.03, WY1 - WY0, T * 0.4, fx, (WY0 + WY1) / 2, (WZ0 + WZ1) / 2);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(WZ1 - WZ0, WY1 - WY0), new THREE.MeshPhysicalMaterial({ color: '#ffffff', transmission: 1, roughness: 0.05, ior: 1.5, thickness: 0.01, transparent: true, opacity: 0.25 }));
  glass.rotation.y = Math.PI / 2;
  glass.position.set(fx, (WY0 + WY1) / 2, (WZ0 + WZ1) / 2);
  scene.add(glass);
  // Window sill inside
  add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.03, WZ1 - WZ0 + 0.1), white)).position.set(SIDE_X + 0.04, WY0 - 0.015, (WZ0 + WZ1) / 2);

  // Sideboard under the shelves: white body, two drawers, oak top, recessed plinth
  const SB_W = 1.2, SB_D = 0.42, SB_H = SIDEBOARD_TOP - FLOOR_Y, z = WALL_Z + SB_D / 2;
  const charcoal = new THREE.MeshPhysicalMaterial({ color: '#2b2622', roughness: 0.75, clearcoat: 0.3, clearcoatRoughness: 0.35 });
  const body = add(new THREE.Mesh(new RoundedBoxGeometry(SB_W, SB_H - 0.1, SB_D, 3, 0.006), charcoal));
  body.position.set(0.1, FLOOR_Y + 0.1 + (SB_H - 0.1) / 2 - 0.02, z);
  add(new THREE.Mesh(new THREE.BoxGeometry(SB_W - 0.1, 0.08, SB_D - 0.06), new THREE.MeshStandardMaterial({ color: '#171411', roughness: 0.8 }))).position.set(0.1, FLOOR_Y + 0.04, z - 0.02);
  const top = add(new THREE.Mesh(new RoundedBoxGeometry(SB_W + 0.02, 0.028, SB_D + 0.02, 3, 0.004), new THREE.MeshStandardMaterial({ ...floorMaps(1.2, 0.4), roughness: 1, normalScale: new THREE.Vector2(0.25, 0.25) })));
  top.position.set(0.1, SIDEBOARD_TOP - 0.014, z);
  // Drawer gaps and recessed grips
  const gap = new THREE.MeshStandardMaterial({ color: '#141210', roughness: 0.9 });
  const front = z + SB_D / 2 + 0.0008;
  const bodyMid = FLOOR_Y + 0.08 + (SB_H - 0.1) / 2;
  add(new THREE.Mesh(new THREE.PlaneGeometry(0.003, SB_H - 0.14), gap), false).position.set(0.1, bodyMid, front);
  for (const x of [-0.2, 0.4]) add(new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.006), gap), false).position.set(x, SIDEBOARD_TOP - 0.07, front);
}

/**
 * Builds the room in stages. Between stages the browser gets a frame, so the page stays responsive
 * and the loader can show progress; nothing big happens in one go (texture generation, every book
 * cover, GPU uploads and shader compilation are all spread out).
 */
export async function createRoom(container: HTMLElement, data: ShelfData, onState: (s: RoomState) => void, onProgress?: (p: number, label: string) => void) {
  const breathe = (p: number, label: string) => {
    onProgress?.(p, label);
    return new Promise<void>((res) => requestAnimationFrame(() => setTimeout(res, 0)));
  };
  await breathe(0.02, 'Unlocking the door');
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  // Pixel ratio adapts at runtime (see the frame loop); this is the ceiling
  const maxDpr = Math.min(devicePixelRatio, 1.75);
  // Start a step below the ceiling; the adaptive loop climbs if the device keeps up
  let dpr = Math.min(maxDpr, 1.5);
  renderer.setPixelRatio(dpr);
  // Glass refraction samples a half resolution copy of the scene: invisible through a blurry prism, half the cost
  renderer.transmissionResolutionScale = 0.5;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // The shadow map is only redrawn when something that casts or receives a shadow moves
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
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
  scene.environmentIntensity = 0.2;

  const hq = innerWidth >= 700;
  // Daylight fill from the same side as the sun, without shadows
  const key = new THREE.DirectionalLight('#ffd8ae', 0.42);
  key.position.set(-1.3, 2.7, 4.4);
  scene.add(key, key.target);

  // Sun through the window in the side wall: a spotlight with crisp shadows. The window frame and
  // mullions are real geometry, so their shadows land exactly. The cone follows the shelf in view
  // so the shadow map stays dense.
  const SUN_DIR = new THREE.Vector3(-1.5, 1.35, 2.2).normalize();
  const sun = new THREE.SpotLight('#ffc48a', 3.8, 0, 0.27, 0.04, 0);
  sun.map = windowCookie();
  sun.castShadow = true;
  sun.shadow.mapSize.set(hq ? 4096 : 2048, hq ? 4096 : 2048);
  sun.shadow.camera.near = 0.3;
  sun.shadow.camera.far = 9;
  sun.shadow.bias = -0.00008;
  sun.shadow.normalBias = 0.004;
  sun.shadow.radius = 1.2;
  scene.add(sun, sun.target);
  const sunAim = new Spring3(new THREE.Vector3(0, TOP_Y + 0.1, -0.05), 0.03, 0.82);
  const fill = new THREE.HemisphereLight('#ffe6cc', '#2e241c', 0.16);
  scene.add(fill);

  await breathe(0.08, 'Mixing plaster');
  // Room: wall and floor
  const plaster = surfaceMaps(HEIGHTS.plaster, 512, 9, [0.82, 1]);
  plaster.normal.repeat.set(8, 6); plaster.roughness.repeat.set(8, 6);
  await breathe(0.13, 'Weaving cloth');
  const lacquer = surfaceMaps(HEIGHTS.lacquer, 256, 1.5, [0.22, 0.36]);
  lacquer.normal.repeat.set(4, 1); lacquer.roughness.repeat.set(4, 1);
  const cloth = surfaceMaps(HEIGHTS.cloth, 256, 5, [0.6, 0.86]);
  cloth.normal.repeat.set(6, 6); cloth.roughness.repeat.set(6, 6);
  const paperSurf = surfaceMaps(HEIGHTS.paper, 256, 2.5, [0.86, 0.98]);
  paperSurf.normal.repeat.set(3, 3); paperSurf.roughness.repeat.set(3, 3);
  const wallMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, roughnessMap: plaster.roughness, normalMap: plaster.normal, normalScale: new THREE.Vector2(0.12, 0.12) });
  // The plaster takes a light wash of the selected category's colour
  const WALL = '#a08a74';
  const wallTarget = new THREE.Color(WALL);
  const setWallTint = (id: string) => {
    const c = CATEGORY_COLORS[id as keyof typeof CATEGORY_COLORS];
    wallTarget.set(WALL);
    if (c) wallTarget.lerp(new THREE.Color(c.soft), 0.16);
  };
  setWallTint(data.categories[0]?.id ?? 'tools');
  wallMat.color.copy(wallTarget);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(12, 8), wallMat);
  wall.position.set(0, 1, WALL_Z);
  wall.receiveShadow = true;
  scene.add(wall);
  await breathe(0.18, 'Laying the floor');
  buildArchitecture(scene, wallMat, lacquer);
  await breathe(0.24, 'Cutting oak shelves');
  // Panel seams on the wall, the only trim in the room
  const seamMat = new THREE.MeshBasicMaterial({ color: '#7d6a58' });
  for (const x of [-0.9, 0.9]) {
    const seam = new THREE.Mesh(new THREE.PlaneGeometry(0.003, 8), seamMat);
    seam.position.set(x, 1, WALL_Z + 0.0005);
    scene.add(seam);
  }

  // Shelves, one per category, all on the same wall
  // Oak shelves with an oiled sheen
  const oak = woodMaps();
  const shelfMat = new THREE.MeshPhysicalMaterial({ map: oak.map, normalMap: oak.normal, roughnessMap: oak.roughness, roughness: 1, color: '#d8b48e', normalScale: new THREE.Vector2(0.3, 0.3), clearcoat: 0.25, clearcoatRoughness: 0.4 });
  // Amber LED strip under every shelf, washing the wall and the books below
  const ledMat = new THREE.MeshBasicMaterial({ color: '#ffc98a', toneMapped: false });
  const washTex = (() => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(128, 0, 4, 128, 0, 150);
    grad.addColorStop(0, 'rgba(255, 190, 120, 0.9)'); grad.addColorStop(0.35, 'rgba(255, 160, 90, 0.35)'); grad.addColorStop(1, 'rgba(255, 150, 80, 0)');
    g.save(); g.scale(1, 0.85); g.fillStyle = grad; g.fillRect(0, 0, 256, 151); g.restore();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const washMat = new THREE.MeshBasicMaterial({ map: washTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55, toneMapped: false });
  const shelfY = data.categories.map((_, i) => TOP_Y - i * SHELF_GAP);
  const paperMat = new THREE.MeshStandardMaterial({ color: '#fbf8f2', roughness: 1, roughnessMap: paperSurf.roughness, normalMap: paperSurf.normal, normalScale: new THREE.Vector2(0.25, 0.25) });
  const edgeTex = edgeTexture();
  const books: Book[] = [];
  const decoSpots: THREE.Vector3[] = [];

  const total = data.projects.length;
  for (const [i, cat] of data.categories.entries()) {
    const y = shelfY[i];
    const plank = new THREE.Mesh(new RoundedBoxGeometry(SHELF_W, SHELF_T, SHELF_D, 3, 0.004), shelfMat);
    plank.position.set(0, y, WALL_Z + SHELF_D / 2);
    plank.castShadow = plank.receiveShadow = true;
    scene.add(plank);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(SHELF_W - 0.06, 0.003, 0.008), ledMat);
    strip.position.set(0, y - SHELF_T / 2 - 0.0016, WALL_Z + SHELF_D - 0.03);
    scene.add(strip);
    const wash = new THREE.Mesh(new THREE.PlaneGeometry(SHELF_W * 1.5, 0.5), washMat);
    wash.position.set(0, y - SHELF_T / 2 - 0.25, WALL_Z + 0.002);
    wash.layers.set(NO_INK);
    scene.add(wash);
    const led = new THREE.PointLight('#ffb36e', 0.09, 0.9, 2);
    led.position.set(0, y - SHELF_T / 2 - 0.03, WALL_Z + SHELF_D - 0.05);
    scene.add(led);

    const lc = renderLabel(cat.name, 512, 64);
    const label = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.03), new THREE.MeshBasicMaterial({ map: canvasTex(lc, renderer), transparent: true, toneMapped: false }));
    label.position.set(-SHELF_W / 2 + 0.135, y - 0.001, WALL_Z + SHELF_D + 0.0006);
    scene.add(label);

    const list = data.projects.filter((pp) => pp.category === cat.id);
    const rowW = list.reduce((s, pp) => s + pp.t + 0.005, 0);
    let x = -rowW / 2 - 0.08;
    for (const p of list) {
      // Every cover is a generated canvas: one book per frame
      await breathe(0.28 + 0.44 * (books.length / Math.max(1, total)), `Binding books ${books.length + 1} / ${total}`);
      const b = new Book(p, paperMat, edgeTex, cloth);
      x += b.t / 2;
      b.shelfPos.set(x, y + SHELF_T / 2 + b.h / 2, WALL_Z + 0.012 + BOOK_DEPTH / 2);
      b.group.position.copy(b.shelfPos);
      x += b.t / 2 + 0.005;
      scene.add(b.group);
      books.push(b);
    }

    decoSpots.push(new THREE.Vector3(x + 0.2, y + SHELF_T / 2, WALL_Z + SHELF_D / 2));
    // Lived-in clutter around the books, and fairy lights along the wall above
    scene.add(dressShelf(i, y + SHELF_T / 2, WALL_Z + SHELF_D / 2, WALL_Z + SHELF_D, WALL_Z, -rowW / 2 - 0.08, x, SHELF_W / 2));
    await breathe(0.28 + 0.44 * (books.length / Math.max(1, total)), 'Hanging fairy lights');
    scene.add(fairyLights(-0.62, 0.62, y + 0.43, WALL_Z + 0.004, 0.06, 3, i + 1));
  }

  const hitList = books.flatMap((b) => b.hitMeshes);

  await breathe(0.75, 'Booting the terminal');
  // Monitor on the sideboard, the techy half of the room
  const monitor = createMonitor(data.projects);
  monitor.group.position.set(-0.24, SIDEBOARD_TOP, WALL_Z + 0.31);
  monitor.group.rotation.y = 0.22;
  scene.add(monitor.group);
  scene.add(dressSideboard(SIDEBOARD_TOP, WALL_Z));

  // Placed objects: one system for built-in decoration and uploaded models
  const objects = new THREE.Group();
  scene.add(objects);
  const addObject = (spec: RoomObjectSpec) => { const o = createObject(spec); objects.add(o); objectEvents.dispatchEvent(new Event('change')); return o; };
  const defaults = (): RoomObjectSpec[] => [
    ...decoSpots.map((p, i) => ({ id: `default-${i}`, src: i % 2 === 0 ? 'builtin:prism' : 'builtin:vase', name: i % 2 === 0 ? 'Prism' : 'Vase', position: p.toArray() as [number, number, number], rotation: [0, 0.25 + i * 0.3, 0] as [number, number, number], scale: 1 })),
    { id: 'default-sideboard', src: 'builtin:sphere', name: 'Sphere', position: [0.38, SIDEBOARD_TOP, WALL_Z + 0.21], rotation: [0, 0, 0], scale: 1.3 }
  ];
  fetch('/api/room/scene')
    .then((r) => (r.ok ? r.json() : { saved: false, objects: [] }))
    .catch(() => ({ saved: false, objects: [] }))
    .then((s: { saved: boolean; objects: RoomObjectSpec[] }) => { (s.saved ? s.objects : defaults()).forEach(addObject); });

  // Camera rig
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 30);
  camera.layers.enable(NO_INK);
  const camPos = new THREE.Vector3(0, TOP_Y + 0.2, 2);
  const camLook = new THREE.Vector3(0, TOP_Y + 0.15, 0);
  // Heavily damped: the camera glides in and never overshoots
  const posSpring = new Spring3(camPos, 0.018, 0.76);
  const lookSpring = new Spring3(camLook, 0.018, 0.76);
  let active = 0;
  let open: Book | null = null;
  let hovered: Book | null = null;
  let panX = 0;
  // Look around: yaw and pitch offsets from dragging
  let yaw = 0, pitch = 0;
  let editing = false;
  const pointerN = new THREE.Vector2(0, 0);
  const still = reducedMotion();

  // Post: ambient occlusion for contact shadows where books meet shelves and wall, MSAA target, then tone mapping
  const useAo = hq && !new URLSearchParams(location.search).has('noao');
  // N8AO renders the scene into its own target, so the composer buffers only need MSAA without it
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: useAo ? 0 : 4 }));
  const ao = useAo ? new N8AOPass(scene, camera, 1, 1) : null;
  if (ao) {
    // N8AO renders the scene itself and adds denoised ambient occlusion
    Object.assign(ao.configuration, { aoRadius: 0.22, distanceFalloff: 0.6, intensity: 2.2, aoSamples: 12, denoiseSamples: 8, denoiseRadius: 8, gammaCorrection: false, halfRes: true, depthAwareUpsampling: true });
    composer.addPass(ao);
  } else composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new OutputPass());
  // Stylised look after tone mapping, so it works on display colours; SMAA then smooths the ink
  const params = new URLSearchParams(location.search);
  // ?look= in the address overrides the saved setting (handy for comparing)
  const startLook = (params.get('look') ?? settings.get().look) as LookName;
  const style = new StylePass(scene, camera, startLook in LOOKS ? startLook : 'ink');
  composer.addPass(style);
  if (hq) composer.addPass(new SMAAPass());

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  }
  // Render on demand: frames are only drawn while something moves, plus a short tail so springs settle
  let dirty = 30;
  // Shaders compile in the background (parallel compile where the driver supports it), so scrolling
  // into the room never stalls on a synchronous compile. The canvas fades in once they are ready.
  let ready = false;
  renderer.domElement.style.opacity = '0';
  renderer.domElement.style.transition = 'opacity 0.6s ease';
  const invalidate = (frames = 30) => { dirty = Math.max(dirty, frames); };
  new ResizeObserver(() => { resize(); invalidate(); }).observe(container);
  resize();
  objectEvents.addEventListener('change', () => { renderer.shadowMap.needsUpdate = true; invalidate(); });

  const tanHalf = () => Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const shelfFitWidth = () => Math.min(1.3, Math.max(0.62, camera.aspect * 0.7));

  function targets(outPos: THREE.Vector3, outLook: THREE.Vector3) {
    if (open) {
      const c = new THREE.Vector3(open.presentPos.x - BOOK_DEPTH / 2, open.presentPos.y, open.presentPos.z);
      // While it comes out the book sits below the header; once open the camera flies in until
      // the spread fills the stage, which is where the flat reader takes over
      const near = open.isOpen;
      const dw = (BOOK_DEPTH * 2 * (camera.aspect < 0.8 ? 1.12 : near ? 1.02 : 1.2)) / 2 / (tanHalf() * camera.aspect);
      const dh = (open.h * (near ? 1.04 : 1.3)) / 2 / tanHalf();
      const dist = Math.max(dw, dh) + (near ? 0 : 0.04);
      const lift = near ? 0 : open.h * 0.08;
      outLook.set(c.x, c.y + lift, c.z);
      outPos.set(c.x, c.y + lift + dist * (near ? 0.04 : 0.16), c.z + dist);
      return;
    }
    const y = shelfY[active] + (camera.aspect < 0.8 ? 0.27 : 0.15);
    const fitW = shelfFitWidth();
    const dist = fitW / 2 / (tanHalf() * camera.aspect);
    const maxPan = Math.max(0, (SHELF_W - fitW) / 2 + 0.05);
    panX = THREE.MathUtils.clamp(panX, -maxPan, maxPan);
    const px = still ? 0 : pointerN.x * 0.06, py = still ? 0 : pointerN.y * 0.04;
    outLook.set(panX, y, 0);
    // Orbit the camera around the shelf by the drag offsets
    const r = dist + 0.1;
    outPos.set(panX + px + Math.sin(yaw) * r, y + 0.26 + py + Math.sin(pitch) * r, Math.cos(yaw) * Math.cos(pitch) * r);
  }

  let readerReady = false;
  function emit() {
    onState({ project: open?.project ?? null, spread: open?.spread ?? 0, count: open?.spreadCount ?? 0, ready: readerReady });
  }

  async function openBook(b: Book) {
    if (open === b) return;
    if (open) closeBook();
    open = b;
    readerReady = false;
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
    readerReady = false;
    emit();
  }

  function turn(dir: 1 | -1) {
    if (open?.turn(dir)) emit();
  }

  // Input
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let down: { x: number; y: number; pan: number; yaw: number; pitch: number } | null = null;
  function setNdc(e: PointerEvent) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    pointerN.set(ndc.x, ndc.y);
  }
  canvas.addEventListener('pointermove', (e) => {
    if (editing) return;
    setNdc(e);
    if (down && !open) {
      const r = canvas.getBoundingClientRect();
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (Math.hypot(dx, dy) > 6) {
        // Phones pan along the shelf, larger screens look around the room
        if (camera.aspect < 0.8) panX = down.pan - (dx / r.width) * shelfFitWidth();
        else {
          yaw = THREE.MathUtils.clamp(down.yaw - (dx / r.width) * 1.2, -0.55, 0.4);
          pitch = THREE.MathUtils.clamp(down.pitch + (dy / r.height) * 0.6, -0.15, 0.3);
        }
      }
    }
    if (open) {
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects([open.leftPage, open.rightPage], false)[0];
      canvas.style.cursor = hit ? 'pointer' : 'default';
      canvas.dataset.cursor = hit ? 'hover' : 'read';
      delete canvas.dataset.cursorLabel;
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
    // Tell the site cursor what a click would do here
    canvas.dataset.cursor = b ? 'hover' : 'drag';
    if (b) canvas.dataset.cursorLabel = 'Open'; else delete canvas.dataset.cursorLabel;
  });
  canvas.addEventListener('pointerleave', () => { if (hovered) hovered.hoverTarget = 0; hovered = null; pointerN.set(0, 0); down = null; });
  canvas.addEventListener('pointerdown', (e) => { if (editing) return; setNdc(e); down = { x: e.clientX, y: e.clientY, pan: panX, yaw, pitch }; });
  canvas.addEventListener('pointerup', (e) => {
    if (editing) return;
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

  let onEditTick: (() => void) | null = null;
  const timer = new THREE.Timer();
  const lastCam = new THREE.Vector3(), lastLook = new THREE.Vector3(), lastSun = new THREE.Vector3();
  const tmpPos = new THREE.Vector3(), tmpLook = new THREE.Vector3();
  tickWhileVisible(container, () => {
    timer.update();
    const dt = Math.min(0.1, timer.getDelta());
    const steps = Math.min(4, Math.max(1, Math.round(dt * 60)));
    if (editing) {
      onEditTick?.();
    } else {
      targets(camPos, camLook);
      for (let i = 0; i < steps; i++) { posSpring.step(camPos, tmpPos); lookSpring.step(camLook, tmpLook); }
      camera.position.copy(tmpPos);
      camera.lookAt(tmpLook);
      const arrived = !!open && open.isOpen && tmpPos.distanceTo(camPos) < 0.03;
      if (arrived && !readerReady) { readerReady = true; emit(); }
    }
    // Wall colour eases toward the selected category's tint
    const before = wallMat.color.getHex();
    wallMat.color.lerp(wallTarget, 1 - Math.exp(-dt * 3));
    const wallChanged = wallMat.color.getHex() !== before;
    let booksMoving = false;
    for (const b of books) { if (b.moving) booksMoving = true; b.update(dt); }
    style.calmTarget = open || editing ? 1 : 0;
    const styleMoving = style.settling;
    style.update(dt);
    const aimTarget = new THREE.Vector3(0.2, (editing ? camLook.y : shelfY[active]) + 0.1, -0.05);
    lastSun.copy(sun.target.position);
    for (let i = 0; i < steps; i++) sunAim.step(aimTarget, sun.target.position);
    sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 5);
    sun.target.updateMatrixWorld();

    // Below a tenth of a millimetre per frame nothing visible changes
    const sunMoving = lastSun.distanceToSquared(sun.target.position) > 1e-8;
    const camMoving = lastCam.distanceToSquared(camera.position) > 1e-10 || lastLook.distanceToSquared(tmpLook) > 1e-10;
    lastCam.copy(camera.position);
    lastLook.copy(tmpLook);
    if (sunMoving || booksMoving || editing) renderer.shadowMap.needsUpdate = true;
    // The monitor only asks for a frame when its screen changes and the reader is not covering the room
    const screenChanged = !readerReady && monitor.tick(timer.getElapsed());
    if (camMoving || sunMoving || booksMoving || styleMoving || wallChanged || editing) invalidate(4);
    else if (screenChanged) invalidate(1);
    if (dirty <= 0 || !ready) { frames = 0; return; }
    dirty--;
    composer.render();
    adapt(dt);
  });

  // Adaptive resolution: if frames run slow, drop the pixel ratio a step; climb back after a long fast stretch
  let frames = 0, ema = 1 / 60, slow = 0, fast = 0;
  function adapt(dt: number) {
    // The first frames after an idle stretch carry the gap in dt, skip them
    if (++frames < 3) return;
    ema += (dt - ema) * 0.08;
    slow = ema > 1 / 38 ? slow + 1 : 0;
    fast = ema < 1 / 56 ? fast + 1 : 0;
    if (slow > 40 && dpr > 1) { dpr = Math.max(1, dpr - 0.25); slow = 0; resize(); }
    else if (fast > 240 && dpr < maxDpr) { dpr = Math.min(maxDpr, dpr + 0.25); fast = 0; resize(); }
  }

  // Start on the first shelf without a camera flight
  targets(camPos, camLook);
  posSpring.set(camPos);
  lookSpring.set(camLook);
  sun.target.position.set(0.2, shelfY[0] + 0.1, -0.05);
  sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 5);

  // Hand textures to the GPU a few at a time, then compile shaders (in parallel where supported)
  const textures = new Set<THREE.Texture>();
  scene.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    for (const mat of Array.isArray(m) ? m : m ? [m] : []) for (const v of Object.values(mat)) if (v && (v as THREE.Texture).isTexture) textures.add(v as THREE.Texture);
  });
  const texList = [...textures];
  for (let k = 0; k < texList.length;) {
    const t0 = performance.now();
    while (k < texList.length && performance.now() - t0 < 8) renderer.initTexture(texList[k++]);
    await breathe(0.8 + 0.12 * (k / texList.length), 'Unpacking textures');
  }
  await breathe(0.93, 'Warming up shaders');
  await renderer.compileAsync(scene, camera).catch(() => {});
  ready = true;
  invalidate();
  onProgress?.(1, 'Lights on');
  requestAnimationFrame(() => { renderer.domElement.style.opacity = '1'; });

  return {
    setCategory(id: string) {
      const i = data.categories.findIndex((c) => c.id === id);
      if (i < 0 || i === active) return;
      closeBook();
      active = i;
      setWallTint(id);
      panX = 0;
      yaw = 0;
      pitch = 0;
    },
    /** Hooks for the room editor */
    renderer,
    editor: {
      scene, camera, canvas, objects,
      look: () => tmpLook.clone(),
      addObject,
      specs: () => objects.children.map(specOf),
      setEditing(on: boolean, tick: (() => void) | null) {
        editing = on;
        onEditTick = tick;
        if (on) { closeBook(); if (hovered) hovered.hoverTarget = 0; hovered = null; }
        else { posSpring.set(camera.position); lookSpring.set(tmpLook); }
      }
    },
    setLook(name: LookName) {
      if (!(name in LOOKS)) return;
      style.setLook(name);
      invalidate();
    },
    get look() { return style.name; },
    openProject(id: string) { const b = books.find((x) => x.project.id === id); if (b) openBook(b); },
    close: closeBook,
    turn,
    get openBook() { return open; }
  };
}
