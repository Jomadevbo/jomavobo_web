import { reducedMotion } from './motion';

/**
 * Page sections as a vertical deck of rounded cards that dissolve into data and back.
 *
 * Between two cards the leaving one breaks up cell by cell into the binary field behind the page,
 * starting at the seam, and the arriving one assembles out of it, also from the seam. The front
 * is organic (noise, not a line); cells on the front light up as glowing 0s and 1s that drift
 * off, cells behind it fall back to the dark backdrop with a few faint digits. Where the two cards
 * meet, a thin band of data runs between them: one card turns into data, the data becomes the next.
 *
 * Each card carries one canvas over its content. It is only drawn while the card is in a
 * transition and hidden otherwise. The stacking order never changes (a later card lies on top).
 * Layout is untouched, so anchors and scrollIntoView keep working.
 */
const CELL = 12;
const BG = '#100e0b';
const BAND = 0.075;

type Grid = { cols: number; rows: number; f: Float32Array; h: Float32Array; w: number; ht: number };

function valueNoise(seed: number) {
  const hash = (x: number, y: number) => {
    let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const sm = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = sm(x - xi), yf = sm(y - yi);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
}

export function startDeck(sections: HTMLElement[]) {
  const still = reducedMotion();
  const cards = sections.map((s, i) => {
    s.classList.add('card');
    const c = document.createElement('canvas');
    c.className = 'card-data';
    c.setAttribute('aria-hidden', 'true');
    s.append(c);
    return { s, c, ctx: c.getContext('2d')!, grid: null as Grid | null, seed: i * 7 + 3, last: '' };
  });
  if (still) return;

  const dpr = Math.min(devicePixelRatio || 1, 1.5);
  // Glyph atlas: 0 and 1, bright (the front) and faint (the settled field)
  const atlas = document.createElement('canvas');
  const AW = CELL + 8;
  function buildAtlas() {
    atlas.width = Math.ceil(AW * 2 * dpr); atlas.height = Math.ceil(AW * 2 * dpr);
    const g = atlas.getContext('2d')!;
    g.scale(dpr, dpr);
    g.font = `600 ${CELL - 2}px "IBM Plex Mono", ui-monospace, monospace`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    [['#fff1d6', 8], ['rgb(232, 220, 200)', 0]].forEach(([col, blur], row) => ['0', '1'].forEach((ch, k) => {
      g.shadowColor = '#ffb46a'; g.shadowBlur = blur as number; g.fillStyle = col as string;
      g.fillText(ch, k * AW + AW / 2, row * AW + AW / 2);
    }));
  }
  buildAtlas();
  document.fonts?.ready.then(buildAtlas);

  function gridFor(card: (typeof cards)[number]): Grid {
    const w = card.s.offsetWidth, ht = card.s.offsetHeight;
    if (card.grid && card.grid.w === w && card.grid.ht === ht) return card.grid;
    const cols = Math.ceil(w / CELL), rows = Math.ceil(ht / CELL);
    const n1 = valueNoise(card.seed), n2 = valueNoise(card.seed + 99);
    const f = new Float32Array(cols * rows), h = new Float32Array(cols * rows);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      // Noise in two octaves plus a little per-cell grain, so the front is soft but crisp at cell level
      const n = n1(c * 0.06, r * 0.06) * 0.65 + n2(c * 0.17, r * 0.17) * 0.25 + Math.random() * 0.1;
      f[r * cols + c] = n;
      h[r * cols + c] = Math.random();
    }
    card.c.width = Math.ceil(w * dpr); card.c.height = Math.ceil(ht * dpr);
    card.grid = { cols, rows, f, h, w, ht };
    return card.grid;
  }

  /**
   * Dissolve the card's edges that face a neighbour. top/bottom: how far that edge is turned to
   * data (0..1), strongest while the seam crosses the middle of the window. reach: band depth in px.
   */
  function draw(card: (typeof cards)[number], top: number, bottom: number, reach: number, t: number) {
    const key = `${top.toFixed(3)}|${bottom.toFixed(3)}|${Math.floor(t * 12)}`;
    if (key === card.last) return;
    card.last = key;
    const g = gridFor(card);
    const { ctx } = card;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, g.w, g.ht);
    const rowsReach = Math.ceil(reach / CELL) + 2;
    const front: number[] = [], settled: number[] = [];
    ctx.beginPath();
    for (let r = 0; r < g.rows; r++) {
      const nearTop = r < rowsReach && top > 0.002, nearBot = g.rows - 1 - r < rowsReach && bottom > 0.002;
      if (!nearTop && !nearBot) continue;
      for (let c = 0; c < g.cols; c++) {
        const i = r * g.cols + c;
        // Depth into the card from the dissolving edge, shaped by noise
        let k = -1, dir = 0;
        if (nearTop) { const v = (r * CELL) / reach * 0.55 + g.f[i] * 0.45; const kk = top - v; if (kk > k) { k = kk; dir = -1; } }
        if (nearBot) { const v = ((g.rows - 1 - r) * CELL) / reach * 0.55 + g.f[i] * 0.45; const kk = bottom - v; if (kk > k) { k = kk; dir = 1; } }
        if (k < -BAND) continue;
        if (k > 0) { ctx.rect(c * CELL, r * CELL, CELL, CELL); if (k > BAND * 1.2) settled.push(i, k); }
        if (k < BAND * 1.6) front.push(i, k, dir);
      }
    }
    ctx.fillStyle = BG;
    ctx.fill();
    const sw = AW * dpr;
    // The front: bright digits that flicker and drift toward the seam
    for (let j = 0; j < front.length; j += 3) {
      const i = front[j], k = front[j + 1], dir = front[j + 2];
      const r = Math.floor(i / g.cols), c = i - r * g.cols;
      const life = (k + BAND) / (BAND * 2.6);
      const a = Math.sin(Math.min(1, Math.max(0, life)) * Math.PI);
      if (a < 0.04) continue;
      const bit = (g.h[i] + Math.floor(t * 6 + g.h[i] * 10) * 0.37) % 1 < 0.5 ? 0 : 1;
      ctx.globalAlpha = a * 0.95;
      ctx.drawImage(atlas, bit * sw, 0, sw, sw, c * CELL - 4, r * CELL - 4 + Math.max(0, life) * 22 * dir, AW, AW);
    }
    // Behind the front the dissolved part is a field of dim digits, brighter close to the front
    for (let j = 0; j < settled.length; j += 2) {
      const i = settled[j], k = settled[j + 1];
      if (g.h[i] > 0.42) continue;
      const r = Math.floor(i / g.cols), c = i - r * g.cols;
      ctx.globalAlpha = (0.08 + g.h[i] * 0.5) * Math.max(0.25, 1 - k * 1.6);
      ctx.drawImage(atlas, (g.h[i] * 7 % 1 < 0.5 ? 0 : 1) * sw, sw, sw, sw, c * CELL - 4, r * CELL - 4, AW, AW);
    }
    ctx.globalAlpha = 1;
  }

  const docTop = (el: HTMLElement) => { let y = 0, e: HTMLElement | null = el; while (e) { y += e.offsetTop; e = e.offsetParent as HTMLElement | null; } return y; };
  let queued = false, active = false;

  function update(now: number) {
    queued = false;
    active = false;
    const vh = innerHeight, mid = vh / 2;
    const t = now / 1000;
    cards.forEach((card, i) => {
      const { s, c } = card;
      const h = s.offsetHeight, top = docTop(s) - scrollY;
      const span = Math.min(h, vh) / 2;
      const a = top + span, b = top + h - span;
      // Signed distance in screens: positive while below the middle (arriving), negative above (leaving)
      const d = mid < a ? (a - mid) / vh : mid > b ? -(mid - b) / vh : 0;
      const e = Math.min(1, Math.abs(d));
      s.style.transform = e > 0.001 ? `scale(${(1 - e * 0.035).toFixed(4)})` : '';
      s.style.zIndex = String(10 + i);
      // Each edge that faces another card dissolves while it passes the middle of the window
      const bell = (y: number) => Math.exp(-(((y - mid) / (vh * 0.24)) ** 2));
      const tI = i > 0 ? bell(top) : 0;
      const bI = i < cards.length - 1 ? bell(top + h) : 0;
      if ((tI > 0.01 || bI > 0.01) && top < vh && top + h > 0) {
        c.style.display = 'block';
        draw(card, tI * 0.9, bI * 0.9, vh * 0.2, t);
        active = true;
      } else if (c.style.display !== 'none') {
        c.style.display = 'none';
        card.last = '';
      }
      if (Math.abs(d) > 1.1) s.dataset.covered = '1'; else delete s.dataset.covered;
    });
    // While a front is on screen its digits flicker, so keep drawing at a calm rate
    if (active) setTimeout(queue, 80);
  }
  function queue() { if (!queued) { queued = true; requestAnimationFrame(update); } }
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  new ResizeObserver(queue).observe(document.body);
  queue();
}
