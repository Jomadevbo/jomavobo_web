/**
 * Turns a heading into an extruded block of particles. The heading stays in the DOM for layout, selection and screen
 * readers; a canvas on top draws its glyphs as dots that spring home, flee from a pusher (the glass
 * droplet) and pick up colour from a slowly drifting palette while they are displaced.
 */
export interface Pusher { x: number; y: number; r: number; vx: number; vy: number }
/** Rotation of the word block in degrees */
export interface View { rx: number; ry: number }

const PALETTE = ['#d0683a', '#e7a54b', '#d9738a', '#3f9466', '#4c6fb8', '#8a5cc0'].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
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

  let n = 0, size = 3, layers = 0, spacing = 0;
  let hx = new Float32Array(0), hy = hx, x = hx, y = hx, z = hx, vx = hx, vy = hx, vz = hx, seed = hx;
  // Only particles on a glyph outline get side layers; inside the letter the back is never visible
  let edges = new Uint32Array(0);
  // Screen positions of the front face, reused for the pusher test
  let sx = hx, sy = hx;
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
    const cols = Math.ceil(off.width / step), rows = Math.ceil(off.height / step);
    const grid = new Uint8Array(cols * rows);
    for (let gy = 0; gy < rows; gy++)
      for (let gx = 0; gx < cols; gx++) {
        const px = gx * step, py = gy * step;
        if (data[(Math.floor(py) * off.width + Math.floor(px)) * 4 + 3] > 140) { grid[gy * cols + gx] = 1; pts.push(px, py, gx, gy); }
      }
    const filled = (gx: number, gy: number) => gx >= 0 && gy >= 0 && gx < cols && gy < rows && grid[gy * cols + gx] === 1;

    // Extrusion depth follows the type size, layers sit about one dot apart
    const depth = fontSize * 0.17;
    layers = Math.min(5, Math.max(3, Math.round(depth / step)));
    spacing = depth / layers;

    const old = { n, x, y, z };
    n = pts.length / 4;
    hx = new Float32Array(n); hy = new Float32Array(n);
    x = new Float32Array(n); y = new Float32Array(n); z = new Float32Array(n);
    vx = new Float32Array(n); vy = new Float32Array(n); vz = new Float32Array(n);
    sx = new Float32Array(n); sy = new Float32Array(n);
    seed = new Float32Array(n);
    const edgeList: number[] = [];
    for (let i = 0; i < n; i++) {
      hx[i] = pts[i * 4]; hy[i] = pts[i * 4 + 1];
      const gx = pts[i * 4 + 2], gy = pts[i * 4 + 3];
      if (!filled(gx - 1, gy) || !filled(gx + 1, gy) || !filled(gx, gy - 1) || !filled(gx, gy + 1)) edgeList.push(i);
      seed[i] = Math.random();
      if (old.n && i < old.n) { x[i] = old.x[i]; y[i] = old.y[i]; z[i] = old.z[i]; }
      else if (still) { x[i] = hx[i]; y[i] = hy[i]; }
      else {
        // First build: rise from a loose cloud below the word, staggered left to right
        x[i] = hx[i] + (Math.random() - 0.5) * 220;
        y[i] = hy[i] + 160 + Math.random() * 260;
        z[i] = -300 - Math.random() * 400;
      }
    }
    edges = Uint32Array.from(edgeList);
    colourOf = new Uint8Array(n);
    heading.classList.add('pw-on');
  }

  const buckets: number[][] = Array.from({ length: PALETTE.length * BUCKETS }, () => []);
  // Side layers: one list of flat screen coordinates per (layer, palette colour)
  const sides: number[][] = Array.from({ length: 8 * PALETTE.length }, () => []);
  let colourOf = new Uint8Array(0);
  const FOCAL = 1500;

  return {
    get count() { return n; },
    resample: sample,
    /** t: seconds, p: pusher in coordinates of the host element */
    frame(t: number, p: Pusher | null, view: View = { rx: 0, ry: 0 }) {
      if (!n) return 0;
      // Rotation about the centre of the word, perspective toward the viewer
      const ax_ = view.rx * Math.PI / 180, ay_ = view.ry * Math.PI / 180;
      const cX = Math.cos(ax_), sX = Math.sin(ax_), cY = Math.cos(ay_), sY = Math.sin(ay_);
      const cx = w / 2, cy = h / 2;
      let ps = 1, qx = 0, qy = 0;
      const project = (X: number, Y: number, Z: number) => {
        const lx = X - cx, ly = Y - cy;
        const x1 = lx * cY + Z * sY, z1 = -lx * sY + Z * cY;
        const y1 = ly * cX - z1 * sX, z2 = ly * sX + z1 * cX;
        ps = FOCAL / (FOCAL + z2);
        qx = cx + x1 * ps; qy = cy + y1 * ps;
      };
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
        let az = -z[i] * k;
        // The pusher works on what is seen: distance is measured on screen, from last frame's projection
        const dx = sx[i] - px, dy = sy[i] - py, d2 = dx * dx + dy * dy;
        if (p && d2 < R2 && d2 > 0.01) {
          const d = Math.sqrt(d2), f = (1 - d / R);
          const push = f * f * 7.5;
          ax += (dx / d) * push + p.vx * f * 0.22;
          ay += (dy / d) * push + p.vy * f * 0.22;
          // and lifts the dots out of the block toward the viewer
          az -= push * 1.4;
        }
        vx[i] = (vx[i] + ax) * 0.84;
        vy[i] = (vy[i] + ay) * 0.84;
        vz[i] = (vz[i] + az) * 0.84;
        x[i] += vx[i]; y[i] += vy[i]; z[i] += vz[i];
        project(x[i], y[i], z[i]);
        sx[i] = qx; sy[i] = qy;

        // Colour: ink at home, palette when displaced. The palette drifts across the word.
        const off = Math.hypot(x[i] - hx[i], y[i] - hy[i], z[i] * 0.6);
        disp += off;
        // At rest the letters carry a deep tint of the palette; displacement brings out the full colour
        const blend = Math.min(BUCKETS - 1, Math.floor(Math.min(1, 0.3 + off / 22) * (BUCKETS - 1) + 0.5));
        const u = hx[i] / w * 0.9 + hy[i] / h * 0.25 + t * 0.05;
        const c = Math.floor((((u % 1) + 1) % 1) * PALETTE.length) % PALETTE.length;
        buckets[c * BUCKETS + blend].push(i);
        colourOf[i] = c;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const s = size, half = s / 2;

      // Extrusion first, back to front: outline dots repeated into the depth, darker the deeper they sit
      for (const list of sides) list.length = 0;
      for (const i of edges) {
        const c = colourOf[i];
        for (let l = layers; l >= 1; l--) {
          project(x[i], y[i], z[i] + l * spacing);
          sides[(l - 1) * PALETTE.length + c].push(qx, qy, ps);
        }
      }
      for (let l = layers; l >= 1; l--) {
        // Sides are a lit, saturated version of the palette, deepest at the back, so the ink face reads clearly against them
        const shade = 0.62 + 0.38 * (1 - l / layers);
        for (let c = 0; c < PALETTE.length; c++) {
          const list = sides[(l - 1) * PALETTE.length + c];
          if (!list.length) continue;
          const col = paletteAt(c / PALETTE.length + 0.08);
          const rgb = col.map((v) => Math.round(v * shade));
          ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
          ctx.beginPath();
          for (let k = 0; k < list.length; k += 3) { const sz = s * list[k + 2]; ctx.rect(list[k] - sz / 2, list[k + 1] - sz / 2, sz, sz); }
          ctx.fill();
        }
      }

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
          // Face dots almost touch, so the front reads as a closed surface
          const grow = 1.28 + tt * 0.3, sz = s * grow, hs = half * grow;
          for (const i of list) {
            project(x[i], y[i], z[i]);
            ctx.rect(qx - hs * ps, qy - hs * ps, sz * ps, sz * ps);
          }
          ctx.fill();
        }
      }
      return disp / n;
    }
  };
}
