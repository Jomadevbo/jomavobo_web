/**
 * Cover and spine art for the books. One generative motif per category, drawn in the project's
 * ink on its cloth colour, so every book is distinct yet the shelf reads as one series:
 *   tools: circuit traces with pads     games: orbits, planets and stars
 *   mods: an isometric voxel landscape  simulations: streamlines of a flow field
 * Front and spine share the motif and type, so a book looks the same from every side.
 */
const SANS = '"Inter Tight Variable", "Inter Tight", system-ui, sans-serif';
const MONO = '"IBM Plex Mono", ui-monospace, monospace';

type Kind = 'tools' | 'games' | 'mods' | 'simulations';
export interface CoverInfo { id: string; title: string; category: string; categoryName: string; version: string; spine: string; ink: string }

function rng(seed: string) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0), (h ^ (h >>> 13)) / 4294967296);
}

function rgba(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Cloth: the base colour with a soft light falloff and fine weave noise */
function cloth(ctx: CanvasRenderingContext2D, w: number, h: number, colour: string, seed: string) {
  ctx.fillStyle = colour; ctx.fillRect(0, 0, w, h);
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, 'rgba(255,255,255,0.10)'); g.addColorStop(0.55, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,0.16)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  const r = rng(seed + 'weave');
  for (let i = 0; i < (w * h) / 90; i++) {
    ctx.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.045)';
    ctx.fillRect(r() * w, r() * h, 1.4, 1.4);
  }
}

function motif(ctx: CanvasRenderingContext2D, kind: Kind, x: number, y: number, w: number, h: number, ink: string, seed: string) {
  const r = rng(seed);
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.strokeStyle = ink; ctx.fillStyle = ink; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const u = Math.min(w, h) / 100;

  if (kind === 'tools') {
    // Circuit: traces on a 45 degree grid ending in pads, a few chips
    const step = u * 7;
    ctx.lineWidth = u * 0.7;
    for (let i = 0; i < 26; i++) {
      let px = x + Math.round((r() * w) / step) * step, py = y + Math.round((r() * h) / step) * step;
      ctx.globalAlpha = 0.35 + r() * 0.5;
      ctx.beginPath(); ctx.moveTo(px, py);
      for (let s = 0; s < 3 + Math.floor(r() * 4); s++) {
        const dir = Math.floor(r() * 4), len = step * (1 + Math.floor(r() * 4));
        const diag = r() < 0.3;
        px += [len, 0, -len, 0][dir] + (diag ? [0, len, 0, -len][dir] : 0);
        py += [0, len, 0, -len][dir] + (diag ? [len, 0, -len, 0][dir] : 0);
        ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.beginPath(); ctx.arc(px, py, u * 1.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 0.85;
    for (let i = 0; i < 2; i++) {
      const cw = u * (16 + r() * 10), ch = u * (10 + r() * 8), cx = x + r() * (w - cw), cy = y + r() * (h - ch);
      ctx.lineWidth = u * 0.8;
      ctx.strokeRect(cx, cy, cw, ch);
      for (let k = 1; k < 5; k++) { ctx.beginPath(); ctx.moveTo(cx + (cw * k) / 5, cy); ctx.lineTo(cx + (cw * k) / 5, cy - u * 3); ctx.moveTo(cx + (cw * k) / 5, cy + ch); ctx.lineTo(cx + (cw * k) / 5, cy + ch + u * 3); ctx.stroke(); }
    }
  } else if (kind === 'games') {
    // Orbits: tilted ellipses around a star, planets on them, a scatter of stars
    const cx = x + w * (0.45 + r() * 0.2), cy = y + h * (0.4 + r() * 0.2);
    for (let i = 0; i < 70; i++) { ctx.globalAlpha = 0.2 + r() * 0.5; ctx.fillRect(x + r() * w, y + r() * h, u * 0.6, u * 0.6); }
    ctx.globalAlpha = 0.9;
    ctx.beginPath(); ctx.arc(cx, cy, u * 4.5, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 5; i++) {
      const rx = u * (12 + i * 9), ry = rx * (0.32 + r() * 0.12), tilt = -0.25 + r() * 0.1;
      ctx.lineWidth = u * 0.45; ctx.globalAlpha = 0.55;
      ctx.setLineDash(i % 2 ? [u * 1.5, u * 1.8] : []);
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, tilt, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      const a = r() * Math.PI * 2;
      const px = cx + Math.cos(a) * rx * Math.cos(tilt) - Math.sin(a) * ry * Math.sin(tilt);
      const py = cy + Math.cos(a) * rx * Math.sin(tilt) + Math.sin(a) * ry * Math.cos(tilt);
      ctx.globalAlpha = 0.95;
      ctx.beginPath(); ctx.arc(px, py, u * (1.4 + r() * 2.2), 0, Math.PI * 2); ctx.fill();
    }
  } else if (kind === 'mods') {
    // Voxels: an isometric height field of cubes, lit from the left
    const s = u * 6, cols = 9, rows = 9;
    const ox = x + w / 2, oy = y + h * 0.28;
    const height = (i: number, j: number) => Math.max(0, Math.round(2.4 + Math.sin(i * 0.9 + r() * 0.3) * 1.2 + Math.cos(j * 0.7) * 1.1));
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const hgt = height(i, j);
      for (let k = 0; k <= hgt; k++) {
        const px = ox + (i - j) * s * 0.87, py = oy + (i + j) * s * 0.5 - k * s;
        if (px < x - s || px > x + w + s || py > y + h + s) continue;
        const face = (pts: number[][], a: number) => { ctx.globalAlpha = a; ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (const q of pts.slice(1)) ctx.lineTo(q[0], q[1]); ctx.closePath(); ctx.fill(); };
        if (k === hgt) face([[px, py - s * 0.5], [px + s * 0.87, py], [px, py + s * 0.5], [px - s * 0.87, py]], 0.85);
        face([[px - s * 0.87, py], [px, py + s * 0.5], [px, py + s * 1.5], [px - s * 0.87, py + s]], 0.5);
        face([[px + s * 0.87, py], [px, py + s * 0.5], [px, py + s * 1.5], [px + s * 0.87, py + s]], 0.25);
      }
    }
  } else {
    // Flow field: streamlines traced through a smooth vector field
    const field = (px: number, py: number) => Math.sin(px / (u * 14)) * 1.4 + Math.cos(py / (u * 11)) * 1.1 + Math.sin((px + py) / (u * 23));
    ctx.lineWidth = u * 0.5;
    for (let i = 0; i < 46; i++) {
      let px = x + r() * w, py = y + r() * h;
      ctx.globalAlpha = 0.25 + r() * 0.6;
      ctx.beginPath(); ctx.moveTo(px, py);
      for (let s = 0; s < 60; s++) { const a = field(px, py); px += Math.cos(a) * u * 1.4; py += Math.sin(a) * u * 1.4; ctx.lineTo(px, py); }
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Front cover: motif in the upper two thirds, type at the bottom, a fine frame */
export function renderCover(info: CoverInfo, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  cloth(ctx, w, h, info.spine, info.id);
  const m = w * 0.09;
  motif(ctx, info.category as Kind, m, m * 1.6, w - m * 2, h * 0.56, info.ink, info.id);
  // Frame and corner ticks, like a blueprint plate
  ctx.strokeStyle = rgba(info.ink, 0.45); ctx.lineWidth = Math.max(1.5, w * 0.003);
  ctx.strokeRect(m * 0.55, m * 0.55, w - m * 1.1, h - m * 1.1);
  ctx.fillStyle = info.ink;
  ctx.font = `500 ${w * 0.034}px ${MONO}`;
  if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${w * 0.006}px`;
  ctx.globalAlpha = 0.75;
  ctx.fillText(info.categoryName.toUpperCase(), m, m * 1.25);
  const ver = info.version ? `V ${info.version}` : 'IN PROGRESS';
  ctx.fillText(ver, w - m - ctx.measureText(ver).width, m * 1.25);
  ctx.globalAlpha = 1;
  if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';
  // Title: as large as fits on two lines at most
  let size = w * 0.16;
  ctx.font = `650 ${size}px ${SANS}`;
  const words = info.title.split(' ');
  const lines = () => {
    const out: string[] = []; let line = '';
    for (const wd of words) { const t = line ? `${line} ${wd}` : wd; if (ctx.measureText(t).width > w - m * 2 && line) { out.push(line); line = wd; } else line = t; }
    out.push(line); return out;
  };
  while ((lines().length > 2 || lines().some((l) => ctx.measureText(l).width > w - m * 2)) && size > w * 0.06) { size -= w * 0.006; ctx.font = `650 ${size}px ${SANS}`; }
  const ls = lines();
  ls.forEach((l, i) => ctx.fillText(l, m - size * 0.04, h - m * 1.3 - (ls.length - 1 - i) * size * 0.92));
  ctx.fillRect(m, h - m * 1.3 - ls.length * size * 0.92 - size * 0.35, w * 0.12, Math.max(2, w * 0.006));
  return c;
}

/** Spine: same cloth and motif strip, title running bottom to top */
export function renderSpineArt(info: CoverInfo, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  cloth(ctx, w, h, info.spine, info.id + 'spine');
  // Rounded spine: light from the left
  const g = ctx.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, 'rgba(255,255,255,0.16)'); g.addColorStop(0.45, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,0.18)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  motif(ctx, info.category as Kind, 0, h * 0.04, w, h * 0.17, info.ink, info.id + 's');
  ctx.fillStyle = info.ink;
  ctx.fillRect(w * 0.2, h * 0.225, w * 0.6, Math.max(2, h * 0.003));
  ctx.save();
  ctx.translate(w / 2, h * 0.58);
  ctx.rotate(-Math.PI / 2);
  let size = Math.min(w * 0.42, 64);
  ctx.font = `600 ${size}px ${SANS}`;
  const room = h * 0.6;
  while (ctx.measureText(info.title).width > room && size > 12) { size -= 2; ctx.font = `600 ${size}px ${SANS}`; }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(info.title, 0, 0);
  ctx.restore();
  ctx.font = `500 ${Math.max(12, w * 0.17)}px ${MONO}`;
  ctx.textAlign = 'center'; ctx.globalAlpha = 0.8;
  ctx.fillText(info.version || '...', w / 2, h * 0.955);
  return c;
}
