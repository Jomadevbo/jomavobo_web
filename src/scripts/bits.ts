import { onTick, reducedMotion } from './motion';

/**
 * The backdrop behind the cards: a dark field of binary and hex. Columns are pre-rendered strips
 * that drift slowly at their own speed and move with a parallax against the page scroll; digits
 * near the pointer light up, a few runs of hex glow in the current category colour.
 * Runs at about 24 fps and only draws what changed in position, which is everything, so it stays
 * a handful of drawImage calls per frame.
 */
export function startBits() {
  const still = reducedMotion();
  const canvas = document.createElement('canvas');
  canvas.className = 'bits';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  const ctx = canvas.getContext('2d')!;

  const FS = 11, CW = 14, LH = 15;
  const STRIP_ROWS = 160;
  let W = 0, H = 0, dpr = 1;
  type Col = { x: number; speed: number; phase: number; dim: HTMLCanvasElement; lit: HTMLCanvasElement; alpha: number };
  let cols: Col[] = [];
  let accent = '#d0683a';

  function strip(lines: string[], colour: string, glow: boolean) {
    const c = document.createElement('canvas');
    c.width = Math.ceil(CW * dpr); c.height = Math.ceil(STRIP_ROWS * LH * dpr);
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    g.font = `500 ${FS}px "IBM Plex Mono", ui-monospace, monospace`;
    g.textBaseline = 'top';
    lines.forEach((ch, r) => {
      if (ch === ' ') return;
      const hexRun = ch.length > 1;
      g.fillStyle = hexRun && !glow ? accent : colour;
      if (glow) { g.shadowColor = colour; g.shadowBlur = 6; }
      g.fillText(hexRun ? ch[0] : ch, 2, r * LH);
    });
    return c;
  }

  function build() {
    W = innerWidth; H = innerHeight; dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    accent = getComputedStyle(document.documentElement).getPropertyValue('--cat').trim() || accent;
    cols = [];
    const n = Math.ceil(W / CW);
    for (let i = 0; i < n; i++) {
      // Each column: runs of 0 and 1 with gaps, now and then a short hex word (marked for accent)
      const lines: string[] = [];
      let r = 0;
      while (r < STRIP_ROWS) {
        const gap = Math.random() < 0.55;
        const len = 2 + Math.floor(Math.random() * (gap ? 6 : 14));
        if (gap) { for (let k = 0; k < len && r < STRIP_ROWS; k++, r++) lines.push(' '); continue; }
        const hex = Math.random() < 0.08;
        const word = hex ? '0x' + Math.floor(Math.random() * 65535).toString(16).toUpperCase() : '';
        for (let k = 0; k < len && r < STRIP_ROWS; k++, r++) lines.push(hex && k < word.length ? word[k] + '*' : Math.random() < 0.5 ? '0' : '1');
      }
      cols.push({
        x: i * CW, speed: (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 14), phase: Math.random() * STRIP_ROWS * LH,
        dim: strip(lines, 'rgba(232, 222, 204, 1)', false), lit: strip(lines, 'rgba(255, 236, 210, 1)', true),
        alpha: 0.05 + Math.random() * 0.09
      });
    }
  }
  addEventListener('resize', build);
  build();

  let mx = -1e4, my = -1e4;
  addEventListener('pointermove', (e) => { mx = e.clientX; my = e.clientY; }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { mx = my = -1e4; });
  // Rebuild the strips when the category colour changes, so hex runs follow it
  new MutationObserver(() => {
    const a = getComputedStyle(document.documentElement).getPropertyValue('--cat').trim();
    if (a && a !== accent) build();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });

  let last = -1;
  function draw(t: number) {
    const stripH = STRIP_ROWS * LH;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const scroll = scrollY * 0.18;
    const R = 150;
    for (const c of cols) {
      let y = ((c.phase + (still ? 0 : t * c.speed) - scroll) % stripH + stripH) % stripH;
      const near = Math.abs(c.x + CW / 2 - mx) < R;
      // Two copies stacked so the strip wraps seamlessly
      for (let k = -1; k <= Math.ceil(H / stripH); k++) {
        const dy = (k * stripH + y - stripH) * dpr;
        if (dy > canvas.height || dy + stripH * dpr < 0) continue;
        ctx.globalAlpha = c.alpha;
        ctx.drawImage(c.dim, c.x * dpr, dy);
        if (near) {
          // Flashlight: a lit copy clipped to a circle around the pointer
          ctx.save();
          ctx.beginPath(); ctx.arc(mx * dpr, my * dpr, R * dpr, 0, Math.PI * 2); ctx.clip();
          const f = 1 - Math.abs(c.x + CW / 2 - mx) / R;
          ctx.globalAlpha = 0.15 + 0.55 * f * f;
          ctx.drawImage(c.lit, c.x * dpr, dy);
          ctx.restore();
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  if (still) { draw(0); return; }
  onTick((t) => {
    if (t - last < 1 / 24) return;
    last = t;
    draw(t);
  });
}
