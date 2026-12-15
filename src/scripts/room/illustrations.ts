/**
 * Technical line illustrations for book title pages. One drawing per category,
 * varied per project by a seeded random source, all in the same drafting style:
 * hairlines in ink, one accent fill, dimension marks and a faint grid.
 */

export type FigureKind = 'tools' | 'games' | 'mods' | 'simulations';

const INK = 'rgba(23, 21, 15, 0.82)';
const LIGHT = 'rgba(23, 21, 15, 0.35)';
const FAINT = 'rgba(23, 21, 15, 0.12)';

function rng(seed: string) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0), (h % 10000) / 10000);
}

function dotGrid(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, step: number) {
  ctx.fillStyle = FAINT;
  for (let gx = x; gx <= x + w + 0.5; gx += step) for (let gy = y; gy <= y + h + 0.5; gy += step) ctx.fillRect(gx - 1.5, gy - 1.5, 3, 3);
}

function corners(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.strokeStyle = LIGHT; ctx.lineWidth = 2;
  const l = 26;
  for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]] as const) {
    ctx.beginPath(); ctx.moveTo(cx + sx * l, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + sy * l); ctx.stroke();
  }
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, align: CanvasTextAlign = 'left') {
  ctx.font = '400 17px "IBM Plex Mono", monospace';
  ctx.fillStyle = 'rgba(23, 21, 15, 0.55)';
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
  ctx.textAlign = 'left';
}

/** Dimension line with end ticks and a centered value. */
function dimension(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, text: string) {
  ctx.strokeStyle = LIGHT; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  const a = Math.atan2(y2 - y1, x2 - x1) + Math.PI / 2;
  for (const [px, py] of [[x1, y1], [x2, y2]]) {
    ctx.beginPath(); ctx.moveTo(px + Math.cos(a) * 10, py + Math.sin(a) * 10); ctx.lineTo(px - Math.cos(a) * 10, py - Math.sin(a) * 10); ctx.stroke();
  }
  label(ctx, text, (x1 + x2) / 2 + Math.cos(a) * 26, (y1 + y2) / 2 + Math.sin(a) * 26 + 6, 'center');
}

function isoFactory(cx: number, cy: number, s: number) {
  const c = Math.cos(Math.PI / 6), sn = Math.sin(Math.PI / 6);
  return (x: number, y: number, z: number): [number, number] => [cx + (x - y) * c * s, cy + (x + y) * sn * s - z * s];
}

function poly(ctx: CanvasRenderingContext2D, pts: [number, number][], fill: string | null, stroke: string | null, lw = 2) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.stroke(); }
}

/** Tools: an exploded isometric block with hidden edges, a cut face in the accent, and dimensions. */
function drawTools(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: () => number, accent: string) {
  const s = Math.min(w, h) / 6.2;
  const iso = isoFactory(x + w / 2, y + h * 0.62, s);
  const a = 1.6 + r() * 0.6, b = 1.4 + r() * 0.6, c = 1.1 + r() * 0.7;
  // Base slab
  const base = (z: number, k: number): [number, number][] => [iso(-a * k, -b * k, z), iso(a * k, -b * k, z), iso(a * k, b * k, z), iso(-a * k, b * k, z)];
  poly(ctx, base(0, 1.35), 'rgba(23,21,15,0.035)', LIGHT, 1.5);
  // Block: visible faces
  const top = [iso(-a, -b, c), iso(a, -b, c), iso(a, b, c), iso(-a, b, c)];
  const left = [iso(-a, b, 0), iso(a, b, 0), iso(a, b, c), iso(-a, b, c)];
  const right = [iso(a, -b, 0), iso(a, b, 0), iso(a, b, c), iso(a, -b, c)];
  poly(ctx, left, 'rgba(23,21,15,0.06)', INK);
  poly(ctx, right, 'rgba(23,21,15,0.12)', INK);
  poly(ctx, top, '#fbf9f4', INK);
  // Hidden edges
  ctx.setLineDash([8, 9]);
  ctx.strokeStyle = LIGHT; ctx.lineWidth = 1.5;
  for (const [p, q] of [[iso(-a, -b, 0), iso(a, -b, 0)], [iso(-a, -b, 0), iso(-a, b, 0)], [iso(-a, -b, 0), iso(-a, -b, c)]]) {
    ctx.beginPath(); ctx.moveTo(...p); ctx.lineTo(...q); ctx.stroke();
  }
  ctx.setLineDash([]);
  // Lifted panel in the accent, the one splash of color
  const lift = c + 0.55 + r() * 0.3, pa = a * 0.55, pb = b * 0.55;
  poly(ctx, [iso(-pa, -pb, lift), iso(pa, -pb, lift), iso(pa, pb, lift), iso(-pa, pb, lift)], accent, INK);
  poly(ctx, [iso(-pa, pb, lift - 0.12), iso(pa, pb, lift - 0.12), iso(pa, pb, lift), iso(-pa, pb, lift)], 'rgba(23,21,15,0.25)', INK, 1.5);
  ctx.setLineDash([3, 7]); ctx.strokeStyle = LIGHT;
  for (const [px, py] of [[-pa, -pb], [pa, -pb], [pa, pb], [-pa, pb]]) {
    ctx.beginPath(); ctx.moveTo(...iso(px, py, lift - 0.12)); ctx.lineTo(...iso(px, py, c)); ctx.stroke();
  }
  ctx.setLineDash([]);
  // Dimensions
  const [d1x, d1y] = iso(a + 0.5, b, 0), [d2x, d2y] = iso(a + 0.5, -b, 0);
  dimension(ctx, d1x, d1y, d2x, d2y, (b * 2 * 40).toFixed(0));
  const [d3x, d3y] = iso(-a, b + 0.5, 0), [d4x, d4y] = iso(a, b + 0.5, 0);
  dimension(ctx, d3x, d3y, d4x, d4y, (a * 2 * 40).toFixed(0));
  // Crosshair on the panel
  const [ox, oy] = iso(0, 0, lift);
  ctx.strokeStyle = '#fbf9f4'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(ox, oy, 12, 0, Math.PI * 2); ctx.moveTo(ox - 22, oy); ctx.lineTo(ox + 22, oy); ctx.moveTo(ox, oy - 22); ctx.lineTo(ox, oy + 22); ctx.stroke();
}

/** Games: a planet with hatching, orbits, a moon in the accent and a dashed trajectory. */
function drawGames(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: () => number, accent: string) {
  const cx = x + w * (0.42 + r() * 0.1), cy = y + h * 0.55, R = Math.min(w, h) * 0.2;
  // Orbits
  ctx.strokeStyle = LIGHT; ctx.lineWidth = 1.5;
  const tilt = -0.25 - r() * 0.2;
  for (const k of [1.7, 2.35]) {
    ctx.beginPath(); ctx.ellipse(cx, cy, R * k, R * k * 0.42, tilt, 0, Math.PI * 2); ctx.stroke();
  }
  // Planet with hatched terminator
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fillStyle = '#fbf9f4'; ctx.fill();
  ctx.clip();
  ctx.strokeStyle = 'rgba(23,21,15,0.4)'; ctx.lineWidth = 1.6;
  for (let i = -R * 2; i < R * 2; i += 11) {
    ctx.beginPath(); ctx.moveTo(cx + i, cy - R); ctx.lineTo(cx + i + R * 0.8, cy + R); ctx.stroke();
  }
  ctx.fillStyle = '#fbf9f4';
  ctx.beginPath(); ctx.arc(cx - R * 0.42, cy - R * 0.32, R * 1.02, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = INK; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
  // Moon on the outer orbit
  const t = 0.6 + r() * 1.2;
  const ox = R * 2.35 * Math.cos(t), oy = R * 2.35 * 0.42 * Math.sin(t);
  const mx = cx + ox * Math.cos(tilt) - oy * Math.sin(tilt), my = cy + ox * Math.sin(tilt) + oy * Math.cos(tilt);
  ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(mx, my, R * 0.17, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
  // Trajectory of a shot ball curving around the planet
  ctx.setLineDash([6, 10]); ctx.strokeStyle = INK; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + w * 0.05, y + h * 0.88);
  ctx.bezierCurveTo(cx - R * 2.2, cy + R * 2.2, cx + R * 2.6, cy + R * 1.6, cx + R * 1.3, cy - R * 1.55);
  ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(x + w * 0.05, y + h * 0.88, 8, 0, Math.PI * 2); ctx.fill();
  // Gravity well rings
  ctx.strokeStyle = FAINT;
  for (let k = 1.15; k < 1.6; k += 0.15) { ctx.beginPath(); ctx.arc(cx, cy, R * k, 0, Math.PI * 2); ctx.stroke(); }
  label(ctx, 'g = GM / r²', cx + R * 1.1, cy + R * 1.35);
  dimension(ctx, cx, cy - R - 30, cx + R, cy - R - 30, 'r');
}

/** Mods: an isometric voxel stack with one block in the accent. */
function drawMods(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: () => number, accent: string) {
  const n = 4, s = Math.min(w, h) / 8.4;
  const iso = isoFactory(x + w / 2, y + h * 0.8, s);
  const heights: number[][] = [];
  for (let i = 0; i < n; i++) { heights.push([]); for (let j = 0; j < n; j++) heights[i].push(Math.max(1, Math.round((n - (i + j) / 2) * 0.7 + r() * 1.6 - 0.6))); }
  const hi = Math.floor(r() * n), hj = Math.floor(r() * n);
  const cube = (i: number, j: number, k: number, top: string) => {
    const X = i - n / 2, Y = j - n / 2;
    poly(ctx, [iso(X, Y + 1, k), iso(X + 1, Y + 1, k), iso(X + 1, Y + 1, k + 1), iso(X, Y + 1, k + 1)], '#e9e4da', INK, 1.6);
    poly(ctx, [iso(X + 1, Y, k), iso(X + 1, Y + 1, k), iso(X + 1, Y + 1, k + 1), iso(X + 1, Y, k + 1)], '#d6cfc2', INK, 1.6);
    poly(ctx, [iso(X, Y, k + 1), iso(X + 1, Y, k + 1), iso(X + 1, Y + 1, k + 1), iso(X, Y + 1, k + 1)], top, INK, 1.6);
  };
  // Painter's order: back to front
  for (let sum = 0; sum <= (n - 1) * 2; sum++) {
    for (let i = 0; i < n; i++) {
      const j = sum - i;
      if (j < 0 || j >= n) continue;
      for (let k = 0; k < heights[i][j]; k++) {
        const isAccent = i === hi && j === hj && k === heights[i][j] - 1;
        cube(i, j, k, isAccent ? accent : '#fbf9f4');
      }
    }
  }
  // Grid on the ground plane
  ctx.strokeStyle = FAINT; ctx.lineWidth = 1;
  for (let t = -n / 2 - 1; t <= n / 2 + 1; t++) {
    ctx.beginPath(); ctx.moveTo(...iso(t, -n / 2 - 1, 0)); ctx.lineTo(...iso(t, n / 2 + 1, 0)); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(...iso(-n / 2 - 1, t, 0)); ctx.lineTo(...iso(n / 2 + 1, t, 0)); ctx.stroke();
  }
  const [ax, ay] = iso(n / 2 + 1, -n / 2 - 1, 0), [bx, by] = iso(n / 2 + 1, n / 2 + 1, 0);
  dimension(ctx, ax + 24, ay + 14, bx + 24, by + 14, `${n} x ${n}`);
}

/** Simulations: a vector field with streamlines and a small graph of nodes. */
function drawSimulations(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: () => number, accent: string) {
  const f1 = 2 + r() * 2, f2 = 1.5 + r() * 2, ph = r() * 6;
  const field = (px: number, py: number) => {
    const u = (px - x) / w, v = (py - y) / h;
    return Math.sin(u * f1 * Math.PI + ph) * 1.4 + Math.cos(v * f2 * Math.PI) * 1.1;
  };
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 26; i++) {
    let px = x + w * 0.04, py = y + h * (0.06 + (i / 26) * 0.9);
    ctx.strokeStyle = i % 6 === 0 ? 'rgba(23,21,15,0.55)' : 'rgba(23,21,15,0.2)';
    ctx.beginPath(); ctx.moveTo(px, py);
    for (let s = 0; s < 90 && px < x + w * 0.96; s++) {
      const a = field(px, py) * 0.6;
      px += Math.cos(a) * 9; py += Math.sin(a) * 9;
      if (py < y || py > y + h) break;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  // Nodes and links
  const nodes = Array.from({ length: 6 }, () => [x + w * (0.15 + r() * 0.7), y + h * (0.15 + r() * 0.7)] as [number, number]);
  ctx.strokeStyle = INK; ctx.lineWidth = 2;
  for (let i = 1; i < nodes.length; i++) { ctx.beginPath(); ctx.moveTo(...nodes[i - 1]); ctx.lineTo(...nodes[i]); ctx.stroke(); }
  nodes.forEach(([nx, ny], i) => {
    ctx.beginPath(); ctx.arc(nx, ny, i === 2 ? 17 : 11, 0, Math.PI * 2);
    ctx.fillStyle = i === 2 ? accent : '#fbf9f4'; ctx.fill(); ctx.stroke();
    label(ctx, `n${i}`, nx + 22, ny - 16);
  });
}

export function illustrate(ctx: CanvasRenderingContext2D, kind: FigureKind, x: number, y: number, w: number, h: number, seed: string, accent: string) {
  const r = rng(seed);
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  dotGrid(ctx, x + 20, y + 20, w - 40, h - 40, 40);
  const inset = 50;
  const draw = { tools: drawTools, games: drawGames, mods: drawMods, simulations: drawSimulations }[kind];
  draw(ctx, x + inset, y + inset, w - inset * 2, h - inset * 2, r, accent);
  ctx.restore();
  corners(ctx, x, y, w, h);
}
