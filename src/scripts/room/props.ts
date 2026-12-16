/**
 * Decoration that makes the room lived in: plants, candles, book stacks, prints, a mug, a
 * keyboard, a desk lamp and fairy lights. Everything is procedural geometry from a few shared
 * builders (lathe for round things, one bent leaf shape for all plants, one glow sprite for every
 * light), so a new prop is a few lines and the scene stays cheap: one extra light in total.
 * dressShelf() places a mix on each shelf around the books; dressSideboard() sets the desk.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { NO_INK } from './stylePass';

const WARM = '#ffc27a';

function rnd(seed: number) {
  let s = seed * 9301 + 49297;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

const shade = (m: THREE.Object3D) => { m.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } }); return m; };

// Shared materials
const mats = {
  terracotta: new THREE.MeshStandardMaterial({ color: '#b5653f', roughness: 0.9 }),
  ceramic: new THREE.MeshPhysicalMaterial({ color: '#ece4d6', roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.25 }),
  ceramicDark: new THREE.MeshPhysicalMaterial({ color: '#2f3a36', roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
  soil: new THREE.MeshStandardMaterial({ color: '#2a1d14', roughness: 1 }),
  leaf: [new THREE.MeshStandardMaterial({ color: '#3f6b35', roughness: 0.55, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ color: '#557f3c', roughness: 0.55, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ color: '#2f5a32', roughness: 0.6, side: THREE.DoubleSide })],
  stem: new THREE.MeshStandardMaterial({ color: '#4a6b34', roughness: 0.7 }),
  glass: new THREE.MeshStandardMaterial({ color: '#e8d6b8', roughness: 0.1, metalness: 0, transparent: true, opacity: 0.32, depthWrite: false }),
  wax: new THREE.MeshStandardMaterial({ color: '#f3e6cf', roughness: 0.7, emissive: '#ff9a40', emissiveIntensity: 0.12 }),
  flame: new THREE.MeshBasicMaterial({ color: '#ffd08a', toneMapped: false }),
  bulb: new THREE.MeshBasicMaterial({ color: '#ffd9a0', toneMapped: false }),
  wire: new THREE.MeshStandardMaterial({ color: '#1e1a16', roughness: 0.6 }),
  metal: new THREE.MeshStandardMaterial({ color: '#2a2724', roughness: 0.45, metalness: 0.6 }),
  brass: new THREE.MeshStandardMaterial({ color: '#b08a4f', roughness: 0.35, metalness: 0.8 }),
  pages: new THREE.MeshStandardMaterial({ color: '#efe6d4', roughness: 0.95 }),
  coffee: new THREE.MeshStandardMaterial({ color: '#2b1a10', roughness: 0.2 }),
  frameWood: new THREE.MeshStandardMaterial({ color: '#5a3d26', roughness: 0.6 }),
  frameBlack: new THREE.MeshStandardMaterial({ color: '#1d1b19', roughness: 0.5 }),
  keyboard: new THREE.MeshStandardMaterial({ color: '#24211e', roughness: 0.6 }),
  keycap: new THREE.MeshStandardMaterial({ color: '#d9d0c2', roughness: 0.55 }),
  keyAccent: new THREE.MeshStandardMaterial({ color: '#c9683a', roughness: 0.55 })
};

/** Soft round glow, the halo around every little light */
let glowTex: THREE.CanvasTexture | null = null;
function glow(size: number, opacity = 0.8, colour = WARM) {
  if (!glowTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.25, 'rgba(255,255,255,0.45)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
    glowTex = new THREE.CanvasTexture(c);
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: colour, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  s.scale.setScalar(size);
  s.layers.set(NO_INK);
  return s;
}

/** Round objects from a profile: [radius, height] pairs from the bottom up */
function lathe(profile: [number, number][], mat: THREE.Material, seg = 28) {
  return new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), seg), mat);
}

/** One leaf shape, cupped and bent; heart gives the pothos indent at the base */
const leafCache = new Map<string, THREE.BufferGeometry>();
function leafGeo(len: number, wid: number, heart = 0, bend = 0.25) {
  const key = `${len}|${wid}|${heart}|${bend}`;
  const hit = leafCache.get(key);
  if (hit) return hit;
  const s = new THREE.Shape();
  s.moveTo(0, heart * len);
  s.bezierCurveTo(wid * 0.35, -heart * len * 0.6, wid * 0.62, len * 0.32, 0, len);
  s.bezierCurveTo(-wid * 0.62, len * 0.32, -wid * 0.35, -heart * len * 0.6, 0, heart * len);
  const g = new THREE.ShapeGeometry(s, 10);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    const t = y / len;
    p.setZ(i, -bend * t * t * len + (x * x) / (wid * 0.9));
  }
  g.computeVertexNormals();
  leafCache.set(key, g);
  return g;
}

function pot(kind: 'terracotta' | 'ceramic' | 'dark', r: number, h: number) {
  const g = new THREE.Group();
  const mat = kind === 'terracotta' ? mats.terracotta : kind === 'ceramic' ? mats.ceramic : mats.ceramicDark;
  const body = lathe([[0.001, 0], [r * 0.78, 0], [r * 0.86, h * 0.1], [r, h * 0.86], [r * 1.06, h * 0.88], [r * 1.06, h], [r * 0.95, h], [r * 0.9, h * 0.9]], mat);
  const soil = new THREE.Mesh(new THREE.CircleGeometry(r * 0.9, 24), mats.soil);
  soil.rotation.x = -Math.PI / 2; soil.position.y = h * 0.86;
  g.add(body, soil);
  return g;
}

/** Upright rosette (snake plant style when tall, a fern-like spray when wide) */
export function rosettePlant(seed: number, r = 0.045, h = 0.06, kind: 'terracotta' | 'ceramic' | 'dark' = 'ceramic', tall = false) {
  const rand = rnd(seed);
  const g = pot(kind, r, h);
  const n = tall ? 9 : 14;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand() * 0.5;
    const pivot = new THREE.Group();
    pivot.position.set(Math.cos(a) * r * 0.25, h * 0.86, Math.sin(a) * r * 0.25);
    pivot.rotation.y = -a + Math.PI / 2;
    const len = tall ? 0.14 + rand() * 0.08 : 0.07 + rand() * 0.04;
    const leaf = new THREE.Mesh(leafGeo(+len.toFixed(2), tall ? 0.028 : 0.04, 0, tall ? 0.05 : 0.45), mats.leaf[i % 3]);
    const elev = tall ? 1.25 + rand() * 0.25 : 0.55 + rand() * 0.6;
    leaf.rotation.x = -(Math.PI / 2 - elev);
    leaf.rotation.z = (rand() - 0.5) * 0.4;
    pivot.add(leaf);
    g.add(pivot);
  }
  return shade(g);
}

/** Pothos: a small mound in the pot and two vines that trail over the shelf edge */
export function trailingPlant(seed: number, frontDrop: number, edgeDz: number) {
  const rand = rnd(seed);
  const r = 0.042, h = 0.055;
  const g = pot('terracotta', r, h);
  const heart = leafGeo(0.038, 0.036, 0.12, 0.35);
  // Mound
  for (let i = 0; i < 10; i++) {
    const a = rand() * Math.PI * 2;
    const leaf = new THREE.Mesh(heart, mats.leaf[i % 3]);
    leaf.position.set(Math.cos(a) * r * 0.4, h * 0.9 + rand() * 0.02, Math.sin(a) * r * 0.4);
    leaf.rotation.set(-0.6 - rand() * 0.6, -a + Math.PI / 2, (rand() - 0.5) * 0.6);
    g.add(leaf);
  }
  // Vines: from the rim forward over the edge and down the front of the shelf
  for (let v = 0; v < 2; v++) {
    const side = v ? 1 : -1;
    const pts = [
      new THREE.Vector3(side * r * 0.6, h, r * 0.5),
      new THREE.Vector3(side * (r + 0.01), h * 0.4, edgeDz * 0.6),
      new THREE.Vector3(side * (r + 0.02 + rand() * 0.02), -0.004, edgeDz + 0.006),
      new THREE.Vector3(side * (r + 0.03 + rand() * 0.03), -frontDrop * (0.5 + v * 0.15), edgeDz + 0.012),
      new THREE.Vector3(side * (r + 0.02 + rand() * 0.04), -frontDrop * (0.9 + v * 0.25), edgeDz + 0.01)
    ];
    const curve = new THREE.CatmullRomCurve3(pts);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.0011, 4), mats.stem));
    const count = 11 + v * 3;
    for (let i = 1; i < count; i++) {
      const t = i / count;
      const p = curve.getPoint(t);
      const leaf = new THREE.Mesh(leafGeo(0.03, 0.028, 0.12, 0.3), mats.leaf[(i + v) % 3]);
      leaf.position.copy(p);
      const alt = i % 2 ? 1 : -1;
      // Leaves hang off the vine, turned to face the room
      leaf.rotation.set(0.2 + rand() * 0.3, alt * (0.5 + rand() * 0.4), Math.PI + alt * (0.8 + rand() * 0.5));
      leaf.scale.setScalar(0.75 + (1 - t) * 0.4);
      g.add(leaf);
    }
  }
  return shade(g);
}

/** Candle in a glass jar: warm flame plus a halo, no real light */
export function candle(seed: number) {
  const rand = rnd(seed);
  const g = new THREE.Group();
  const r = 0.028, h = 0.05 + rand() * 0.02;
  const wax = lathe([[0.001, 0.003], [r * 0.9, 0.003], [r * 0.9, h * 0.55], [r * 0.75, h * 0.6], [0.001, h * 0.58]], mats.wax);
  const jar = lathe([[0.001, 0], [r, 0], [r * 1.02, h * 0.95], [r * 0.98, h]], mats.glass);
  jar.renderOrder = 2;
  jar.layers.set(NO_INK);
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.004, 10, 8), mats.flame);
  flame.scale.set(1, 2.4, 1);
  flame.position.y = h * 0.6 + 0.009;
  const halo = glow(0.09, 0.55);
  halo.position.copy(flame.position);
  g.add(wax, jar, flame, halo);
  wax.castShadow = true; wax.receiveShadow = true;
  return g;
}

/** Books lying flat: covers top and bottom, cream page block between */
export function bookStack(seed: number, colours: string[]) {
  const rand = rnd(seed);
  const g = new THREE.Group();
  let y = 0;
  colours.forEach((c, i) => {
    const w = 0.11 + rand() * 0.04, d = 0.15 + rand() * 0.03, t = 0.014 + rand() * 0.012;
    const book = new THREE.Group();
    const cover = new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 });
    const board = new RoundedBoxGeometry(w, 0.0025, d, 2, 0.001);
    const top = new THREE.Mesh(board, cover), bottom = new THREE.Mesh(board, cover);
    top.position.y = t - 0.00125; bottom.position.y = 0.00125;
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.003, t, d), cover);
    spine.position.set(-w / 2 + 0.0015, t / 2, 0);
    const block = new THREE.Mesh(new THREE.BoxGeometry(w - 0.006, t - 0.005, d - 0.006), mats.pages);
    block.position.set(0.0015, t / 2, 0);
    book.add(top, bottom, spine, block);
    book.position.y = y;
    book.rotation.y = (rand() - 0.5) * 0.35 + (i % 2 ? 0.1 : -0.05);
    y += t;
    g.add(book);
  });
  g.userData.height = y;
  return shade(g);
}

/** A small framed print leaning against the wall */
export function print(seed: number, w: number, h: number, palette: string[], black = false) {
  const rand = rnd(seed);
  const g = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.012), black ? mats.frameBlack : mats.frameWood);
  const c = document.createElement('canvas'); c.width = 256; c.height = Math.round(256 * (h / w));
  const x = c.getContext('2d')!;
  x.fillStyle = '#efe7d8'; x.fillRect(0, 0, c.width, c.height);
  // Mat with a simple landscape: sun, layered hills
  const m = 26, iw = c.width - m * 2, ih = c.height - m * 2;
  x.fillStyle = palette[0]; x.fillRect(m, m, iw, ih);
  x.fillStyle = palette[1]; x.beginPath(); x.arc(m + iw * (0.3 + rand() * 0.4), m + ih * 0.42, iw * 0.16, 0, Math.PI * 2); x.fill();
  for (let k = 0; k < 3; k++) {
    x.fillStyle = palette[2 + k] ?? palette[palette.length - 1];
    x.beginPath(); x.moveTo(m, m + ih);
    for (let i = 0; i <= 16; i++) {
      const px = m + (iw * i) / 16;
      x.lineTo(px, m + ih * (0.55 + k * 0.13) + Math.sin(i * (0.7 + k * 0.3) + rand() * 6) * ih * 0.05);
    }
    x.lineTo(m + iw, m + ih); x.fill();
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const art = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.86, h * 0.88), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
  art.position.z = 0.0062;
  frame.position.y = art.position.y = h / 2;
  g.add(frame, art);
  // Lean back against the wall
  g.rotation.x = -0.1;
  return shade(g);
}

export function mug(seed: number) {
  const g = new THREE.Group();
  const r = 0.024, h = 0.05;
  const body = lathe([[0.001, 0], [r * 0.92, 0], [r, 0.004], [r, h], [r * 0.9, h], [r * 0.9, 0.006], [0.001, 0.006]], seed % 2 ? mats.ceramic : mats.ceramicDark);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.0035, 8, 20, Math.PI), seed % 2 ? mats.ceramic : mats.ceramicDark);
  handle.rotation.z = -Math.PI / 2; handle.position.set(r, h * 0.52, 0);
  const coffee = new THREE.Mesh(new THREE.CircleGeometry(r * 0.88, 20), mats.coffee);
  coffee.rotation.x = -Math.PI / 2; coffee.position.y = h * 0.82;
  g.add(body, handle, coffee);
  return shade(g);
}

export function keyboard() {
  const g = new THREE.Group();
  const W = 0.29, D = 0.095;
  const base = new THREE.Mesh(new RoundedBoxGeometry(W, 0.012, D, 2, 0.004), mats.keyboard);
  base.position.y = 0.006;
  g.add(base);
  const cols = 14, rows = 5, kw = 0.0172;
  const keyGeo = new RoundedBoxGeometry(kw * 0.86, 0.007, kw * 0.86, 2, 0.0018);
  const caps = new THREE.InstancedMesh(keyGeo, mats.keycap, cols * rows);
  const m = new THREE.Matrix4();
  let n = 0;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    m.makeTranslation(-W / 2 + 0.018 + c * (kw + 0.0018) + (r % 2) * 0.004, 0.014 + r * 0.0012, -D / 2 + 0.014 + r * (kw + 0.0005));
    caps.setMatrixAt(n++, m);
  }
  const esc = new THREE.Mesh(keyGeo, mats.keyAccent);
  esc.position.set(-W / 2 + 0.018, 0.0145, -D / 2 + 0.014);
  caps.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0));
  g.add(caps, esc);
  return shade(g);
}

/** Desk lamp: brass arm, dark shade, warm spot onto the desk. The room's one extra light. */
export function deskLamp() {
  const g = new THREE.Group();
  const base = lathe([[0.001, 0], [0.045, 0], [0.045, 0.006], [0.03, 0.012], [0.001, 0.012]], mats.metal);
  const arm1 = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.2, 8), mats.brass);
  arm1.position.set(0.02, 0.1, 0); arm1.rotation.z = -0.2;
  const arm2 = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.17, 8), mats.brass);
  arm2.position.set(-0.03, 0.235, 0); arm2.rotation.z = 1.05;
  const head = new THREE.Group();
  head.position.set(-0.1, 0.27, 0);
  head.rotation.z = 0.55;
  const shadeMesh = lathe([[0.012, 0.03], [0.022, 0.02], [0.045, -0.035], [0.043, -0.036]], mats.metal);
  (shadeMesh.material as THREE.Material).side = THREE.DoubleSide;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 10), mats.bulb);
  bulb.position.y = -0.018;
  const halo = glow(0.16, 0.5);
  halo.position.y = -0.03;
  head.add(shadeMesh, bulb, halo);
  const light = new THREE.SpotLight('#ffb466', 1.6, 1.4, 0.9, 0.7, 2);
  light.position.set(-0.1, 0.25, 0);
  light.target.position.set(-0.22, -0.05, 0.02);
  g.add(base, arm1, arm2, head, light, light.target);
  shade(base); shade(arm1); shade(arm2); shadeMesh.castShadow = true;
  return g;
}

/** Fairy lights hung along the wall: sagging wire, warm bulbs, halos */
export function fairyLights(x0: number, x1: number, y: number, z: number, sag: number, hooks = 3, seed = 1) {
  const rand = rnd(seed);
  const g = new THREE.Group();
  const pts: THREE.Vector3[] = [];
  const spans = hooks - 1;
  for (let s = 0; s < spans; s++) {
    const a = x0 + ((x1 - x0) * s) / spans, b = x0 + ((x1 - x0) * (s + 1)) / spans;
    for (let i = 0; i < 12; i++) {
      const t = i / 12;
      pts.push(new THREE.Vector3(a + (b - a) * t, y - Math.sin(t * Math.PI) * sag * (0.8 + rand() * 0.4), z));
    }
  }
  pts.push(new THREE.Vector3(x1, y, z));
  const curve = new THREE.CatmullRomCurve3(pts);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 120, 0.0009, 4), mats.wire));
  const n = Math.round((x1 - x0) / 0.05);
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0042, 8, 6), mats.bulb, n);
  const m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    const p = curve.getPoint((i + 0.5) / n);
    p.y -= 0.004;
    m.makeTranslation(p.x, p.y, p.z + 0.002);
    bulbs.setMatrixAt(i, m);
    const h = glow(0.05 + rand() * 0.02, 0.38 + rand() * 0.2);
    h.position.set(p.x, p.y, p.z + 0.004);
    g.add(h);
  }
  g.add(bulbs);
  return g;
}

const STACKS = [['#5b3a2e', '#c9a46a', '#2f4a3a'], ['#3e5c9a', '#e9dcc6'], ['#8a3d2b', '#1f2b3d', '#d8b37a'], ['#46553a', '#b4532a']];
const PRINTS = [['#e9b87d', '#f6e3c3', '#c46a3d', '#8e4a2c', '#4a2c1e'], ['#b9c9c4', '#f2e8d5', '#6e8c80', '#47665b', '#2b3f38'], ['#d9a5a0', '#f7dfc9', '#9c5b62', '#6b3a46', '#3a2230']];

/**
 * Props around the books on one shelf. top: shelf surface y, z: middle of the shelf depth,
 * rowStart/rowEnd: the span the books take, front: shelf front z, all in world units.
 */
export function dressShelf(i: number, top: number, z: number, front: number, wallZ: number, rowStart: number, rowEnd: number, halfW: number) {
  const g = new THREE.Group();
  const left = -halfW + 0.075;
  const rightFree = rowEnd + 0.3 < halfW - 0.06;
  const right = halfW - 0.075;
  const at = (o: THREE.Object3D, x: number, y = top, dz = 0) => { o.position.set(x, y, z + dz); g.add(o); return o; };
  const v = i % 4;
  if (v === 0) {
    at(trailingPlant(i + 1, 0.2, front - z), left);
    if (rowStart - left > 0.2) at(bookStack(i + 3, STACKS[i % 4]), left + 0.13);
    if (rightFree) at(print(i + 5, 0.13, 0.17, PRINTS[i % 3]), right, top, wallZ - z + 0.03);
  } else if (v === 1) {
    const st = at(bookStack(i + 3, STACKS[i % 4]), left + 0.02);
    at(candle(i), left + 0.02, top + st.userData.height);
    if (rightFree) at(rosettePlant(i + 7, 0.04, 0.055, 'dark', true), right);
  } else if (v === 2) {
    at(print(i + 5, 0.15, 0.2, PRINTS[(i + 1) % 3], true), left + 0.01, top, wallZ - z + 0.03);
    if (rowStart - left > 0.18) at(candle(i + 2), left + 0.12, top, 0.03);
    if (rightFree) at(mug(i), right, top, 0.02);
  } else {
    at(trailingPlant(i + 9, 0.22, front - z), left);
    if (rightFree) at(bookStack(i + 4, STACKS[(i + 2) % 4]), right - 0.01);
  }
  return g;
}

/** The desk on the sideboard: keyboard, mug, lamp, a plant */
export function dressSideboard(top: number, wallZ: number) {
  const g = new THREE.Group();
  const kb = keyboard(); kb.position.set(-0.02, top, wallZ + 0.33); kb.rotation.y = -0.08; g.add(kb);
  const m = mug(1); m.position.set(0.2, top, wallZ + 0.33); m.rotation.y = 2.2; g.add(m);
  const lamp = deskLamp(); lamp.position.set(0.62, top, wallZ + 0.14); lamp.rotation.y = -0.4; lamp.scale.setScalar(0.85); g.add(lamp);
  const plant = rosettePlant(42, 0.06, 0.08, 'terracotta'); plant.position.set(-0.43, top, wallZ + 0.16); plant.scale.setScalar(1.4); g.add(plant);
  const c = candle(5); c.position.set(0.53, top, wallZ + 0.32); g.add(c);
  return g;
}
