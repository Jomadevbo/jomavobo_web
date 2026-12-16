import type { TitleMode } from './types';
import { fillHeading } from './types';

/**
 * The word as a mosaic of monospace characters. Cells inside the letters show a character chosen
 * by how deep inside the stroke they sit (outline vs core). The pointer scrambles cells into
 * coloured glyphs that decode back over time, ripples run out from it, and now and then a scan
 * line sweeps through and re-decodes the whole word.
 */
const SET = '#@%&$8BWM*oahkbdpqwmZO0QLCJUYXzcvunxrjft/|()1{}[]?-_+~<>i!lI;:,"^`\'.';
const GLITCH = '!<>-_\\/[]{}=+*^?#%&$@01';
const COLOURS = ['#d0683a', '#e7a54b', '#d9738a', '#3f9466', '#4c6fb8', '#8a5cc0'];
const INK = '#1a1814';
const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

export const decode: TitleMode = (host, heading, { still }) => {
  const PAD = 30;
  const canvas = document.createElement('canvas');
  canvas.className = 'tw-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);
  const ctx = canvas.getContext('2d')!;
  heading.classList.add('tw-on');

  let W = 0, H = 0, dpr = 1, cw = 8, chh = 13, fs = 12, cols = 0, rows = 0;
  // Per cell: inside depth (0 outside), current scramble heat, base char, glitch char, colour index
  let depth = new Float32Array(0), heat = new Float32Array(0), base = new Uint8Array(0), glitch = new Uint8Array(0), hue = new Uint8Array(0);
  const fit = () => {
    const r = host.getBoundingClientRect();
    W = r.width + PAD * 2; H = r.height + PAD * 2; dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.cssText = `left:${-PAD}px;top:${-PAD}px;width:${W}px;height:${H}px`;
    const big = parseFloat(getComputedStyle(heading).fontSize);
    fs = Math.max(8, big / 17); cw = fs * 0.6; chh = fs * 0.98;
    cols = Math.ceil(W / cw); rows = Math.ceil(H / chh);
    // Sample the glyph mask at cell resolution, then measure how deep each cell sits inside a stroke
    const off = document.createElement('canvas');
    off.width = Math.ceil(W); off.height = Math.ceil(H);
    const o = off.getContext('2d', { willReadFrequently: true })!;
    o.fillStyle = '#000';
    fillHeading(o, heading, host, PAD, PAD);
    const data = o.getImageData(0, 0, off.width, off.height).data;
    const inside = new Uint8Array(cols * rows);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const px = Math.min(off.width - 1, Math.floor((x + 0.5) * cw)), py = Math.min(off.height - 1, Math.floor((y + 0.5) * chh));
      inside[y * cols + x] = data[(py * off.width + px) * 4 + 3] > 120 ? 1 : 0;
    }
    depth = new Float32Array(cols * rows); heat = new Float32Array(cols * rows);
    base = new Uint8Array(cols * rows); glitch = new Uint8Array(cols * rows); hue = new Uint8Array(cols * rows);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      if (!inside[i]) continue;
      // Distance to the nearest outside cell, up to 4 cells
      let d = 4;
      for (let r2 = 1; r2 <= 4 && d === 4; r2++)
        for (let dy = -r2; dy <= r2 && d === 4; dy++) for (let dx = -r2; dx <= r2; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= cols || yy >= rows || !inside[yy * cols + xx]) { d = r2 - 1; break; }
        }
      depth[i] = 1 + d;
      // Dense characters fill the stroke: heaviest in the core, lighter toward the outline
      base[i] = d >= 2 ? (hash(x, y) < 0.5 ? 0 : 1) : d === 1 ? (hash(x, y) < 0.5 ? 2 : 3) : (hash(x, y) < 0.5 ? SET.indexOf('*') : SET.indexOf('+'));
      hue[i] = Math.floor(((x / cols) * COLOURS.length * 0.999 + y * 0.03)) % COLOURS.length;
      heat[i] = still ? 0 : 1; // the word decodes in on load
    }
  };
  new ResizeObserver(fit).observe(host);
  fit();

  const ripples: { x: number; y: number; t: number }[] = [];
  let lastRipple = 0, lastT = 0, scan = -1, nextScan = 6;

  return {
    frame(t, p) {
      const dt = lastT ? Math.min(0.05, t - lastT) : 0;
      lastT = t;
      if (!still) {
        // A ripple every few hundred ms while the pointer moves over the word
        const moving = Math.hypot(p.vx, p.vy) > 0.6;
        if (p.inside && moving && t - lastRipple > 0.18) { ripples.push({ x: p.x + PAD, y: p.y + PAD, t }); lastRipple = t; }
        while (ripples.length && t - ripples[0].t > 1.6) ripples.shift();
        nextScan -= dt;
        if (nextScan <= 0 && scan < 0) { scan = 0; nextScan = 7 + Math.random() * 5; }
        if (scan >= 0) { scan += dt * W * 0.9; if (scan > W + 40) scan = -1; }
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.font = `600 ${fs}px "IBM Plex Mono", ui-monospace, monospace`;
      ctx.textBaseline = 'top';
      const reach = fs * 7;
      // Batched by colour: ink first, then each palette colour
      const ink: number[] = [];
      const hot: number[][] = COLOURS.map(() => []);
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        if (!depth[i]) continue;
        const cx = (x + 0.5) * cw, cy = (y + 0.5) * chh;
        let h = heat[i] * Math.exp(-dt * 2.6);
        if (!still) {
          if (p.inside) { const d = Math.hypot(cx - p.x - PAD, cy - p.y - PAD); if (d < reach) h = Math.max(h, 1 - d / reach); }
          for (const r of ripples) {
            const age = t - r.t, rad = age * fs * 28, d = Math.hypot(cx - r.x, cy - r.y);
            const band = 1 - Math.abs(d - rad) / (fs * 2.2);
            if (band > 0) h = Math.max(h, band * (1 - age / 1.6) * 0.9);
          }
          if (scan >= 0 && Math.abs(cx - scan) < cw * 3) h = Math.max(h, 0.85);
          if (h > 0.15 && Math.random() < 0.35) glitch[i] = Math.floor(Math.random() * GLITCH.length);
        }
        heat[i] = h;
        if (h > 0.15) hot[hue[i]].push(i); else ink.push(i);
      }
      ctx.fillStyle = INK;
      for (const i of ink) ctx.fillText(SET[base[i]], (i % cols) * cw, Math.floor(i / cols) * chh);
      hot.forEach((list, c) => {
        ctx.fillStyle = COLOURS[c];
        for (const i of list) ctx.fillText(GLITCH[glitch[i]], (i % cols) * cw, Math.floor(i / cols) * chh);
      });
    }
  };
};
