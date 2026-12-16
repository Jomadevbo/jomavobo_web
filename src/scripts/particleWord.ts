import { chromatic } from './chromatic';

/**
 * Turns a heading into an extruded block of particles. The heading stays in the DOM for layout, selection and screen
 * readers; a canvas on top draws its glyphs as dots that spring home, flee from a pusher (the glass
 * droplet) and pick up colour from a slowly drifting palette while they are displaced.
 */
export interface Pusher { x: number; y: number; r: number; vx: number; vy: number }
/** Rotation of the word block in degrees */
export interface View { rx: number; ry: number }

const PALETTE = ['#d0683a', '#e7a54b', '#d9738a', '#3f9466', '#4c6fb8', '#8a5cc0'].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
/**
 * Colour of the block at rest: a deep band from indigo through plum to petrol, running across the
 * word. Dark enough to stand against the pastel hero, rich enough not to read as plain black.
 */
export const WORDMARK_THEMES = {
  /** Graphite body with a chrome like gloss, lets the pastel field carry all the colour */
  graphite: { band: [[24, 24, 30], [40, 38, 50], [30, 30, 38], [48, 42, 54]], gloss: 0.5 },
  /** Emerald through teal to deep blue, cool against the warm half of the hero */
  forest: { band: [[10, 82, 64], [12, 104, 96], [22, 70, 118], [36, 38, 104]], gloss: 0.3 },
  /** Deep red through ember to amber */
  ember: { band: [[132, 24, 36], [178, 50, 30], [200, 96, 26], [146, 28, 72]], gloss: 0.3 },
  indigo: { band: [[34, 38, 112], [78, 30, 104], [118, 34, 78], [18, 78, 98]], gloss: 0.24 }
};
export type WordmarkTheme = keyof typeof WORDMARK_THEMES;
let BAND = WORDMARK_THEMES.forest.band;
let GLOSS_MAX = WORDMARK_THEMES.forest.gloss;
const HUES = 28;
const GLOSS = 6;
/** Voxel size relative to the dot size: the grid step, plus a hair so neighbours close up */
const SOLID = 1.46;
const mix = (a: number[], b: number[], t: number) => a.map((v, j) => Math.round(v + (b[j] - v) * t));
const rgbStr = (c: number[]) => `rgb(${c[0]},${c[1]},${c[2]})`;
function bandAt(u: number): number[] {
  const f = Math.max(0, Math.min(0.9999, u)) * (BAND.length - 1), k = Math.floor(f);
  return mix(BAND[k], BAND[k + 1], f - k);
}
const BUCKETS = 8;

function paletteAt(u: number): number[] {
  const f = ((u % 1) + 1) % 1 * PALETTE.length;
  const a = PALETTE[Math.floor(f)], b = PALETTE[(Math.floor(f) + 1) % PALETTE.length], t = f - Math.floor(f);
  return a.map((v, i) => v + (b[i] - v) * t);
}

export function particleWord(heading: HTMLElement, host: HTMLElement, { still = false, theme = 'forest' as WordmarkTheme } = {}) {
  ({ band: BAND, gloss: GLOSS_MAX } = WORDMARK_THEMES[theme] ?? WORDMARK_THEMES.forest);
  const canvas = document.createElement('canvas');
  canvas.className = 'pw-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);
  const ctx = canvas.getContext('2d')!;
  const ca = chromatic('source-over', 0.55);
  const PAD = 120; // particles may fly this far outside the heading box

  let n = 0, size = 3, layers = 0, spacing = 0;
  // Pivot of the rotation: the centre of the glyphs themselves, not of the (often much wider) box
  let pivotX = 0, pivotY = 0, minHX = 0, spanHX = 1;
  let homeBox = { x0: 0, x1: 0, y0: 0, y1: 0 };
  // Uniform scale that keeps the turned block inside the visible window (1 = untouched)
  let fit = 1;
  let hx = new Float32Array(0), hy = hx, x = hx, y = hx, z = hx, vx = hx, vy = hx, vz = hx, seed = hx;
  // Only particles on a glyph outline get side layers; inside the letter the back is never visible
  let edges = new Uint32Array(0);
  // Screen positions of the front face, reused for the pusher test
  let sx = hx, sy = hx;
  let w = 0, h = 0, dpr = 1;
  let born = 0, lastT = 0;

  function sample() {
    const text = heading.firstChild as Text;
    const box = host.getBoundingClientRect();
    const cs = getComputedStyle(heading);
    const fontSize = parseFloat(cs.fontSize);
    dpr = Math.min(devicePixelRatio || 1, 2);
    w = box.width + PAD * 2;
    h = box.height + PAD * 2;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.cssText = `left:${-PAD}px;top:${-PAD}px;width:${w}px;height:${h}px`;

    // Draw each glyph where the browser laid it out, so tracking matches the real heading exactly
    const off = document.createElement('canvas');
    off.width = Math.ceil(w);
    off.height = Math.ceil(h);
    const o = off.getContext('2d', { willReadFrequently: true })!;
    o.font = `${cs.fontWeight} ${fontSize}px ${cs.fontFamily}`;
    o.fillStyle = '#000';
    const m = o.measureText('jomavobo');
    const asc = m.fontBoundingBoxAscent ?? fontSize * 0.92, desc = m.fontBoundingBoxDescent ?? fontSize * 0.24;
    const range = document.createRange();
    const str = text.data;
    for (let i = 0; i < str.length; i++) {
      range.setStart(text, i);
      range.setEnd(text, i + 1);
      const r = range.getBoundingClientRect();
      const lineH = r.height;
      const base = r.top - box.top + (lineH - (asc + desc)) / 2 + asc;
      o.fillText(str[i], r.left - box.left + PAD, base + PAD);
    }

    size = Math.max(1.6, fontSize / 72);
    const step = size * 1.42;
    const data = o.getImageData(0, 0, off.width, off.height).data;
    const pts: number[] = [];
    const cols = Math.ceil(off.width / step), rows = Math.ceil(off.height / step);
    const grid = new Uint8Array(cols * rows);
    for (let gy = 0; gy < rows; gy++)
      for (let gx = 0; gx < cols; gx++) {
        const px = gx * step, py = gy * step;
        if (data[(Math.floor(py) * off.width + Math.floor(px)) * 4 + 3] > 140) { grid[gy * cols + gx] = 1; pts.push(px, py, gx, gy); }
      }
    const filled = (gx: number, gy: number) => gx >= 0 && gy >= 0 && gx < cols && gy < rows && grid[gy * cols + gx] === 1;

    // Extrusion depth follows the type size, layers sit about one dot apart
    const depth = fontSize * 0.17;
    layers = Math.min(5, Math.max(3, Math.round(depth / step)));
    spacing = depth / layers;

    const old = { n, x, y, z };
    n = pts.length / 4;
    hx = new Float32Array(n); hy = new Float32Array(n);
    x = new Float32Array(n); y = new Float32Array(n); z = new Float32Array(n);
    vx = new Float32Array(n); vy = new Float32Array(n); vz = new Float32Array(n);
    sx = new Float32Array(n); sy = new Float32Array(n);
    seed = new Float32Array(n);
    const edgeList: number[] = [];
    for (let i = 0; i < n; i++) {
      hx[i] = pts[i * 4]; hy[i] = pts[i * 4 + 1];
      const gx = pts[i * 4 + 2], gy = pts[i * 4 + 3];
      if (!filled(gx - 1, gy) || !filled(gx + 1, gy) || !filled(gx, gy - 1) || !filled(gx, gy + 1)) edgeList.push(i);
      seed[i] = Math.random();
      if (old.n && i < old.n) { x[i] = old.x[i]; y[i] = old.y[i]; z[i] = old.z[i]; }
      else if (still) { x[i] = hx[i]; y[i] = hy[i]; }
      else {
        // First build: rise from a loose cloud below the word, staggered left to right
        x[i] = hx[i] + (Math.random() - 0.5) * 220;
        y[i] = hy[i] + 160 + Math.random() * 260;
        z[i] = -300 - Math.random() * 400;
      }
    }
    edges = Uint32Array.from(edgeList);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < n; i++) { minX = Math.min(minX, hx[i]); maxX = Math.max(maxX, hx[i]); minY = Math.min(minY, hy[i]); maxY = Math.max(maxY, hy[i]); }
    pivotX = (minX + maxX) / 2; pivotY = (minY + maxY) / 2;
    minHX = minX; spanHX = Math.max(1, maxX - minX);
    homeBox = { x0: minX - size, x1: maxX + size, y0: minY - size, y1: maxY + size };
    hueOf = new Uint8Array(n);
    heading.classList.add('pw-on');
  }

  const buckets: number[][] = Array.from({ length: PALETTE.length * BUCKETS }, () => []);
  // Side layers: one list of flat screen coordinates per (layer, palette colour)
  const sides: number[][] = Array.from({ length: 8 * HUES }, () => []);
  const faces: number[][] = Array.from({ length: HUES * GLOSS }, () => []);
  let hueOf = new Uint8Array(0);
  const FOCAL = 1500;

  return {
    get count() { return n; },
    resample: sample,
    /** t: seconds, p: pusher in coordinates of the host element */
    /** aberration: fringe offset in CSS pixels (red one way, blue the other) */
    frame(t: number, p: Pusher | null, view: View = { rx: 0, ry: 0 }, aberration = { x: 0, y: 0 }) {
      if (!n) return 0;
      // Rotation about the centre of the word, perspective toward the viewer
      const ax_ = view.rx * Math.PI / 180, ay_ = view.ry * Math.PI / 180;
      const cX = Math.cos(ax_), sX = Math.sin(ax_), cY = Math.cos(ay_), sY = Math.sin(ay_);
      const cx = pivotX, cy = pivotY;
      let ps = 1, qx = 0, qy = 0, scale = fit;
      const project = (X: number, Y: number, Z: number) => {
        const lx = X - cx, ly = Y - cy;
        const x1 = lx * cY + Z * sY, z1 = -lx * sY + Z * cY;
        const y1 = ly * cX - z1 * sX, z2 = ly * sX + z1 * cX;
        ps = (FOCAL / (FOCAL + z2)) * scale;
        qx = cx + x1 * ps; qy = cy + y1 * ps;
      };

      // Fit: project the eight corners of the resting block (front face and back of the extrusion)
      // with this frame's rotation; if they would leave the visible window, shrink the block about
      // its centre just enough. Measured on the resting shape, so stirring never makes it shrink.
      {
        scale = 1;
        const rect = host.getBoundingClientRect();
        const ox = rect.left - PAD, oy = rect.top - PAD; // canvas origin in the viewport
        const M = 14;
        const L = Math.max(0, -ox) + M, Rr = Math.min(w, innerWidth - ox) - M;
        const T = M, B = h - M;
        let need = 1;
        for (const X of [homeBox.x0, homeBox.x1]) for (const Y of [homeBox.y0, homeBox.y1]) for (const Z of [0, layers * spacing]) {
          project(X, Y, Z);
          if (qx > Rr) need = Math.min(need, (Rr - cx) / Math.max(1, qx - cx));
          if (qx < L) need = Math.min(need, (cx - L) / Math.max(1, cx - qx));
          if (qy > B) need = Math.min(need, (B - cy) / Math.max(1, qy - cy));
          if (qy < T) need = Math.min(need, (cy - T) / Math.max(1, cy - qy));
        }
        // Shrink at once if needed (never cut off for a frame), grow back gently
        fit = need < fit ? need : fit + (need - fit) * 0.06;
        scale = fit;
      }
      if (!born) born = t;
      const age = t - born;
      // Physics is tuned per 60 Hz step: take as many steps as 60 Hz would, so every display moves the same
      const steps = Math.min(4, Math.max(1, Math.round((t - (lastT || t - 1 / 60)) * 60)));
      lastT = t;
      const px = p ? p.x + PAD : -1e9, py = p ? p.y + PAD : -1e9;
      const R = p ? p.r * 1.9 : 0, R2 = R * R;
      let disp = 0;
      for (const b of buckets) b.length = 0;
      for (const f of faces) f.length = 0;
      // Where the gloss sits: follows the turn, plus a slow drift so it lives at rest too
      const sheen = 0.62 + view.ry / 45 - view.rx / 70 + Math.sin(t * 0.25) * 0.08;

      for (let i = 0; i < n; i++) {
        // Staggered spring in, by home position
        const gate = still ? 1 : Math.min(1, Math.max(0, (age - hx[i] / w * 0.6) * 1.6));
        // Soft home spring and light damping: dots carry momentum, overshoot a little and settle late
        const k = 0.008 + gate * 0.03;
        // The pusher works on what is seen: distance is measured on screen, from last frame's projection
        const dx = sx[i] - px, dy = sy[i] - py, d2 = dx * dx + dy * dy;
        let fx = 0, fy = 0, fz = 0;
        if (p && d2 < R2 && d2 > 0.01) {
          // The cursor acts like a stirring rod in a liquid:
          //   moving: drags dots along its path and sheds counter rotating eddies on either side (a wake)
          //   resting: bulges the dots toward the viewer like a lens, with only a gentle outward push
          const d = Math.sqrt(d2), f = 1 - d / R, f2 = f * f;
          const ux = dx / d, uy = dy / d;
          const spd = Math.hypot(p.vx, p.vy);
          const drag = 0.5 + seed[i] * 0.6;
          // Which side of the path the dot is on decides the spin direction of its eddy
          const side = Math.sign(ux * p.vy - uy * p.vx) || 1;
          const swirl = Math.min(2.4, spd * 0.09) * f * side;
          const calm = Math.max(0, 1 - spd / 6);
          fx = p.vx * f * 0.16 * drag + -uy * swirl + ux * f2 * (0.8 + calm * 1.6);
          fy = p.vy * f * 0.16 * drag + ux * swirl + uy * f2 * (0.8 + calm * 1.6);
          fz = -(f2 * (2.2 + calm * 5) + Math.min(3, spd * 0.06) * f);
        }
        for (let st = 0; st < steps; st++) {
          vx[i] = (vx[i] + (hx[i] - x[i]) * k + fx) * 0.935;
          vy[i] = (vy[i] + (hy[i] - y[i]) * k + fy) * 0.935;
          vz[i] = (vz[i] - z[i] * k + fz) * 0.92;
          x[i] += vx[i]; y[i] += vy[i]; z[i] += vz[i];
        }
        project(x[i], y[i], z[i]);
        sx[i] = qx; sy[i] = qy;

        // Colour: a hue band across the word at rest, the palette once displaced
        const off = Math.hypot(x[i] - hx[i], y[i] - hy[i], z[i] * 0.6);
        disp += off;
        const blend = Math.min(BUCKETS - 1, Math.floor(Math.min(1, off / 22) * (BUCKETS - 1) + 0.5));
        const hue = Math.min(HUES - 1, Math.floor(((hx[i] - minHX) / spanHX) * HUES));
        hueOf[i] = hue;
        if (blend > 0) {
          const u = hx[i] / w * 0.9 + hy[i] / h * 0.25 + t * 0.05;
          const c = Math.floor((((u % 1) + 1) % 1) * PALETTE.length) % PALETTE.length;
          buckets[c * BUCKETS + blend].push(i);
        } else {
          // Gloss: a soft diagonal highlight whose position follows the turn of the block
          const g = (qx + qy * 0.45) / w - sheen;
          const lvl = Math.min(GLOSS - 1, Math.floor(Math.exp(-g * g / 0.0028) * GLOSS * 0.999));
          faces[hue * GLOSS + lvl].push(i);
        }
      }

      // Draw into the aberration scene; it is composited onto the visible canvas at the end
      const g = ca.begin(canvas);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const s = size;
      // Halftone: every particle is a round dot; its radius carries the tone (big in shade, small in light)
      const cell = s * SOLID / 2;
      const TAU = Math.PI * 2;
      const dot = (cx: number, cy: number, rad: number) => { g.moveTo(cx + rad, cy); g.arc(cx, cy, rad, 0, TAU); };
      // A slow diagonal wave runs through the dots, like light moving over a printed sheet
      const wave = (i: number) => (still ? 1 : 0.86 + 0.14 * Math.sin((hx[i] * 0.9 + hy[i] * 0.5) / (s * 7) - t * 2.2));

      // Extrusion first, back to front: outline voxels repeated into the depth, lit next to the face
      for (const list of sides) list.length = 0;
      for (const i of edges) {
        const hue = hueOf[i];
        for (let l = layers; l >= 1; l--) {
          project(x[i], y[i], z[i] + l * spacing);
          sides[(l - 1) * HUES + hue].push(qx, qy, ps);
        }
      }
      for (let l = layers; l >= 1; l--) {
        const lit = 1 - (l - 1) / layers;
        for (let hu = 0; hu < HUES; hu++) {
          const list = sides[(l - 1) * HUES + hu];
          if (!list.length) continue;
          g.fillStyle = rgbStr(mix(bandAt(hu / (HUES - 1)), [255, 236, 220], 0.18 + lit * 0.42));
          g.beginPath();
          // Side dots shrink toward the back, so the extrusion reads as depth, not as a wall
          const rad = cell * (0.48 + 0.34 * lit);
          for (let k = 0; k < list.length; k += 3) dot(list[k], list[k + 1], rad * list[k + 2]);
          g.fill();
        }
      }

      // Face: one ink per hue, the gloss shows only through smaller dots (true halftone)
      for (let hu = 0; hu < HUES; hu++) {
        g.fillStyle = rgbStr(bandAt(hu / (HUES - 1)));
        g.beginPath();
        for (let lv = 0; lv < GLOSS; lv++) {
          const list = faces[hu * GLOSS + lv];
          if (!list.length) continue;
          // Darkest dots slightly overlap and close up; the gloss opens them to about a third
          const tone = 1.18 - (lv / (GLOSS - 1)) * (0.55 + GLOSS_MAX);
          for (const i of list) {
            project(x[i], y[i], z[i]);
            dot(qx, qy, cell * tone * wave(i) * ps);
          }
        }
        g.fill();
      }
      // Displaced voxels in palette colours, a little larger, like sparks
      for (let c = 0; c < PALETTE.length; c++) {
        const col = paletteAt(c / PALETTE.length + 0.08);
        for (let b = 1; b < BUCKETS; b++) {
          const list = buckets[c * BUCKETS + b];
          if (!list.length) continue;
          const tt = b / (BUCKETS - 1);
          g.fillStyle = rgbStr(mix(bandAt(0.5), col, tt));
          g.beginPath();
          for (const i of list) {
            project(x[i], y[i], z[i]);
            dot(qx, qy, cell * (0.9 + tt * 0.35) * ps);
          }
          g.fill();
        }
      }
      ca.composite(ctx, aberration.x * dpr, aberration.y * dpr);
      return disp / n;
    }
  };
}
