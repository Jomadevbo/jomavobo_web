import { onTick, reducedMotion } from './motion';

/**
 * The backdrop: a lake made of binary. Scattered 0s and 1s are the water.
 *
 * Underneath is a height field: slow swells, fine ripples, and ring waves dropped into it (the
 * pointer drags a wake across the water, a card breaking the surface sends rings out). The
 * digits draw that surface two ways: dim digits trace the wave crests as contour lines, and
 * bright digits flash where the surface tilts toward a low warm light, so the water glitters.
 * Near the pointer a soft light with an irregular edge lifts the field a little.
 *
 * The field is evaluated once per cell into a grid (normals from neighbouring cells); digits are
 * stamped from a small atlas. About 24 fps, with the pointer easing every frame.
 */
export interface Lake { ripple(x: number, y: number, strength?: number): void }

const MAX_RIPPLES = 32;

export function startBits(): Lake {
  const still = reducedMotion();
  const canvas = document.createElement('canvas');
  canvas.className = 'bits';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  const ctx = canvas.getContext('2d')!;

  const CW = 14, LH = 16, FS = 11;
  let W = 0, H = 0, dpr = 1, cols = 0, rows = 0;
  let field = new Float32Array(0);
  let accent = '#d0683a';
  let atlas: HTMLCanvasElement = document.createElement('canvas');
  const SW = CW + 8, SH = LH + 8;

  function buildAtlas() {
    atlas = document.createElement('canvas');
    atlas.width = Math.ceil(SW * 2 * dpr); atlas.height = Math.ceil(SH * 3 * dpr);
    const g = atlas.getContext('2d')!;
    g.scale(dpr, dpr);
    g.font = `500 ${FS}px "IBM Plex Mono", ui-monospace, monospace`;
    g.textBaseline = 'middle'; g.textAlign = 'center';
    // Rows: dim water, warm glint, category accent
    [['rgb(150, 190, 196)', 0], ['rgb(255, 228, 190)', 7], [accent, 6]].forEach(([c, blur], row) => ['0', '1'].forEach((ch, col) => {
      g.shadowColor = c as string; g.shadowBlur = blur as number; g.fillStyle = c as string;
      g.fillText(ch, col * SW + SW / 2, row * SH + SH / 2);
    }));
  }

  function build() {
    W = innerWidth; H = innerHeight; dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    cols = Math.ceil(W / CW) + 2; rows = Math.ceil(H / LH) + 3;
    field = new Float32Array(cols * rows);
    accent = getComputedStyle(document.documentElement).getPropertyValue('--cat').trim() || accent;
    buildAtlas();
  }
  addEventListener('resize', build);
  build();
  document.fonts?.ready.then(buildAtlas);
  new MutationObserver(() => {
    const a = getComputedStyle(document.documentElement).getPropertyValue('--cat').trim();
    if (a && a !== accent) { accent = a; buildAtlas(); }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });

  // Ring waves in screen space: x, y, start time, strength
  const rips = new Float32Array(MAX_RIPPLES * 4);
  let nextRip = 0, now = 0;
  const lake: Lake = {
    ripple(x, y, strength = 1) {
      rips.set([x, y, now, strength], nextRip * 4);
      nextRip = (nextRip + 1) % MAX_RIPPLES;
    }
  };

  // Pointer, eased; it drops a small ring every few px of travel
  let tx = -1e4, ty = -1e4, px = -1e4, py = -1e4, on = 0, onT = 0, lx = -1e4, ly = -1e4;
  addEventListener('pointermove', (e) => {
    tx = e.clientX; ty = e.clientY; onT = 1;
    if (px < -1e3) { px = tx; py = ty; }
    if (e.pointerType !== 'touch' && Math.hypot(tx - lx, ty - ly) > 60) { lx = tx; ly = ty; lake.ripple(tx, ty, 0.3); }
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { onT = 0; });

  const hash = (x: number, y: number) => {
    let h = (x * 374761393 + y * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const smooth = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

  // Light direction for the glints (low, from the upper left), as a 2D slope that lights a cell
  const LX = -0.42, LY = -0.62;

  let last = -1;
  function draw(t: number) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const sy = scrollY * 0.18;
    const row0 = Math.floor(sy / LH), off = sy - row0 * LH;

    // Live ripples, with their current crest radius
    const live: number[] = [];
    for (let k = 0; k < MAX_RIPPLES; k++) {
      const s = rips[k * 4 + 3], age = t - rips[k * 4 + 2];
      if (s <= 0 || age < 0 || age > 5) continue;
      live.push(rips[k * 4], rips[k * 4 + 1], age * 130, Math.exp(-age * 0.75) * s, age);
    }

    // Height of every cell
    for (let r = 0; r < rows; r++) {
      const gy = r + row0, y = r * LH - off;
      for (let c = 0; c < cols; c++) {
        const x = c * CW;
        const u = c * 0.09, v = gy * 0.11;
        let h = Math.sin(u * 0.9 + v * 0.55 + t * 0.55) * 0.5
          + Math.sin(-u * 0.5 + v * 0.95 - t * 0.7) * 0.32
          + Math.sin(u * 1.9 - v * 0.6 + t * 0.95 + Math.sin(u * 0.4 + t * 0.2) * 1.5) * 0.2
          + Math.sin(u * 3.1 + v * 2.3 - t * 1.4 + Math.sin(v * 0.7 + t * 0.3) * 2) * 0.1;
        for (let k = 0; k < live.length; k += 5) {
          const dx = x - live[k], dy = y - live[k + 1];
          const dd = Math.sqrt(dx * dx + dy * dy) - live[k + 2];
          if (dd < -120 || dd > 120) continue;
          h += Math.cos(dd * 0.075) * Math.exp(-(dd * dd) / (1800 + live[k + 4] * 1500)) * live[k + 3] * 1.3;
        }
        field[r * cols + c] = h;
      }
    }

    const R = Math.min(280, Math.max(180, W * 0.13));
    const lightOn = on > 0.01;
    const sw = SW * dpr, shh = SH * dpr;
    for (let r = 1; r < rows - 1; r++) {
      const gy = r + row0, y = r * LH - off;
      for (let c = 1; c < cols - 1; c++) {
        const i = r * cols + c, h = field[i];
        const x = c * CW;
        // Slope from the neighbours; glints where the slope faces the light
        const gx = (field[i + 1] - field[i - 1]) * 0.5, gyy = (field[i + cols] - field[i - cols]) * 0.5;
        const facing = -(gx * LX + gyy * LY) * 15;
        const glint = smooth(0.6, 1.1, facing);
        // Halftone shading: flanks facing the light are brighter and denser, the others thin out
        const shade = Math.min(1, Math.max(0, 0.5 + facing * 0.5));
        const hh0 = hash(c * 3 + 1, gy * 7 + 2);
        if (hh0 > 0.12 + shade * 0.75 && glint < 0.05) continue;
        // Crests as faint contour lines
        const band = h * 2.4;
        const crest = smooth(0.1, 0.02, Math.abs(band - Math.round(band))) * 0.06;
        let a = 0.02 + shade * shade * shade * 0.22 + crest + glint * 0.42;
        let lit = 0;
        if (lightOn) {
          const dx = x + CW / 2 - px, dy = y + LH / 2 - py, d2 = dx * dx + dy * dy;
          if (d2 < R * R * 2.3) {
            const ang = Math.atan2(dy, dx);
            const wob = 1 + 0.18 * Math.sin(ang * 3 + t * 0.7) + 0.1 * Math.sin(ang * 5 - t * 1.1 + 2);
            lit = 1 - smooth(0, 1.1, Math.sqrt(d2) / (R * wob));
            lit *= lit * on;
          }
        }
        const hh = hash(c, gy);
        if (lit > 0) a = Math.max(a * (1 + lit * 2.5), hh < lit * 0.35 ? lit * 0.4 : 0);
        if (a < 0.015) continue;
        // Bright glints get the warm digit, a few on the crests the accent
        const kind = glint > 0.35 ? 1 : hh > 0.975 && crest > 0.05 ? 2 : 0;
        const bit = hash(c, gy + Math.floor(t * 0.5 + hh * 9)) < 0.5 ? 0 : 1;
        ctx.globalAlpha = Math.min(0.9, kind === 0 ? a : a * 1.2);
        ctx.drawImage(atlas, bit * sw, kind * shh, sw, shh, (x - 4) * dpr, (y - 4) * dpr, sw, shh);
      }
    }
    ctx.globalAlpha = 1;
  }

  if (still) { draw(0); addEventListener('scroll', () => draw(0), { passive: true }); return lake; }
  let prev = 0;
  onTick((t) => {
    now = t;
    const dt = Math.min(0.1, prev ? t - prev : 1 / 60);
    prev = t;
    px += (tx - px) * (1 - Math.exp(-dt * 7)); py += (ty - py) * (1 - Math.exp(-dt * 7));
    on += (onT - on) * (1 - Math.exp(-dt * 3));
    if (document.hidden || t - last < 1 / 24) return;
    last = t;
    draw(t);
  });
  return lake;
}
