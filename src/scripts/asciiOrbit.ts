import { reducedMotion, Spring1, Spring2 } from './motion';
import { chromatic } from './chromatic';

/**
 * A solar system rendered as ASCII. Every character cell is shaded like a pixel:
 *   sun: boiling plasma surface, limb darkening, flickering corona rays
 *   planets: lit by the sun (real phases), spinning surfaces (gas bands, continents, ice), rim light
 *   the largest planet carries a ring in its equatorial plane, one planet has a moon
 *   three layers of stars with parallax, the odd comet with a fading tail
 * Characters are drawn from a glyph atlas (each glyph rendered once per colour), which is what makes
 * the fine grid affordable. Labels sit on top as crisp text.
 */
export interface Body { id: string; name: string; count: number; color: string; size: number; orbit: number; speed: number; phase: number }
interface Pointer { x: number; y: number; inside: boolean; nx: number; ny: number }

// Dark to bright; the first character is empty space
const RAMP = " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$";
const RL = RAMP.length;
const LEVELS = 10;
const STAR_DOT = RAMP.indexOf('.'), STAR_MID = RAMP.indexOf('+'), STAR_BIG = RAMP.indexOf('*');

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a: number[], b: number[], t: number) => a.map((v, j) => Math.round(v + (b[j] - v) * Math.max(0, Math.min(1, t))));
const rgb = (c: number[]) => `rgb(${c[0]},${c[1]},${c[2]})`;
const hash2 = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const hash3 = (x: number, y: number, z: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function noise3(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), u), l(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), u), v),
    l(l(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), u), l(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), u), v), w);
}
const fbm = (x: number, y: number, z: number) => noise3(x, y, z) * 0.6 + noise3(x * 2.1, y * 2.1, z * 2.1) * 0.3 + noise3(x * 4.3, y * 4.3, z * 4.3) * 0.1;

type Surface = 'bands' | 'rock' | 'storm' | 'ice';
const SURFACES: Surface[] = ['bands', 'rock', 'storm', 'ice'];

export function asciiOrbit(host: HTMLElement, bodies: Body[], total: number, opts: { onPick?: (id: string) => void; pointer: () => Pointer }) {
  const still = reducedMotion();
  const canvas = document.createElement('canvas');
  canvas.className = 'ascii';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `${total} projects in ${bodies.length} categories`);
  host.append(canvas);
  const ctx = canvas.getContext('2d')!;
  // Fringes add light on the dark panel, like a lens splitting colour
  const ca = chromatic('screen', 0.38);
  const atlas = document.createElement('canvas');
  const actx = atlas.getContext('2d')!;

  // Colour keys. Each key is one colour; glyphs are cached per (key, character).
  const CREAM = [240, 232, 218], MUTED = [110, 102, 92], NIGHT = [40, 36, 33];
  const SUN_DEEP = [190, 70, 22], SUN = [236, 128, 40], SUN_HOT = [255, 240, 200];
  const MOON = [196, 190, 180];
  const tones = bodies.map((b) => hex(b.color));
  const K_STAR = 0, K_PATH = 3, K_COMET = 5, K_SUN = 10, K_CORONA = 10 + LEVELS, K_MOON = 40, K_BODY = 60;
  const keyColour = (k: number): number[] => {
    if (k < 3) return mix(NIGHT, CREAM, 0.35 + k * 0.25);
    if (k < 5) return mix(NIGHT, MUTED, 0.6 + (k - 3) * 0.4);
    if (k < 10) return mix(SUN, SUN_HOT, (k - 5) / 4);
    if (k < K_CORONA) { const u = (k - K_SUN) / (LEVELS - 1); return u < 0.5 ? mix(SUN_DEEP, SUN, u * 2) : mix(SUN, SUN_HOT, (u - 0.5) * 2); }
    if (k < K_CORONA + LEVELS) return mix(NIGHT, SUN, 0.25 + ((k - K_CORONA) / LEVELS) * 0.75);
    if (k < K_BODY) return mix(NIGHT, MOON, (k - K_MOON) / (LEVELS - 1));
    // Planets: two tones (base and band) times LEVELS
    const b = Math.floor((k - K_BODY) / (LEVELS * 2)), r = (k - K_BODY) % (LEVELS * 2);
    const tone = r >= LEVELS ? 1 : 0, u = (r % LEVELS) / (LEVELS - 1);
    const base = tone ? mix(tones[b], [255, 250, 240], 0.3) : tones[b];
    return u < 0.7 ? mix(NIGHT, base, 0.15 + u * 1.2) : mix(base, [255, 248, 236], (u - 0.7) * 1.8);
  };
  const KEYS = K_BODY + bodies.length * LEVELS * 2;

  let W = 0, H = 0, dpr = 1, fs = 8, cw = 5, ch = 9, cols = 0, rows = 0;
  let ci = new Uint8Array(0), key = new Uint16Array(0), depth = new Float32Array(0);
  let slot = new Int32Array(0);
  let atlasCols = 0, nextSlot = 0;
  function resize() {
    W = host.clientWidth; H = host.clientHeight;
    dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    fs = Math.max(5.5, Math.min(9, W / 105));
    cw = fs * 0.6; ch = fs * 1.12;
    cols = Math.floor(W / cw); rows = Math.floor(H / ch);
    ci = new Uint8Array(cols * rows); key = new Uint16Array(cols * rows); depth = new Float32Array(cols * rows);
    // Fresh atlas for the new glyph size
    slot = new Int32Array(KEYS * RL).fill(-1);
    nextSlot = 0;
    atlasCols = 96;
    const gw = Math.ceil(cw * dpr), gh = Math.ceil(ch * dpr);
    atlas.width = atlasCols * gw;
    atlas.height = Math.ceil((KEYS * RL) / atlasCols + 1) * gh;
    actx.font = `500 ${fs * dpr}px "IBM Plex Mono", ui-monospace, monospace`;
    actx.textBaseline = 'top';
  }
  new ResizeObserver(resize).observe(host);
  resize();

  function glyph(k: number, c: number): number {
    const id = k * RL + c;
    let s = slot[id];
    if (s >= 0) return s;
    s = nextSlot++;
    if ((Math.floor(s / atlasCols) + 1) * Math.ceil(ch * dpr) > atlas.height) { nextSlot--; return -1; }
    slot[id] = s;
    const gw = Math.ceil(cw * dpr), gh = Math.ceil(ch * dpr);
    // The phosphor glow is baked into each glyph once, instead of filtering the whole canvas every frame
    const col = keyColour(k);
    actx.fillStyle = rgb(col);
    actx.shadowColor = `rgba(${col[0]},${col[1]},${col[2]},0.55)`;
    actx.shadowBlur = 2.5 * dpr;
    actx.fillText(RAMP[c], (s % atlasCols) * gw, Math.floor(s / atlasCols) * gh + gh * 0.05);
    return s;
  }

  const put = (gx: number, gy: number, c: number, k: number, z: number) => {
    if (gx < 0 || gy < 0 || gx >= cols || gy >= rows || c <= 0) return;
    const i = gy * cols + gx;
    if (z < depth[i]) return;
    ci[i] = Math.min(RL - 1, c); key[i] = k; depth[i] = z;
  };
  const shadeChar = (v: number) => Math.max(1, Math.min(RL - 1, Math.round(v * (RL - 1))));
  const level = (v: number) => Math.max(0, Math.min(LEVELS - 1, Math.floor(v * LEVELS)));

  const angles = bodies.map((b) => b.phase);
  const spins = bodies.map((_, i) => i * 1.3);
  let moonA = 0;
  const pace = new Spring1(1, 0.05, 0.8);
  const view = new Spring2(0, 0, 0.04, 0.85);
  let dragTilt = 0, drag: { y: number; from: number } | null = null;
  let focus = -1, last = 0, lastDraw = 0;
  const screen = bodies.map(() => ({ x: 0, y: 0, r: 0 }));
  const ringOf = bodies.reduce((m, b, i) => (b.count > bodies[m].count ? i : m), 0);
  const moonOf = bodies.length > 1 ? 1 : 0;
  let comet: { x: number; y: number; vx: number; vy: number; trail: { x: number; y: number }[] } | null = null;
  let nextComet = 3 + Math.random() * 4;

  // Drag vertically to tilt the whole system; a click without drag picks a planet
  canvas.addEventListener('pointerdown', (e) => { drag = { y: e.clientY, from: dragTilt }; });
  addEventListener('pointermove', (e) => { if (drag) dragTilt = Math.max(-0.35, Math.min(0.3, drag.from + (e.clientY - drag.y) / 400)); });
  addEventListener('pointerup', () => { drag = null; });
  canvas.addEventListener('click', () => { if (focus >= 0) opts.onPick?.(bodies[focus].id); });

  function frame(t: number) {
    const dt = last ? Math.min(0.05, t - last) : 0;
    last = t;
    const p = opts.pointer();
    if (!still) view.step(p.inside ? p.nx : Math.sin(t * 0.2) * 0.3, p.inside ? p.ny * 0.6 + dragTilt : dragTilt);
    const speed = pace.step(focus >= 0 ? 0.08 : 1);
    if (!still) {
      bodies.forEach((b, i) => { angles[i] += b.speed * speed * dt; spins[i] += (0.5 + i * 0.12) * dt; });
      moonA += 1.6 * speed * dt;
    }
    if (!still && t - lastDraw < 1 / 30) return;
    lastDraw = t;

    ci.fill(0); depth.fill(-1e9);
    const cx0 = W / 2, cy0 = H / 2;
    const sinP = Math.max(0.2, Math.min(0.95, 0.6 + view.y * 0.18)), cosP = Math.sqrt(1 - sinP * sinP);
    // Fit: the outermost reach (orbit plus planet, its ring or moon) must stay inside the panel at the
    // steepest tilt the controls allow, so nothing clips whatever the panel size
    const reach = Math.max(...bodies.map((b, i) => b.orbit + b.size * (i === ringOf ? 2.3 : i === moonOf ? 2.7 : 1.3)));
    const reachY = Math.max(...bodies.map((b, i) => b.orbit * 0.84 + b.size * (i === ringOf ? 1.2 : i === moonOf ? 2.7 : 1.3)));
    const unit = Math.min((W / 2 - 8) / reach, (H / 2 - 10) / reachY);
    const sunR = unit * 0.22;
    const shiftX = view.x * 10;

    // Stars: three depths, nearer ones shift more with the pointer
    for (let layer = 0; layer < 3; layer++) {
      const dens = [0.012, 0.006, 0.003][layer], par = (layer + 1) * 6;
      for (let gy = 0; gy < rows; gy++)
        for (let gx = 0; gx < cols; gx++) {
          const h = hash2(gx + layer * 913, gy + layer * 377);
          if (h > dens) continue;
          const tw = 0.5 + 0.5 * Math.sin(t * (1.5 + h * 200) + h * 1e4);
          put(gx + Math.round((view.x * par) / cw), gy, layer === 2 ? (tw > 0.6 ? STAR_BIG : STAR_MID) : tw > 0.5 ? STAR_MID : STAR_DOT, K_STAR + layer, -1e8 + layer);
        }
    }

    // Comet: enters from a random edge, leaves a fading trail
    if (!still) {
      nextComet -= dt;
      if (!comet && nextComet <= 0) {
        const fromLeft = Math.random() < 0.5;
        comet = { x: fromLeft ? -20 : W + 20, y: H * (0.1 + Math.random() * 0.3), vx: (fromLeft ? 1 : -1) * (180 + Math.random() * 120), vy: 40 + Math.random() * 60, trail: [] };
      }
      if (comet) {
        comet.x += comet.vx * dt; comet.y += comet.vy * dt;
        comet.trail.unshift({ x: comet.x, y: comet.y });
        if (comet.trail.length > 46) comet.trail.pop();
        if (comet.x < -200 || comet.x > W + 200 || comet.y > H + 100) { comet = null; nextComet = 7 + Math.random() * 8; }
      }
    }
    if (comet) comet.trail.forEach((q, k) => {
      const v = 1 - k / comet!.trail.length;
      put(Math.floor(q.x / cw), Math.floor(q.y / ch), shadeChar(v * 0.9), K_COMET + Math.min(4, Math.floor(v * 5)), -1e7);
    });

    // Orbits
    bodies.forEach((b) => {
      const R = b.orbit * unit, n = Math.round(R / cw * 3);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const X = Math.cos(a) * R, Z = Math.sin(a) * R;
        if (Z < 0 && k % 3) continue;
        put(Math.floor((cx0 + X + shiftX * (Z / unit)) / cw), Math.floor((cy0 + Z * sinP) / ch), Z > 0 ? 7 : 2, K_PATH + (Z > 0 ? 1 : 0), Z * cosP - 1e5);
      }
    });

    // Bodies in view space
    type Draw = { x: number; y: number; z: number; r: number; b: number; Lx: number; Ly: number; Lz: number; kind: 'sun' | 'planet' | 'moon' };
    const draws: Draw[] = [{ x: cx0, y: cy0, z: 0, r: sunR, b: -1, Lx: 0, Ly: 0, Lz: 1, kind: 'sun' }];
    const light = (X: number, Z: number) => { const lx = -X, ly = -Z * sinP, lz = -Z * cosP, l = Math.hypot(lx, ly, lz) || 1; return [lx / l, ly / l, lz / l + 0.08]; };
    bodies.forEach((b, i) => {
      const R = b.orbit * unit, a = angles[i];
      const X = Math.cos(a) * R, Z = Math.sin(a) * R;
      const r = b.size * unit * (1 + (Z / unit) * 0.14);
      const x = cx0 + X + shiftX * (Z / unit), y = cy0 + Z * sinP, z = Z * cosP;
      const [Lx, Ly, Lz] = light(X, Z);
      draws.push({ x, y, z, r, b: i, Lx, Ly, Lz, kind: 'planet' });
      screen[i] = { x, y, r };
      if (i === moonOf) {
        const mR = r * 2.3, mX = X + Math.cos(moonA) * mR, mZ = Z + Math.sin(moonA) * mR;
        const [mx, my, mz] = light(mX, mZ);
        draws.push({ x: cx0 + mX + shiftX * (mZ / unit), y: cy0 + mZ * sinP, z: mZ * cosP, r: r * 0.28, b: i, Lx: mx, Ly: my, Lz: mz, kind: 'moon' });
      }
    });

    focus = -1;
    if (p.inside && !drag) {
      let best = 1e9;
      screen.forEach((s, i) => { const d = Math.hypot(p.x - s.x, p.y - s.y); if (d < Math.max(s.r * 1.5, 26) && d < best) { best = d; focus = i; } });
    }
    host.dataset.cursor = focus >= 0 ? 'hover' : 'drag';

    for (const d of draws) {
      const reach = d.kind === 'sun' ? 2.4 : d.b === ringOf && d.kind === 'planet' ? 2.3 : 1.05;
      const x0 = Math.max(0, Math.floor((d.x - d.r * reach) / cw)), x1 = Math.min(cols - 1, Math.ceil((d.x + d.r * reach) / cw));
      const y0 = Math.max(0, Math.floor((d.y - d.r * reach) / ch)), y1 = Math.min(rows - 1, Math.ceil((d.y + d.r * reach) / ch));
      for (let gy = y0; gy <= y1; gy++)
        for (let gx = x0; gx <= x1; gx++) {
          const dxp = (gx + 0.5) * cw - d.x, dyp = (gy + 0.5) * ch - d.y;
          const dx = dxp / d.r, dy = dyp / d.r, q = dx * dx + dy * dy;

          if (d.kind === 'sun') {
            if (q < 1) {
              const nz = Math.sqrt(1 - q);
              // Plasma: noise on the sphere surface, drifting; limb darkening toward the edge
              const nwy = -dy * cosP + nz * sinP, nwz = dy * sinP + nz * cosP;
              const plasma = fbm(dx * 2.4 + t * 0.25, nwy * 2.4, nwz * 2.4 - t * 0.18);
              const v = Math.min(1, 0.32 + nz * 0.42 + (plasma - 0.45) * 0.9);
              put(gx, gy, shadeChar(0.35 + v * 0.65), K_SUN + level(v), d.z + nz * d.r);
            } else if (q < 5.2) {
              // Corona: rays by angle, flickering, fading with distance
              const dist = Math.sqrt(q), ang = Math.atan2(dy, dx);
              const ray = Math.pow(noise3(ang * 5 + 10, t * 0.6, 0), 3) * 1.6 + 0.15;
              const v = ray * Math.pow(1 - (dist - 1) / 1.3, 2) * (0.75 + 0.25 * noise3(dist * 6 - t * 3, ang * 3, 1));
              if (v > 0.06 && !still) put(gx, gy, shadeChar(v * 0.55), K_CORONA + level(v), d.z - d.r * 2);
            }
            continue;
          }

          // Ring in the planet's equatorial plane (the orbit plane): intersect the view ray with it
          if (d.kind === 'planet' && d.b === ringOf) {
            const zPlane = (dyp * cosP) / sinP; // view depth of the plane at this pixel, relative to the centre
            const rho = Math.hypot(dxp, dyp / sinP) / d.r;
            if (rho > 1.35 && rho < 2.25) {
              const inFront = q >= 1 || zPlane > Math.sqrt(Math.max(0, 1 - q)) * d.r;
              const bands = 0.55 + 0.45 * Math.sin(rho * 22) * Math.sin(rho * 7.3);
              const gap = rho > 1.78 && rho < 1.86 ? 0.15 : 1;
              const v = (0.25 + 0.6 * bands) * gap;
              if (inFront || zPlane > 0) put(gx, gy, shadeChar(v * 0.7), K_BODY + d.b * LEVELS * 2 + LEVELS + level(v), d.z + zPlane);
            }
          }
          if (q >= 1) continue;
          const nz = Math.sqrt(1 - q);
          const diff = Math.max(0, dx * d.Lx + dy * d.Ly + nz * d.Lz);
          const hx = d.Lx, hy = d.Ly, hz = d.Lz + 1, hl = Math.hypot(hx, hy, hz);
          const spec = Math.pow(Math.max(0, (dx * hx + dy * hy + nz * hz) / hl), 28);
          const rim = Math.pow(1 - nz, 2.4) * 0.5;

          if (d.kind === 'moon') {
            const crater = fbm(dx * 3 + 7, dy * 3, nz * 3) > 0.62 ? 0.7 : 1;
            const v = Math.min(1, (0.08 + diff * 0.9) * crater + rim * 0.5);
            put(gx, gy, shadeChar(0.2 + v * 0.8), K_MOON + level(v), d.z + nz * d.r);
            continue;
          }

          // Surface in body coordinates: undo the view tilt, then spin about the orbit normal
          const wy = -dy * cosP + nz * sinP, wz = dy * sinP + nz * cosP;
          const lon = Math.atan2(dx, wz) + spins[d.b], lat = wy;
          const sx = Math.cos(lon) * Math.sqrt(1 - lat * lat), sz = Math.sin(lon) * Math.sqrt(1 - lat * lat);
          const kind = SURFACES[d.b % SURFACES.length];
          let albedo = 1, band = 0;
          if (kind === 'bands') {
            const turb = fbm(sx * 2, lat * 3, sz * 2) * 1.6;
            const w = Math.sin(lat * 13 + turb * 2.4);
            band = w > 0.2 ? 1 : 0; albedo = 0.78 + 0.22 * w;
          } else if (kind === 'rock') {
            const land = fbm(sx * 1.8 + 3, lat * 1.8, sz * 1.8);
            band = land > 0.52 ? 1 : 0; albedo = band ? 1.05 : 0.72;
            if (Math.abs(lat) > 0.86) { band = 1; albedo = 1.25; }
          } else if (kind === 'storm') {
            const swirl = fbm(sx * 2.6 + Math.sin(lat * 6) * 0.6, lat * 4, sz * 2.6);
            band = swirl > 0.55 ? 1 : 0; albedo = 0.8 + swirl * 0.4;
          } else {
            const cracks = Math.abs(fbm(sx * 3, lat * 3, sz * 3) - 0.5);
            band = cracks < 0.04 ? 0 : 1; albedo = cracks < 0.04 ? 0.6 : 1.1;
          }
          const hot = d.b === focus ? 0.15 : 0;
          const v = Math.min(1, (0.05 + diff * 0.85) * albedo + spec * 0.45 + rim + hot);
          put(gx, gy, shadeChar(0.12 + v * 0.88), K_BODY + d.b * LEVELS * 2 + band * LEVELS + level(v), d.z + nz * d.r);
        }
    }

    draw(cx0, cy0, sunR);
  }

  function draw(cx0: number, cy0: number, sunR: number) {
    const g = ca.begin(canvas);
    const gw = Math.ceil(cw * dpr), gh = Math.ceil(ch * dpr);
    for (let i = 0; i < ci.length; i++) {
      const c = ci[i];
      if (!c) continue;
      const s = glyph(key[i], c);
      if (s < 0) continue;
      g.drawImage(atlas, (s % atlasCols) * gw, Math.floor(s / atlasCols) * gh, gw, gh, Math.round((i % cols) * cw * dpr), Math.round(Math.floor(i / cols) * ch * dpr), gw, gh);
    }

    // Aberration: a constant hint, stronger toward the pointer side and while the view moves
    const amt = still ? 0 : (0.7 + Math.min(3, view.speed * 50)) * dpr;
    ca.composite(ctx, (0.8 + view.x * 0.6) * amt, view.y * 0.4 * amt);

    // Labels as crisp text above the grid
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const lf = Math.max(10, Math.min(12, W / 56));
    ctx.font = `500 ${lf}px "IBM Plex Mono", ui-monospace, monospace`;
    ctx.textBaseline = 'middle';
    bodies.forEach((b, i) => {
      const s = screen[i];
      const text = `${b.name.toUpperCase()} ${String(b.count).padStart(2, '0')}`;
      const tw = ctx.measureText(text).width;
      // Centred above the planet (above its ring or moon), kept inside the panel
      const above = s.r * (i === ringOf ? 1.05 : i === moonOf ? 1.5 : 1.15) + lf * 1.1;
      const lx = Math.max(8, Math.min(W - tw - 8, s.x - tw / 2));
      const ly = Math.max(lf, s.y - above);
      if (i === focus) {
        ctx.fillStyle = rgb(mix(tones[i], [255, 248, 236], 0.2));
        ctx.fillRect(lx - 6, ly - lf * 0.8, tw + 12, lf * 1.6);
        ctx.fillStyle = 'rgb(20,17,14)';
      } else ctx.fillStyle = 'rgba(240,232,218,0.82)';
      ctx.fillText(text, lx, ly);
      // Short tick from the label down toward the planet
      ctx.strokeStyle = i === focus ? rgb(tones[i]) : 'rgba(240,232,218,0.3)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(s.x, ly + lf * 0.7);
      ctx.lineTo(s.x, Math.max(ly + lf * 0.7, s.y - s.r * 1.02));
      ctx.stroke();
    });
    // Count in the sun, dark on bright
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(28,16,8,0.92)';
    ctx.font = `600 ${Math.round(sunR * 0.55)}px "Inter Tight Variable", sans-serif`;
    ctx.fillText(String(total), cx0, cy0 - sunR * 0.1);
    ctx.font = `500 ${Math.max(8, Math.round(sunR * 0.14))}px "IBM Plex Mono", ui-monospace, monospace`;
    ctx.fillText('PROJECTS', cx0, cy0 + sunR * 0.34);
    ctx.textAlign = 'start';
  }

  return { frame, get focus() { return focus; } };
}
