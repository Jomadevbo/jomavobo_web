import { onTick, reducedMotion } from './motion';

/**
 * The backdrop: a deep field of data. Scattered 0s and 1s trace slow drifting contour lines of a
 * smooth, domain-warped field; nothing else, no wall of binary.
 *
 * It has depth: a far layer of small, dim digits moves slowly with the scroll, a near layer of
 * larger ones moves faster, so the page reads as floating above data it can sink into (deck.ts
 * sinks the cards into it). Near the pointer a soft light with an irregular edge lifts the near
 * layer and reveals a few more digits; it fades out with no hard edge.
 *
 * Digits are stamped from a small atlas, about 24 fps, with the pointer easing every frame.
 */
type Layer = { cw: number; lh: number; fs: number; parallax: number; alpha: number; freq: number; seed: number; lit: boolean };
// Seconds between re-renders of each layer's cache: the far one drifts slower and is seen less
const REFRESH = [1, 0.4];
const LAYERS: Layer[] = [
  { cw: 12, lh: 14, fs: 8, parallax: 0.07, alpha: 0.55, freq: 1.2, seed: 7, lit: false },
  { cw: 15, lh: 17, fs: 11, parallax: 0.18, alpha: 1, freq: 1, seed: 0, lit: true }
];

export function startBits() {
  const still = reducedMotion();
  const canvas = document.createElement('canvas');
  canvas.className = 'bits';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  const ctx = canvas.getContext('2d')!;
  // The pointer light lives on its own layer, so moving it only touches a small area
  const lightCanvas = document.createElement('canvas');
  lightCanvas.className = 'bits';
  lightCanvas.setAttribute('aria-hidden', 'true');
  canvas.after(lightCanvas);
  const lctx = lightCanvas.getContext('2d')!;
  let lightBox: [number, number, number, number] | null = null;

  let W = 0, H = 0, dpr = 1;
  let accent = '#d0683a';
  const atlases: HTMLCanvasElement[] = [];

  function buildAtlas(l: Layer) {
    const a = document.createElement('canvas');
    const sw = l.cw + 8, sh = l.lh + 8;
    a.width = Math.ceil(sw * 2 * dpr); a.height = Math.ceil(sh * 2 * dpr);
    const g = a.getContext('2d')!;
    g.scale(dpr, dpr);
    g.font = `500 ${l.fs}px "IBM Plex Mono", ui-monospace, monospace`;
    g.textBaseline = 'middle'; g.textAlign = 'center';
    ['rgb(214, 226, 240)', accent].forEach((c, row) => ['0', '1'].forEach((ch, col) => {
      g.shadowColor = c; g.shadowBlur = l.lit ? 5 : 0; g.fillStyle = c;
      g.fillText(ch, col * sw + sw / 2, row * sh + sh / 2);
    }));
    return a;
  }
  const buildAtlases = () => LAYERS.forEach((l, i) => { atlases[i] = buildAtlas(l); });

  function build() {
    W = innerWidth; H = innerHeight; dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = lightCanvas.width = Math.round(W * dpr); canvas.height = lightCanvas.height = Math.round(H * dpr);
    accent = getComputedStyle(document.documentElement).getPropertyValue('--cat').trim() || accent;
    buildAtlases();
  }
  addEventListener('resize', build);
  build();
  document.fonts?.ready.then(buildAtlases);
  new MutationObserver(() => {
    const a = getComputedStyle(document.documentElement).getPropertyValue('--cat').trim();
    if (a && a !== accent) { accent = a; buildAtlases(); }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });

  // Pointer, eased so the light glides instead of jumping
  let tx = -1e4, ty = -1e4, px = -1e4, py = -1e4, on = 0, onT = 0;
  addEventListener('pointermove', (e) => { tx = e.clientX; ty = e.clientY; onT = 1; if (px < -1e3) { px = tx; py = ty; } }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { onT = 0; });

  const hash = (x: number, y: number) => {
    let h = (x * 374761393 + y * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const smooth = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

  // Each layer is rendered into its own cache a few times a second (the field drifts very slowly),
  // and every frame only copies the caches. The light around the pointer is the one part drawn
  // live, and only the cells inside its reach.
  const caches = LAYERS.map(() => { const c = document.createElement('canvas'); return { c, g: c.getContext('2d')!, sy: 0, t: -1 }; });

  /** Contour alpha of one cell (the base pattern, no light) */
  function cell(l: Layer, c: number, gy: number, tt: number) {
    const u = c * 0.045 * l.freq, v = gy * 0.06 * l.freq;
    const wu = u + 0.8 * Math.sin(v * 0.9 + tt * 0.05) + 0.4 * Math.sin(u * 0.7 - tt * 0.04);
    const wv = v + 0.8 * Math.sin(u * 0.8 - tt * 0.045);
    const f = Math.sin(wu * 1.3 + tt * 0.06) + Math.sin(wv * 1.1 - tt * 0.05) + 0.6 * Math.sin((wu + wv) * 0.7);
    const band = f * 2.2;
    const dc = Math.abs(band - Math.round(band));
    return { a: smooth(0.11, 0.015, dc) * 0.12, dc };
  }

  function stamp(g: CanvasRenderingContext2D, l: Layer, atlas: HTMLCanvasElement, c: number, gy: number, x: number, y: number, a: number, dc: number, t: number) {
    const sw = (l.cw + 8) * dpr, sh = (l.lh + 8) * dpr;
    const h = hash(c + l.seed * 1000, gy);
    const flip = hash(c, gy + Math.floor(t * 0.4 + h * 7)) < 0.5 ? 0 : 1;
    const acc = h > 0.965 && dc < 0.08 ? 1 : 0;
    g.globalAlpha = Math.min(0.85, a * l.alpha * (acc ? 2.2 : 1));
    g.drawImage(atlas, flip * sw, acc * sh, sw, sh, (x - 4) * dpr, (y - 4) * dpr, sw, sh);
  }

  /** Renders a layer's base pattern into its cache, for the current scroll position */
  function renderCache(i: number, t: number) {
    const l = LAYERS[i], cache = caches[i];
    const sy = scrollY * l.parallax;
    const row0 = Math.floor(sy / l.lh), off = sy - row0 * l.lh;
    const cols = Math.ceil(W / l.cw) + 1, rows = Math.ceil(H / l.lh) + 2;
    if (cache.c.width !== canvas.width || cache.c.height !== canvas.height) { cache.c.width = canvas.width; cache.c.height = canvas.height; }
    const g = cache.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.clearRect(0, 0, cache.c.width, cache.c.height);
    const tt = t + l.seed * 13;
    for (let r = 0; r < rows; r++) {
      const gy = r + row0, y = r * l.lh - off;
      for (let c = 0; c < cols; c++) {
        const { a, dc } = cell(l, c, gy, tt);
        if (a < 0.012) continue;
        stamp(g, l, atlases[i], c, gy, c * l.cw, y, a, dc, t);
      }
    }
    g.globalAlpha = 1;
    cache.sy = sy; cache.t = t;
  }

  /** Extra digits inside the pointer light, on top of the cached pattern */
  function drawLight(i: number, t: number) {
    const l = LAYERS[i], cache = caches[i];
    const R = Math.min(280, Math.max(170, W * 0.12)), reach = R * 1.55;
    const sy = scrollY * l.parallax;
    const row0 = Math.floor(sy / l.lh), off = sy - row0 * l.lh;
    const c0 = Math.max(0, Math.floor((px - reach) / l.cw)), c1 = Math.ceil((px + reach) / l.cw);
    const r0 = Math.max(0, Math.floor((py - reach + off) / l.lh)), r1 = Math.ceil((py + reach + off) / l.lh);
    const tt = cache.t + l.seed * 13;
    for (let r = r0; r <= r1; r++) {
      const gy = r + row0, y = r * l.lh - off;
      for (let c = c0; c <= c1; c++) {
        const x = c * l.cw;
        const dx = x + l.cw / 2 - px, dy = y + l.lh / 2 - py, d2 = dx * dx + dy * dy;
        if (d2 > reach * reach) continue;
        const ang = Math.atan2(dy, dx);
        const wob = 1 + 0.18 * Math.sin(ang * 3 + t * 0.7) + 0.1 * Math.sin(ang * 5 - t * 1.1 + 2) + 0.07 * Math.sin(ang * 2 + t * 0.4);
        let lit = 1 - smooth(0, 1.1, Math.sqrt(d2) / (R * wob));
        lit *= lit * on;
        if (lit <= 0.005) continue;
        const { a, dc } = cell(l, c, gy, tt);
        const h = hash(c + l.seed * 1000, gy);
        const target = Math.max(a * (1 + lit * 3.2), h < lit * 0.5 ? lit * 0.5 : 0);
        // Only what the light adds; the cache already holds the base digit
        const extra = target - (a >= 0.012 ? a : 0);
        if (extra < 0.012) continue;
        stamp(lctx, l, atlases[i], c, gy, x, y, extra, dc, cache.t);
      }
    }
  }

  let last = -1, lastCache = -1, lastScroll = -1, shownScroll = -1;
  function draw(t: number, light: boolean) {
    // Refresh the caches a few times a second, or right away after scrolling
    const scrolled = scrollY !== lastScroll;
    const resized = caches[0].c.width !== canvas.width || caches[0].c.height !== canvas.height;
    let base = scrollY !== shownScroll;
    if (resized || (scrolled && t - lastCache > 1 / 24)) {
      caches.forEach((_, i) => renderCache(i, t));
      lastCache = t; lastScroll = scrollY; base = true;
    } else caches.forEach((c, i) => { if (t - c.t > REFRESH[i]) { renderCache(i, t); lastCache = t; base = true; } });
    // The big layer is only redrawn when its caches changed or the page scrolled
    if (base) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // Between refreshes a scroll only shifts the cached layers by their own parallax
      caches.forEach((cache, i) => ctx.drawImage(cache.c, 0, Math.round((cache.sy - scrollY * LAYERS[i].parallax) * dpr)));
      shownScroll = scrollY;
    }
    // The light layer: clear only where the light was, draw only where it is
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.globalAlpha = 1;
    if (lightBox) lctx.clearRect(...lightBox);
    lightBox = null;
    if (light) {
      const reach = Math.min(280, Math.max(170, W * 0.12)) * 1.55 + 24;
      lightBox = [Math.floor((px - reach) * dpr), Math.floor((py - reach) * dpr), Math.ceil(reach * 2 * dpr), Math.ceil(reach * 2 * dpr)];
      LAYERS.forEach((l, i) => { if (l.lit) drawLight(i, t); });
      lctx.globalAlpha = 1;
    }
  }

  if (still) { const d = () => { lastCache = -1; draw(0, false); }; d(); addEventListener('scroll', d, { passive: true }); addEventListener('resize', d); return; }
  let prev = 0, lpx = 0, lpy = 0, lon = 0;
  onTick((t) => {
    const dt = Math.min(0.1, prev ? t - prev : 1 / 60);
    prev = t;
    px += (tx - px) * (1 - Math.exp(-dt * 7)); py += (ty - py) * (1 - Math.exp(-dt * 7));
    on += (onT - on) * (1 - Math.exp(-dt * 3));
    if (document.hidden) return;
    const light = on > 0.01;
    // Frames only when something changed: the light moves or breathes (24 fps), the page scrolled,
    // or the cache is due (5 per second)
    const moving = light && (Math.abs(px - lpx) + Math.abs(py - lpy) > 0.3 || Math.abs(on - lon) > 0.002);
    const due = caches.some((c, i) => t - c.t > REFRESH[i]) || scrollY !== lastScroll;
    const rate = light ? 1 / 24 : 1 / 30;
    if (!(due || moving || light) || t - last < rate) return;
    last = t; lpx = px; lpy = py; lon = on;
    draw(t, light);
  });
}
