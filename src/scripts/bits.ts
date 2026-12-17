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
const LAYERS: Layer[] = [
  { cw: 10, lh: 12, fs: 8, parallax: 0.07, alpha: 0.55, freq: 1.4, seed: 7, lit: false },
  { cw: 15, lh: 17, fs: 11, parallax: 0.18, alpha: 1, freq: 1, seed: 0, lit: true }
];

export function startBits() {
  const still = reducedMotion();
  const canvas = document.createElement('canvas');
  canvas.className = 'bits';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  const ctx = canvas.getContext('2d')!;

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
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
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

  function drawLayer(l: Layer, atlas: HTMLCanvasElement, t: number) {
    const sy = scrollY * l.parallax;
    const row0 = Math.floor(sy / l.lh), off = sy - row0 * l.lh;
    const cols = Math.ceil(W / l.cw) + 1, rows = Math.ceil(H / l.lh) + 2;
    const R = Math.min(280, Math.max(170, W * 0.12));
    const lightOn = l.lit && on > 0.01;
    const sw = (l.cw + 8) * dpr, sh = (l.lh + 8) * dpr;
    const tt = t + l.seed * 13;
    for (let r = 0; r < rows; r++) {
      const gy = r + row0;
      const y = r * l.lh - off;
      for (let c = 0; c < cols; c++) {
        const x = c * l.cw;
        // Domain-warped waves of the field (not water: they only set where the contour lines run)
        const u = c * 0.045 * l.freq, v = gy * 0.06 * l.freq;
        const wu = u + 0.8 * Math.sin(v * 0.9 + tt * 0.05) + 0.4 * Math.sin(u * 0.7 - tt * 0.04);
        const wv = v + 0.8 * Math.sin(u * 0.8 - tt * 0.045);
        const f = Math.sin(wu * 1.3 + tt * 0.06) + Math.sin(wv * 1.1 - tt * 0.05) + 0.6 * Math.sin((wu + wv) * 0.7);
        const band = f * 2.2;
        const dc = Math.abs(band - Math.round(band));
        let a = smooth(0.11, 0.015, dc) * 0.12;
        let lit = 0;
        if (lightOn) {
          const dx = x + l.cw / 2 - px, dy = y + l.lh / 2 - py, d2 = dx * dx + dy * dy;
          if (d2 < R * R * 2.3) {
            const ang = Math.atan2(dy, dx);
            const wob = 1 + 0.18 * Math.sin(ang * 3 + t * 0.7) + 0.1 * Math.sin(ang * 5 - t * 1.1 + 2) + 0.07 * Math.sin(ang * 2 + t * 0.4);
            lit = 1 - smooth(0, 1.1, Math.sqrt(d2) / (R * wob));
            lit *= lit * on;
          }
        }
        const h = hash(c + l.seed * 1000, gy);
        if (lit > 0) a = Math.max(a * (1 + lit * 3.2), h < lit * 0.5 ? lit * 0.5 : 0);
        if (a < 0.012) continue;
        const flip = hash(c, gy + Math.floor(t * 0.4 + h * 7)) < 0.5 ? 0 : 1;
        const acc = h > 0.965 && dc < 0.08 ? 1 : 0;
        ctx.globalAlpha = Math.min(0.85, a * l.alpha * (acc ? 2.2 : 1));
        ctx.drawImage(atlas, flip * sw, acc * sh, sw, sh, (x - 4) * dpr, (y - 4) * dpr, sw, sh);
      }
    }
  }

  let last = -1;
  function draw(t: number) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    LAYERS.forEach((l, i) => drawLayer(l, atlases[i], t));
    ctx.globalAlpha = 1;
  }

  if (still) { draw(0); addEventListener('scroll', () => draw(0), { passive: true }); return; }
  let prev = 0;
  onTick((t) => {
    const dt = Math.min(0.1, prev ? t - prev : 1 / 60);
    prev = t;
    px += (tx - px) * (1 - Math.exp(-dt * 7)); py += (ty - py) * (1 - Math.exp(-dt * 7));
    on += (onT - on) * (1 - Math.exp(-dt * 3));
    if (document.hidden || t - last < 1 / 24) return;
    last = t;
    draw(t);
  });
}
