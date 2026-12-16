import { onTick, reducedMotion } from './motion';

/**
 * The backdrop behind the cards: a dark field where scattered 0s and 1s trace a pattern.
 * A slowly flowing, domain-warped wave field is cut into contour bands; only cells that sit on
 * a contour show a digit, so the digits draw drifting topographic lines rather than a wall of
 * binary. Now and then a digit takes the category colour.
 *
 * Near the pointer the field brightens and gets denser. The lit area has no hard edge: its
 * radius wobbles with direction and time, and the light falls off smoothly to nothing.
 * Digits are stamped from a small pre-rendered atlas, about a thousand drawImage calls a frame.
 */
export function startBits() {
  const still = reducedMotion();
  const canvas = document.createElement('canvas');
  canvas.className = 'bits';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  const ctx = canvas.getContext('2d')!;

  const CW = 15, LH = 17, FS = 11;
  let W = 0, H = 0, dpr = 1, cols = 0, rows = 0;
  let accent = '#d0683a';
  // Atlas: '0' and '1' in the base tone and in the accent, each with a faint glow baked in
  let atlas: HTMLCanvasElement = document.createElement('canvas');
  const SW = CW + 8, SH = LH + 8;

  function buildAtlas() {
    atlas = document.createElement('canvas');
    atlas.width = Math.ceil(SW * 2 * dpr); atlas.height = Math.ceil(SH * 2 * dpr);
    const g = atlas.getContext('2d')!;
    g.scale(dpr, dpr);
    g.font = `500 ${FS}px "IBM Plex Mono", ui-monospace, monospace`;
    g.textBaseline = 'middle'; g.textAlign = 'center';
    ['rgb(240, 228, 208)', accent].forEach((c, row) => ['0', '1'].forEach((ch, col) => {
      g.shadowColor = c; g.shadowBlur = 5; g.fillStyle = c;
      g.fillText(ch, col * SW + SW / 2, row * SH + SH / 2);
    }));
  }

  function build() {
    W = innerWidth; H = innerHeight; dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    cols = Math.ceil(W / CW) + 1; rows = Math.ceil(H / LH) + 2;
    accent = getComputedStyle(document.documentElement).getPropertyValue('--cat').trim() || accent;
    buildAtlas();
  }
  addEventListener('resize', build);
  build();
  new MutationObserver(() => {
    const a = getComputedStyle(document.documentElement).getPropertyValue('--cat').trim();
    if (a && a !== accent) { accent = a; buildAtlas(); }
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

  let last = -1;
  function draw(t: number) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Scroll moves the field with a parallax, whole cells only so digits never shimmer
    const sy = scrollY * 0.18;
    const row0 = Math.floor(sy / LH), off = sy - row0 * LH;
    const R = Math.min(260, Math.max(170, W * 0.12));
    const lightOn = on > 0.01;

    for (let r = 0; r < rows; r++) {
      const gy = r + row0;
      const y = r * LH - off;
      for (let c = 0; c < cols; c++) {
        const x = c * CW;
        // Domain-warped waves: smooth everywhere, never repeating on screen
        const u = c * 0.045, v = gy * 0.06;
        const wu = u + 0.8 * Math.sin(v * 0.9 + t * 0.05) + 0.4 * Math.sin(u * 0.7 - t * 0.04);
        const wv = v + 0.8 * Math.sin(u * 0.8 - t * 0.045);
        const f = Math.sin(wu * 1.3 + t * 0.06) + Math.sin(wv * 1.1 - t * 0.05) + 0.6 * Math.sin((wu + wv) * 0.7);
        // Distance to the nearest contour of the field, in band units
        const band = f * 2.2;
        const dc = Math.abs(band - Math.round(band));
        let a = smooth(0.11, 0.015, dc) * 0.12;

        let lit = 0;
        if (lightOn) {
          const dx = x + CW / 2 - px, dy = y + LH / 2 - py;
          const d2 = dx * dx + dy * dy;
          if (d2 < R * R * 2.3) {
            // Radius wobbles with direction and time, light falls off to zero without an edge
            const ang = Math.atan2(dy, dx);
            const wob = 1 + 0.18 * Math.sin(ang * 3 + t * 0.7) + 0.1 * Math.sin(ang * 5 - t * 1.1 + 2) + 0.07 * Math.sin(ang * 2 + t * 0.4);
            const q = Math.sqrt(d2) / (R * wob);
            lit = (1 - smooth(0, 1.1, q)) * on;
            lit *= lit;
          }
        }
        // The light also reveals cells between the contours, sparsely
        const h = hash(c, gy);
        if (lit > 0) a = Math.max(a * (1 + lit * 3.2), h < lit * 0.5 ? lit * 0.5 : 0);
        if (a < 0.012) continue;
        // Digit flips slowly per cell; a few cells on the lines carry the accent
        const flip = hash(c, gy + Math.floor(t * 0.4 + h * 7)) < 0.5 ? 0 : 1;
        const acc = h > 0.965 && dc < 0.08 ? 1 : 0;
        ctx.globalAlpha = Math.min(0.85, a * (acc ? 2.2 : 1));
        ctx.drawImage(atlas, flip * SW * dpr, acc * SH * dpr, SW * dpr, SH * dpr, (x - 4) * dpr, (y - 4) * dpr, SW * dpr, SH * dpr);
      }
    }
    ctx.globalAlpha = 1;
  }

  if (still) { draw(0); return; }
  let prev = 0;
  onTick((t) => {
    // Pointer and light ease every frame, the field redraws at about 24 fps
    const dt = Math.min(0.1, prev ? t - prev : 1 / 60);
    prev = t;
    const k = 1 - Math.exp(-dt * 7);
    px += (tx - px) * k; py += (ty - py) * k;
    on += (onT - on) * (1 - Math.exp(-dt * 3));
    if (t - last < 1 / 24) return;
    last = t;
    draw(t);
  });
}
