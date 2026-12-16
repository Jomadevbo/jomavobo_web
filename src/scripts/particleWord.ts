/**
 * Turns a heading into particles. The heading stays in the DOM for layout, selection and screen
 * readers; a canvas on top draws its glyphs as dots that spring home, flee from a pusher (the glass
 * droplet) and pick up colour from a slowly drifting palette while they are displaced.
 */
export interface Pusher { x: number; y: number; r: number; vx: number; vy: number }

const PALETTE = ['#c9774e', '#e0a35c', '#d9b98f', '#9db0a0', '#5e78a8', '#7d5fa8'].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
const INK = [26, 24, 20];
const BUCKETS = 8;

function paletteAt(u: number): number[] {
  const f = ((u % 1) + 1) % 1 * PALETTE.length;
  const a = PALETTE[Math.floor(f)], b = PALETTE[(Math.floor(f) + 1) % PALETTE.length], t = f - Math.floor(f);
  return a.map((v, i) => v + (b[i] - v) * t);
}

export function particleWord(heading: HTMLElement, host: HTMLElement, { still = false } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'pw-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);
  const ctx = canvas.getContext('2d')!;
  const PAD = 120; // particles may fly this far outside the heading box

  let n = 0, size = 3;
  let hx = new Float32Array(0), hy = hx, x = hx, y = hx, vx = hx, vy = hx, seed = hx;
  let w = 0, h = 0, dpr = 1;
  let born = 0;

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
    for (let py = 0; py < off.height; py += step)
      for (let px = 0; px < off.width; px += step)
        if (data[(Math.floor(py) * off.width + Math.floor(px)) * 4 + 3] > 140) pts.push(px, py);

    const old = { n, x, y };
    n = pts.length / 2;
    hx = new Float32Array(n); hy = new Float32Array(n);
    x = new Float32Array(n); y = new Float32Array(n);
    vx = new Float32Array(n); vy = new Float32Array(n);
    seed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      hx[i] = pts[i * 2]; hy[i] = pts[i * 2 + 1];
      seed[i] = Math.random();
      if (old.n && i < old.n) { x[i] = old.x[i]; y[i] = old.y[i]; }
      else if (still) { x[i] = hx[i]; y[i] = hy[i]; }
      else {
        // First build: rise from a loose cloud below the word, staggered left to right
        x[i] = hx[i] + (Math.random() - 0.5) * 220;
        y[i] = hy[i] + 160 + Math.random() * 260;
      }
    }
    heading.classList.add('pw-on');
  }

  const buckets: number[][] = Array.from({ length: PALETTE.length * BUCKETS }, () => []);

  return {
    get count() { return n; },
    resample: sample,
    /** t: seconds, p: pusher in coordinates of the host element */
    frame(t: number, p: Pusher | null) {
      if (!n) return 0;
      if (!born) born = t;
      const age = t - born;
      const px = p ? p.x + PAD : -1e9, py = p ? p.y + PAD : -1e9;
      const R = p ? p.r * 1.9 : 0, R2 = R * R;
      let disp = 0;
      for (const b of buckets) b.length = 0;

      for (let i = 0; i < n; i++) {
        // Staggered spring in, by home position
        const gate = still ? 1 : Math.min(1, Math.max(0, (age - hx[i] / w * 0.6) * 1.6));
        const k = 0.012 + gate * 0.064;
        let ax = (hx[i] - x[i]) * k, ay = (hy[i] - y[i]) * k;
        const dx = x[i] - px, dy = y[i] - py, d2 = dx * dx + dy * dy;
        if (p && d2 < R2 && d2 > 0.01) {
          const d = Math.sqrt(d2), f = (1 - d / R);
          const push = f * f * 7.5;
          ax += (dx / d) * push + p.vx * f * 0.22;
          ay += (dy / d) * push + p.vy * f * 0.22;
        }
        vx[i] = (vx[i] + ax) * 0.84;
        vy[i] = (vy[i] + ay) * 0.84;
        x[i] += vx[i]; y[i] += vy[i];

        // Colour: ink at home, palette when displaced. The palette drifts across the word.
        const off = Math.hypot(x[i] - hx[i], y[i] - hy[i]);
        disp += off;
        const blend = Math.min(BUCKETS - 1, Math.floor(Math.min(1, off / 26 + 0.12 * (1 - gate)) * (BUCKETS - 1) + 0.5));
        const u = hx[i] / w * 0.9 + hy[i] / h * 0.25 + t * 0.05;
        const c = Math.floor((((u % 1) + 1) % 1) * PALETTE.length) % PALETTE.length;
        buckets[c * BUCKETS + blend].push(i);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const s = size, half = s / 2;
      for (let c = 0; c < PALETTE.length; c++) {
        const col = paletteAt(c / PALETTE.length + 0.08);
        for (let b = 0; b < BUCKETS; b++) {
          const list = buckets[c * BUCKETS + b];
          if (!list.length) continue;
          const tt = b / (BUCKETS - 1);
          const r = INK.map((v, j) => Math.round(v + (col[j] - v) * tt));
          ctx.fillStyle = `rgb(${r[0]},${r[1]},${r[2]})`;
          ctx.beginPath();
          // Displaced dots grow a little, like ink spreading
          const sz = s * (1 + tt * 0.35), hs = half * (1 + tt * 0.35);
          for (const i of list) ctx.rect(x[i] - hs, y[i] - hs, sz, sz);
          ctx.fill();
        }
      }
      return disp / n;
    }
  };
}
