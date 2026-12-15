import * as THREE from 'three';

/**
 * Procedural surface maps. Every material detail comes from one height function
 * turned into a normal map and a roughness map, so new surfaces are just new height functions.
 */

type HeightFn = (x: number, y: number) => number;

function hash(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Tileable value noise on a grid of `cells`. */
export function valueNoise(cells: number): HeightFn {
  return (u, v) => {
    const x = u * cells, y = v * cells;
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const w = (i: number, j: number) => hash(((xi + i) % cells + cells) % cells, ((yi + j) % cells + cells) % cells);
    const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
    const a = w(0, 0) + (w(1, 0) - w(0, 0)) * sx;
    const b = w(0, 1) + (w(1, 1) - w(0, 1)) * sx;
    return a + (b - a) * sy;
  };
}

export const HEIGHTS: Record<string, HeightFn> = {
  // Bookcloth: woven threads plus a little irregularity
  cloth: (() => {
    const n = valueNoise(32);
    return (u, v) => {
      const f = 48 * Math.PI;
      const warp = Math.abs(Math.sin(u * f)) * (0.6 + 0.4 * Math.sin(v * f * 0.5) ** 2);
      const weft = Math.abs(Math.sin(v * f)) * (0.6 + 0.4 * Math.cos(u * f * 0.5) ** 2);
      return Math.max(warp, weft) * 0.8 + n(u, v) * 0.2;
    };
  })(),
  // Paper: soft fibres
  paper: (() => {
    const a = valueNoise(64), b = valueNoise(16);
    return (u, v) => a(u, v) * 0.6 + b(u, v) * 0.4;
  })(),
  // Plaster: broad, gentle undulation with fine grit
  plaster: (() => {
    const a = valueNoise(6), b = valueNoise(24), c = valueNoise(96);
    return (u, v) => a(u, v) * 0.55 + b(u, v) * 0.3 + c(u, v) * 0.15;
  })(),
  // Lacquer: nearly flat with faint orange peel
  lacquer: (() => {
    const a = valueNoise(40);
    return (u, v) => a(u, v);
  })()
};

export interface SurfaceMaps { normal: THREE.CanvasTexture; roughness: THREE.CanvasTexture }

/** Builds a tileable normal map and a roughness map from a height function. */
export function surfaceMaps(fn: HeightFn, size: number, strength: number, rough: [number, number]): SurfaceMaps {
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = fn(x / size, y / size);
  const at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)];

  const nc = document.createElement('canvas'); nc.width = nc.height = size;
  const rc = document.createElement('canvas'); rc.width = rc.height = size;
  const nd = nc.getContext('2d')!.createImageData(size, size);
  const rd = rc.getContext('2d')!.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      nd.data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
      nd.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      nd.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      nd.data[i + 3] = 255;
      const r = (rough[0] + (rough[1] - rough[0]) * at(x, y)) * 255;
      rd.data[i] = rd.data[i + 1] = rd.data[i + 2] = r;
      rd.data[i + 3] = 255;
    }
  }
  nc.getContext('2d')!.putImageData(nd, 0, 0);
  rc.getContext('2d')!.putImageData(rd, 0, 0);
  const tex = (c: HTMLCanvasElement) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  };
  return { normal: tex(nc), roughness: tex(rc) };
}

/**
 * Light cookie for the sun: plain light with a soft rim, so the cone never shows a hard edge.
 * The window shape itself comes from real geometry casting shadows.
 */
export function windowCookie(size = 512): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, size, size);
  ctx.filter = `blur(${size * 0.04}px)`;
  ctx.fillStyle = '#fff';
  ctx.fillRect(size * 0.08, size * 0.08, size * 0.84, size * 0.84);
  ctx.filter = 'none';
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Spectral fan, drawn additively where the prism throws its rainbow. */
export function rainbowTexture(size = 512): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = size; c.height = size / 2;
  const ctx = c.getContext('2d')!;
  const hues = [0, 25, 50, 110, 190, 235, 275];
  const g = ctx.createLinearGradient(0, 0, 0, size / 2);
  hues.forEach((h, i) => g.addColorStop(0.15 + (i / (hues.length - 1)) * 0.7, `hsla(${h}, 100%, 55%, 1)`));
  g.addColorStop(0, 'hsla(0, 100%, 55%, 0)');
  g.addColorStop(1, 'hsla(275, 100%, 55%, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size / 2);
  // Fade along the length so the streak tapers like a real caustic
  ctx.globalCompositeOperation = 'destination-in';
  const f = ctx.createLinearGradient(0, 0, size, 0);
  f.addColorStop(0, 'rgba(0,0,0,0)'); f.addColorStop(0.25, 'rgba(0,0,0,1)'); f.addColorStop(0.7, 'rgba(0,0,0,0.8)'); f.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = f;
  ctx.fillRect(0, 0, size, size / 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Light oak: color map plus normal and roughness from the same grain, for floor and sideboard top. */
export function woodMaps(size = 512) {
  const n1 = valueNoise(8), n2 = valueNoise(48);
  const grain = (u: number, v: number) => {
    const w = Math.sin((u * 26 + n1(u, v) * 3.2) * Math.PI * 2) * 0.5 + 0.5;
    return w * 0.75 + n2(u * 0.3, v) * 0.25;
  };
  const surf = surfaceMaps(grain, size, 2.2, [0.42, 0.62]);
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const g = grain(x / size, y / size), i = (y * size + x) * 4;
    img.data[i] = 222 - g * 26; img.data[i + 1] = 204 - g * 28; img.data[i + 2] = 176 - g * 30; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  return { map, normal: surf.normal, roughness: surf.roughness };
}
