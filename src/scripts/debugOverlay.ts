/**
 * Faint debug graphics behind the layer carousel, in the style of a game's developer view:
 * a measured grid, the carousel's orbit with a degree scale, a bracket and readout per card,
 * the spin vector, a pointer crosshair with coordinates and an info block with live values.
 * Everything shown is real state, nothing is decoration. Redraws only when that state changes.
 */
export interface DebugCard { name: string; el: HTMLElement; rel: number; z: number }
export interface DebugState {
  spin: number; target: number; vel: number; step: number;
  cards: DebugCard[]; stack: HTMLElement;
  pointer: { x: number; y: number; inside: boolean };
}

export function debugOverlay(section: HTMLElement) {
  const canvas = document.createElement('canvas');
  canvas.className = 'dbg';
  canvas.setAttribute('aria-hidden', 'true');
  section.prepend(canvas);
  const ctx = canvas.getContext('2d')!;
  let W = 0, H = 0, dpr = 1, last = '';
  let frames = 0, fpsT = 0, fps = 60;

  const fit = () => {
    W = section.clientWidth; H = section.clientHeight; dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    last = '';
  };
  new ResizeObserver(fit).observe(section);
  fit();

  const INK = 'rgba(26, 24, 20, ';
  const mono = (px: number) => `500 ${px}px "IBM Plex Mono", ui-monospace, monospace`;

  return function draw(st: DebugState, t: number) {
    frames++;
    if (!fpsT) fpsT = t;
    if (t - fpsT > 0.5) { fps = Math.round(frames / (t - fpsT)); frames = 0; fpsT = t; }
    const sig = `${st.spin.toFixed(3)}|${st.pointer.inside ? `${Math.round(st.pointer.x)},${Math.round(st.pointer.y)}` : '-'}|${W}x${H}|${fps}`;
    if (sig === last) return;
    last = sig;

    const accent = getComputedStyle(document.documentElement).getPropertyValue('--cat-deep').trim() || '#9a4219';
    const base = section.getBoundingClientRect();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.lineWidth = 1;

    // Grid: minor every 32 px, major every 128 px with coordinates on the edges
    for (let x = 0; x <= W; x += 32) {
      ctx.strokeStyle = INK + (x % 128 === 0 ? '0.07)' : '0.035)');
      ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); ctx.stroke();
    }
    for (let y = 0; y <= H; y += 32) {
      ctx.strokeStyle = INK + (y % 128 === 0 ? '0.07)' : '0.035)');
      ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); ctx.stroke();
    }
    ctx.font = mono(9);
    ctx.fillStyle = INK + '0.28)';
    for (let x = 128; x < W; x += 128) ctx.fillText(String(x), x + 3, H - 8);
    for (let y = 128; y < H; y += 128) ctx.fillText(String(y), 6, y - 3);

    // Carousel orbit: the cylinder the cards sit on, seen from the front, with a degree scale
    const sr = st.stack.getBoundingClientRect();
    const cx = sr.left - base.left + sr.width / 2;
    const cy = sr.top - base.top + sr.height * 0.92;
    const rx = sr.width * 0.62, ry = sr.height * 0.09;
    ctx.strokeStyle = INK + '0.22)';
    ctx.setLineDash([4, 5]);
    ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = mono(9);
    for (let deg = -180; deg < 180; deg += 15) {
      const a = (deg * Math.PI) / 180;
      const px = cx + Math.sin(a) * rx, py = cy + Math.cos(a) * ry;
      const major = deg % st.step === 0 || deg % 45 === 0;
      ctx.strokeStyle = INK + (major ? '0.35)' : '0.18)');
      ctx.beginPath(); ctx.moveTo(px, py - (major ? 5 : 3)); ctx.lineTo(px, py + (major ? 5 : 3)); ctx.stroke();
      if (deg % 45 === 0 && Math.cos(a) > -0.2) { ctx.fillStyle = INK + '0.32)'; ctx.fillText(`${deg}°`, px + 3, py + 14); }
    }

    // Per card: corner brackets, anchor, readout, and its place on the orbit
    ctx.font = mono(9.5);
    st.cards.forEach((c) => {
      if (Math.abs(c.rel) > 1.6) return;
      const r = c.el.getBoundingClientRect();
      const x0 = r.left - base.left, y0 = r.top - base.top, x1 = x0 + r.width, y1 = y0 + r.height;
      const front = Math.abs(c.rel) < 0.02;
      ctx.strokeStyle = front ? accent : INK + '0.3)';
      const L = 10;
      ctx.beginPath();
      ctx.moveTo(x0, y0 + L); ctx.lineTo(x0, y0); ctx.lineTo(x0 + L, y0);
      ctx.moveTo(x1 - L, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y0 + L);
      ctx.moveTo(x1, y1 - L); ctx.lineTo(x1, y1); ctx.lineTo(x1 - L, y1);
      ctx.moveTo(x0 + L, y1); ctx.lineTo(x0, y1); ctx.lineTo(x0, y1 - L);
      ctx.stroke();
      const ax = (x0 + x1) / 2, ay = y1 + 14;
      ctx.beginPath(); ctx.moveTo(ax - 4, ay); ctx.lineTo(ax + 4, ay); ctx.moveTo(ax, ay - 4); ctx.lineTo(ax, ay + 4); ctx.stroke();
      // Leader down to the card's angle on the orbit
      const a = c.rel * st.step * (Math.PI / 180);
      const ox = cx + Math.sin(a) * rx, oy = cy + Math.cos(a) * ry;
      ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.moveTo(ax, ay + 4); ctx.lineTo(ox, oy); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = front ? accent : INK + '0.45)';
      ctx.beginPath(); ctx.arc(ox, oy, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillText(`${c.name.toUpperCase()}  θ ${(c.rel * st.step).toFixed(1)}°  z ${c.z.toFixed(0)}`, x0, y0 - 7);
    });

    // Spin vector at the front of the orbit
    if (Math.abs(st.vel) > 0.0005) {
      const len = Math.max(-120, Math.min(120, -st.vel * 2400));
      ctx.strokeStyle = accent;
      ctx.beginPath(); ctx.moveTo(cx, cy + ry); ctx.lineTo(cx + len, cy + ry);
      const hd = Math.sign(len) * 6;
      ctx.moveTo(cx + len, cy + ry); ctx.lineTo(cx + len - hd, cy + ry - 4);
      ctx.moveTo(cx + len, cy + ry); ctx.lineTo(cx + len - hd, cy + ry + 4);
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.fillText(`ω ${st.vel.toFixed(4)}`, cx + len + Math.sign(len) * 8 - (len < 0 ? 52 : 0), cy + ry + 3);
    }

    // Info block, bottom left of the stack
    const lines = [
      'CAROUSEL',
      `spin    ${st.spin.toFixed(3)} -> ${st.target}`,
      `omega   ${st.vel.toFixed(4)}`,
      `cards   ${st.cards.length}   step ${st.step}°`,
      `pointer ${st.pointer.inside ? `${Math.round(st.pointer.x)}, ${Math.round(st.pointer.y)}` : 'none'}`,
      `fps     ${fps}`
    ];
    const ix = sr.left - base.left - 4, iy = sr.bottom - base.top + 34;
    ctx.font = mono(9.5);
    lines.forEach((l, k) => { ctx.fillStyle = k === 0 ? accent : INK + '0.42)'; ctx.fillText(l, ix, iy + k * 13); });

    // Pointer crosshair across the section with its coordinates
    if (st.pointer.inside) {
      const px = st.pointer.x + (sr.left - base.left), py = st.pointer.y + (sr.top - base.top);
      ctx.strokeStyle = INK + '0.12)';
      ctx.setLineDash([3, 4]);
      ctx.beginPath(); ctx.moveTo(px + 0.5, 0); ctx.lineTo(px + 0.5, H); ctx.moveTo(0, py + 0.5); ctx.lineTo(W, py + 0.5); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = INK + '0.4)';
      ctx.fillText(`${Math.round(px)}, ${Math.round(py)}`, px + 8, py - 8);
    }
  };
}
