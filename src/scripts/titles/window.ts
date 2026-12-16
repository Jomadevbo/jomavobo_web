import type { TitleMode } from './types';
import { fillHeading } from './types';

/**
 * The letters are windows cut into the page. Behind them sits a deep space scene (nebula, stars in
 * three depths, a ringed planet) that shifts against the pointer, so it reads as looking through
 * holes. A dark punched edge below and to the right gives the cut its depth.
 */
export const windowTitle: TitleMode = (host, heading, { still }) => {
  const PAD = 40;
  const canvas = document.createElement('canvas');
  canvas.className = 'tw-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);
  const ctx = canvas.getContext('2d')!;
  const mask = document.createElement('canvas');
  const mctx = mask.getContext('2d')!;
  // All glyphs together as one mask; cutting glyph by glyph would intersect them away
  const glyphs = document.createElement('canvas');
  const gctx = glyphs.getContext('2d')!;
  heading.classList.add('tw-on');

  let W = 0, H = 0, dpr = 1;
  const stars: { x: number; y: number; z: number; tw: number }[] = [];
  const fit = () => {
    const r = host.getBoundingClientRect();
    W = r.width + PAD * 2; H = r.height + PAD * 2; dpr = Math.min(devicePixelRatio || 1, 2);
    for (const c of [canvas, mask, glyphs]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    canvas.style.cssText = `left:${-PAD}px;top:${-PAD}px;width:${W}px;height:${H}px`;
    stars.length = 0;
    for (let i = 0; i < Math.round((W * H) / 1400); i++) stars.push({ x: Math.random() * W, y: Math.random() * H, z: Math.random(), tw: Math.random() * 6 });
  };
  new ResizeObserver(fit).observe(host);
  fit();

  let px = 0, py = 0;
  return {
    frame(t, p) {
      // Parallax target: the scene slides against the pointer
      const tx = p.inside ? (p.x / (W - PAD * 2) - 0.5) : Math.sin(t * 0.15) * 0.2;
      const ty = p.inside ? (p.y / (H - PAD * 2) - 0.5) : Math.cos(t * 0.11) * 0.15;
      px += (tx - px) * 0.06; py += (ty - py) * 0.06;

      // Scene, drawn into the mask canvas and then cut to the glyphs
      const m = mctx;
      m.setTransform(dpr, 0, 0, dpr, 0, 0);
      m.globalCompositeOperation = 'source-over';
      m.clearRect(0, 0, W, H);
      const bg = m.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#0c0b1c'); bg.addColorStop(0.5, '#151034'); bg.addColorStop(1, '#071a26');
      m.fillStyle = bg; m.fillRect(0, 0, W, H);
      // Nebula: soft colour masses drifting at mid depth
      const neb = [[0.25, 0.45, '#c9406a'], [0.55, 0.35, '#4c6fe0'], [0.8, 0.6, '#2fae8e'], [0.4, 0.75, '#e7a54b']] as const;
      neb.forEach(([nx, ny, col], i) => {
        const cx = (nx + Math.sin(t * 0.07 + i) * 0.05 - px * 0.12) * W, cy = (ny + Math.cos(t * 0.09 + i) * 0.06 - py * 0.12) * H;
        const g = m.createRadialGradient(cx, cy, 0, cx, cy, W * 0.28);
        g.addColorStop(0, col + 'aa'); g.addColorStop(1, col + '00');
        m.fillStyle = g; m.fillRect(0, 0, W, H);
      });
      // Stars: nearer ones move more with the pointer and twinkle
      for (const s of stars) {
        const sx = ((s.x - px * (20 + s.z * 90)) % W + W) % W, sy = ((s.y - py * (12 + s.z * 50)) % H + H) % H;
        const a = 0.35 + 0.65 * (still ? 1 : 0.5 + 0.5 * Math.sin(t * (1 + s.z * 3) + s.tw));
        m.fillStyle = `rgba(255,246,230,${(a * (0.3 + s.z * 0.7)).toFixed(3)})`;
        const r = 0.5 + s.z * 1.3;
        m.fillRect(sx, sy, r, r);
      }
      // A ringed planet passing slowly, nearest layer
      const pxp = ((0.7 - px * 0.35 + (still ? 0 : t * 0.01)) % 1.4) * W - W * 0.1, pyp = H * (0.55 - py * 0.3);
      const pr = H * 0.32;
      const pg = m.createRadialGradient(pxp - pr * 0.35, pyp - pr * 0.4, pr * 0.1, pxp, pyp, pr);
      pg.addColorStop(0, '#ffd9a8'); pg.addColorStop(0.45, '#d0683a'); pg.addColorStop(1, '#2a0f08');
      m.save();
      m.translate(pxp, pyp); m.rotate(-0.35);
      m.strokeStyle = 'rgba(255,220,180,0.55)'; m.lineWidth = pr * 0.08;
      m.beginPath(); m.ellipse(0, 0, pr * 1.9, pr * 0.42, 0, Math.PI, Math.PI * 2); m.stroke();
      m.restore();
      m.fillStyle = pg; m.beginPath(); m.arc(pxp, pyp, pr, 0, Math.PI * 2); m.fill();
      m.save();
      m.translate(pxp, pyp); m.rotate(-0.35);
      m.beginPath(); m.ellipse(0, 0, pr * 1.9, pr * 0.42, 0, 0, Math.PI); m.stroke();
      m.restore();
      // Cut: keep the scene only inside the letters
      gctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      gctx.clearRect(0, 0, W, H);
      gctx.fillStyle = '#000';
      fillHeading(gctx, heading, host, PAD, PAD);
      m.setTransform(1, 0, 0, 1, 0, 0);
      m.globalCompositeOperation = 'destination-in';
      m.drawImage(glyphs, 0, 0);

      // Final: punched edge first (dark offset copies), then the window, then a thin rim
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const depth = 9;
      for (let k = depth; k >= 1; k--) {
        ctx.fillStyle = `rgba(${18 + k * 2},${16 + k * 2},${30 + k * 3},${(0.9 - k * 0.05).toFixed(2)})`;
        fillHeading(ctx, heading, host, PAD + k * 0.9 + px * k * 0.8, PAD + k * 0.9 + py * k * 0.8);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(mask, 0, 0);
    }
  };
};
