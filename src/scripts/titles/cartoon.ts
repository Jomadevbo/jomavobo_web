import type { TitleMode } from './types';

/**
 * Cartoon wordmark, like a sticker logo: every letter is a 3D block (extruded down and to the right
 * in a deep shade of its own colour), outlined in ink, wrapped in a white sticker border and lit
 * with a top to bottom gradient and a white shine along its top left edge. A soft shadow grounds it,
 * and a few sparkles twinkle around the word.
 *
 * It performs on its own: the letters drop in one by one on load and land with squash and stretch,
 * every few seconds a wave makes them hop in turn (sparks fly where they land), and now and then a
 * glint of light sweeps across the faces. The shadow stays on the ground and shrinks under a jump. Comic (Ben-Day) dots shade the
 * lower part of each letter; their size runs in slow crossing waves, so the halftone keeps moving.
 * The letters bob gently out of step, and the outlines "boil" like hand drawn animation (three
 * slightly different line drawings, swapped at 8 frames per second).
 *
 * Each letter is rendered once per size into sprites (shadow, three outline+fill variants, shine,
 * a mask of the inside for the dots); a frame only draws dots and places sprites.
 */
const INK = '#1d1b24';
const FILLS = ['#ffcf4d', '#ff8a5c', '#7cc4ff', '#8de0a6', '#c89bff', '#ff9ec7', '#ffb347', '#6fd6c8'];

/** Mix a colour toward ink (k > 0) or toward white (k < 0) */
function shade(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16);
  const to = k >= 0 ? 0x1d : 0xff, a = Math.abs(k);
  const f = (v: number) => Math.round(v * (1 - a) + to * a);
  return `rgb(${f((n >> 16) & 255)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
}

type Letter = {
  ch: string; x: number; base: number; w: number; pad: number; sw: number; sh: number;
  ground: number; dotC: HTMLCanvasElement; shadow: HTMLCanvasElement; border: HTMLCanvasElement; bodies: HTMLCanvasElement[]; shine: HTMLCanvasElement; inner: HTMLCanvasElement; dot: string;
};

export const cartoon: TitleMode = (host, heading, { still }) => {
  heading.classList.add('tw-on');
  const canvas = document.createElement('canvas');
  canvas.className = 'tw-canvas';
  host.append(canvas);
  const ctx = canvas.getContext('2d')!;
  const scratch = document.createElement('canvas');
  const sctx = scratch.getContext('2d')!;
  let PAD = 60;
  let dpr = 1, size = 100, letters: Letter[] = [];
  // Per letter motion: height above the ground, vertical speed, squash (positive flattens) and its speed
  type Body = { y: number; vy: number; sq: number; sv: number; drop: number; hop: number };
  let bodies: Body[] = [];
  let lastFrame = -1, lastDots = -1;
  let born = -1, lastT = -1, nextWave = 0, sweepAt = 3;
  // Sparks thrown out sideways on landing
  const sparks: { x: number; y: number; vx: number; vy: number; life: number; r: number }[] = [];
  // Sparkles: four pointed stars around the word, each twinkling on its own clock
  let sparkles: { x: number; y: number; r: number; ph: number; sp: number }[] = [];

  const mk = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.ceil(w * dpr); c.height = Math.ceil(h * dpr); const g = c.getContext('2d')!; g.scale(dpr, dpr); return [c, g] as const; };

  function build() {
    const hb = host.getBoundingClientRect();
    dpr = Math.min(devicePixelRatio || 1, 2);
    // Room around the box for shadows and the descender of the j
    PAD = Math.max(60, Math.round(parseFloat(getComputedStyle(heading).fontSize) * 0.35));
    canvas.width = Math.ceil((hb.width + PAD * 2) * dpr); canvas.height = Math.ceil((hb.height + PAD * 2) * dpr);
    canvas.style.left = canvas.style.top = `${-PAD}px`;
    canvas.style.width = `${hb.width + PAD * 2}px`; canvas.style.height = `${hb.height + PAD * 2}px`;
    const cs = getComputedStyle(heading);
    size = parseFloat(cs.fontSize);
    const font = `${cs.fontWeight} ${size}px ${cs.fontFamily}`;
    // Baseline from a zero height probe
    const probe = document.createElement('span');
    probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
    heading.append(probe);
    const base = probe.getBoundingClientRect().top - hb.top + PAD;
    probe.remove();
    const text = heading.firstChild as Text;
    const range = document.createRange();
    const lw = size * 0.075, pad = Math.ceil(size * 0.14);
    const asc = size * 0.95, desc = size * 0.3;
    letters = [];
    for (let i = 0; i < text.data.length; i++) {
      range.setStart(text, i); range.setEnd(text, i + 1);
      const r = range.getBoundingClientRect();
      const ch = text.data[i];
      const m = document.createElement('canvas').getContext('2d')!;
      m.font = font;
      const gw = m.measureText(ch).width;
      const sw = gw + pad * 2 + size * 0.08, sh = asc + desc + pad * 2 + size * 0.08;
      const ox = pad, oy = pad + asc;
      const fill = FILLS[i % FILLS.length];
      const glyph = (g: CanvasRenderingContext2D, dx = 0, dy = 0) => { g.font = font; g.fillText(ch, ox + dx, oy + dy); };
      // Extrusion: the letter repeated toward the lower right, deep shade, ink outlined
      const DEPTH = 9, ex = size * 0.045, ey = size * 0.06;
      const steps = Array.from({ length: DEPTH }, (_, k) => [ex * (k + 1) / DEPTH, ey * (k + 1) / DEPTH]);
      // Soft shadow on the ground below the block
      const [shadow, sg] = mk(sw, sh);
      sg.filter = `blur(${(size * 0.03).toFixed(1)}px)`;
      sg.fillStyle = 'rgba(40, 32, 50, 0.45)'; sg.font = font;
      sg.lineJoin = 'round'; sg.lineWidth = lw * 3; sg.strokeStyle = 'rgba(40, 32, 50, 0.45)';
      sg.strokeText(ch, ox + ex * 1.6, oy + ey * 1.6); glyph(sg, ex * 1.6, ey * 1.6);
      // White sticker border around the whole block; drawn for all letters before any letter,
      // so the word reads as one sticker
      const [border, bg] = mk(sw, sh);
      bg.lineJoin = 'round'; bg.font = font; bg.strokeStyle = '#fffaf2'; bg.fillStyle = '#fffaf2'; bg.lineWidth = lw * 2.7;
      for (const [dx, dy] of [[0, 0], ...steps]) { bg.strokeText(ch, ox + dx, oy + dy); glyph(bg, dx, dy); }
      // Three boiling variants: outline width and position wobble a little
      const bodies = [0, 1, 2].map((v) => {
        const [c, g] = mk(sw, sh);
        const jx = [0, 0.6, -0.5][v], jy = [0, -0.4, 0.5][v], wk = [1, 1.07, 0.94][v];
        g.lineJoin = 'round'; g.font = font;
        // Ink outline of the block, then the extruded sides from back to front
        g.strokeStyle = INK; g.lineWidth = lw * wk;
        for (const [dx, dy] of steps) g.strokeText(ch, ox + dx + jx, oy + dy + jy);
        for (let k = steps.length - 1; k >= 0; k--) { g.fillStyle = shade(fill, 0.42 + (k / steps.length) * 0.12); glyph(g, steps[k][0], steps[k][1]); }
        // Face: ink outline and a top to bottom gradient
        g.strokeText(ch, ox + jx, oy + jy);
        const grad = g.createLinearGradient(0, oy - asc * 0.85, 0, oy + desc * 0.4);
        grad.addColorStop(0, shade(fill, -0.38)); grad.addColorStop(0.55, fill); grad.addColorStop(1, shade(fill, 0.12));
        g.fillStyle = grad; glyph(g);
        return c;
      });
      // Shine: a band inside the top left edge, white
      const [shine, hg] = mk(sw, sh);
      const o = lw * 0.6, k = size * 0.02;
      hg.fillStyle = '#fff'; glyph(hg, o, o);
      hg.globalCompositeOperation = 'destination-out'; glyph(hg, o + k, o + k);
      hg.globalCompositeOperation = 'destination-in'; glyph(hg);
      // Only the upper part of the letter catches the light
      const fade = hg.createLinearGradient(0, pad, 0, pad + asc * 0.85);
      fade.addColorStop(0, 'rgba(0,0,0,1)'); fade.addColorStop(0.55, 'rgba(0,0,0,0.6)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
      hg.fillStyle = fade; hg.fillRect(0, 0, sw, sh);
      hg.globalCompositeOperation = 'source-over';
      // Inside of the letter (fill minus the outline), where the dots go
      const [inner, ig] = mk(sw, sh);
      ig.fillStyle = '#000'; glyph(ig);
      ig.globalCompositeOperation = 'destination-out'; ig.lineJoin = 'round'; ig.lineWidth = lw; ig.font = font; ig.strokeText(ch, ox, oy);
      letters.push({ ch, ground: base, dotC: mk(sw, sh)[0], x: r.left - hb.left + PAD - pad, base: base - oy, w: gw, pad, sw, sh, shadow, border, bodies, shine, inner, dot: shade(fill, 0.32) });
    }
    // Sparkles sit just outside the letters: above the first and last few, beside the ends
    const first = letters[0], last = letters[letters.length - 1];
    const top = base - size * 0.82, mid = base - size * 0.35;
    sparkles = [
      { x: first.x + first.pad - size * 0.08, y: top + size * 0.05, r: size * 0.07, ph: 0.2, sp: 1.1 },
      { x: letters[2].x + letters[2].sw * 0.6, y: top - size * 0.1, r: size * 0.045, ph: 1.7, sp: 1.4 },
      { x: letters[5].x + letters[5].sw * 0.4, y: top - size * 0.02, r: size * 0.055, ph: 3.1, sp: 0.9 },
      { x: last.x + last.sw - last.pad + size * 0.06, y: mid - size * 0.25, r: size * 0.075, ph: 4.4, sp: 1.2 },
      { x: last.x + last.sw - last.pad + size * 0.12, y: mid + size * 0.05, r: size * 0.04, ph: 5.2, sp: 1.6 }
    ];
    const maxW = Math.max(...letters.map((l) => l.sw)), maxH = Math.max(...letters.map((l) => l.sh));
    // New letter canvases need their dots right away
    lastDots = -1;
    scratch.width = Math.ceil(maxW * dpr); scratch.height = Math.ceil(maxH * dpr);
  }

  /** Rasterises a letter's comic dots into its own canvas (called about 10 times a second) */
  function dots(l: Letter, t: number, lx: number) {
    const sctx = l.dotC.getContext('2d')!;
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.clearRect(0, 0, l.dotC.width, l.dotC.height);
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sctx.fillStyle = l.dot;
    const sp = Math.max(6, size * 0.045);
    const top = l.pad, bottom = l.sh - l.pad;
    sctx.beginPath();
    for (let y = top; y < bottom; y += sp) {
      // Denser toward the bottom of the letter, like shading
      const yn = (y - top) / (bottom - top);
      const tone = Math.max(0, (yn - 0.3) / 0.7);
      if (tone <= 0) continue;
      const row = Math.round(y / sp);
      for (let x = (row % 2) * sp * 0.5; x < l.sw; x += sp) {
        const gx = lx + x;
        const a = Math.sin((gx * 0.9 + y * 0.5) / (size * 0.32) - t * 1.4);
        const b = Math.sin((gx * -0.4 + y) / (size * 0.24) + t * 0.9);
        const wave = still ? 1 : 0.62 + 0.38 * (0.6 * a + 0.4 * b);
        const r = sp * 0.55 * Math.min(1, tone * wave * 1.4);
        if (r < 0.5) continue;
        sctx.moveTo(x + r, y); sctx.arc(x, y, r, 0, Math.PI * 2);
      }
    }
    sctx.fill();
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.globalCompositeOperation = 'destination-in';
    sctx.drawImage(l.inner, 0, 0);
    sctx.globalCompositeOperation = 'source-over';
  }

  /** A band of light across one letter's face, at a position along the whole word (0..1) */
  function sweep(l: Letter, at: number, x0: number, x1: number) {
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.clearRect(0, 0, scratch.width, scratch.height);
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cx = x0 + (x1 - x0) * at - l.x, w = size * 0.35;
    const g = sctx.createLinearGradient(cx - w, 0, cx + w, size * 0.4);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    sctx.fillStyle = g; sctx.fillRect(0, 0, l.sw, l.sh);
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.globalCompositeOperation = 'destination-in';
    sctx.drawImage(l.inner, 0, 0);
    sctx.globalCompositeOperation = 'source-over';
  }

  function step(t: number) {
    if (born < 0) {
      born = t;
      // Letters start above the box and drop in one after another
      bodies = letters.map((_, i) => ({ y: still ? 0 : size * 3, vy: 0, sq: 0, sv: 0, drop: still ? 0 : 0.25 + i * 0.09, hop: -1 }));
      nextWave = t + 5;
    }
    if (still) return;
    const dt = Math.min(0.05, lastT < 0 ? 1 / 60 : t - lastT);
    lastT = t;
    const age = t - born;
    // The wave: each letter hops a little after its neighbour
    if (t > nextWave) { bodies.forEach((b, i) => { b.hop = t + i * 0.085; }); nextWave = t + 6.5 + Math.random() * 2; sweepAt = t + 1.1; }
    const G = size * 14;
    bodies.forEach((b, i) => {
      const l = letters[i];
      if (age < b.drop) return;
      if (b.hop > 0 && t >= b.hop) {
        b.hop = -1;
        b.vy = size * 2.1; b.y = Math.max(b.y, 0.01);
        b.sv -= 9; // stretch on take off
      }
      if (b.y > 0 || b.vy > 0) {
        b.vy -= G * dt;
        b.y += b.vy * dt;
        if (b.y <= 0) {
          // Landing: flatten in proportion to the speed, and throw sparks to both sides
          const impact = Math.min(1.4, -b.vy / (size * 2.2));
          b.sv += impact * 11;
          b.y = 0; b.vy = 0;
          // Only a hard landing (the drop in) throws sparks: one to each side
          if (impact > 1.2) for (const side of [-1, 1]) for (let k = 0; k < 1; k++) {
            sparks.push({ x: l.x + l.sw / 2 + side * l.w * 0.45, y: l.ground, vx: side * size * (0.6 + Math.random() * 0.8), vy: -size * (0.5 + Math.random() * 0.7), life: 1, r: size * (0.02 + Math.random() * 0.02) });
          }
        }
      }
      // Squash spring: quick, slightly bouncy
      const a = -260 * b.sq - 14 * b.sv;
      b.sv += a * dt; b.sq += b.sv * dt;
    });
    for (const sp of sparks) { sp.vy += G * 0.25 * dt; sp.x += sp.vx * dt; sp.y += sp.vy * dt; sp.life -= dt * 1.8; }
    for (let k = sparks.length - 1; k >= 0; k--) if (sparks[k].life <= 0) sparks.splice(k, 1);
  }

  /** Four pointed star with concave sides; stroke > 0 draws it as an ink outline */
  function star(r: number, colour: string, stroke: number) {
    ctx.beginPath();
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      ctx[k ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
      ctx.quadraticCurveTo(0, 0, Math.cos(a + Math.PI / 2) * r, Math.sin(a + Math.PI / 2) * r);
    }
    ctx.closePath();
    if (stroke > 0) { ctx.lineJoin = 'round'; ctx.lineWidth = stroke * 2; ctx.strokeStyle = colour; ctx.stroke(); }
    else { ctx.fillStyle = colour; ctx.fill(); }
  }

  let timer = 0;
  new ResizeObserver(() => { clearTimeout(timer); timer = window.setTimeout(build, 120); }).observe(host);
  build();

  return {
    frame(t) {
      // Animated on twos: 30 frames a second is smooth enough for cartoon motion and halves the work
      if (!still && t - lastFrame < 1 / 31) return;
      lastFrame = t;
      const freshDots = lastDots < 0 || (!still && t - lastDots > 0.1);
      if (freshDots) lastDots = t;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const boil = still ? 0 : Math.floor(t * 8) % 3;
      step(t);
      if (!bodies.length) return;
      const place = (l: Letter, i: number) => {
        const b = bodies[i];
        const bob = still ? 0 : Math.sin(t * 2.2 + i * 0.75) * size * 0.014;
        const rot = still ? 0 : Math.sin(t * 1.7 + i * 1.3) * 0.018 + (b.y > 0 ? Math.sin(i * 2.1) * 0.08 * Math.min(1, b.y / size) : 0);
        // Squash and stretch around the foot of the letter, volume roughly kept
        const sy = 1 - Math.max(-0.35, Math.min(0.4, b.sq)), sx = 1 / Math.sqrt(sy);
        const cx = l.x + l.sw / 2, cy = l.ground;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.translate(cx, cy + bob - b.y); ctx.rotate(rot); ctx.scale(sx, sy); ctx.translate(-cx, -cy);
        return b.y;
      };
      // Shadows first and on the ground: smaller and fainter the higher the letter is
      letters.forEach((l, i) => {
        // The shadow only shows once the letter is close to the ground
        const h = Math.min(1, bodies[i].y / (size * 0.8));
        if (h >= 1) return;
        const k = 1 - h * 0.5, cx = l.x + l.sw / 2, cy = l.ground;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.globalAlpha = (1 - h) * (1 - h);
        ctx.translate(cx, cy); ctx.scale(k, k); ctx.translate(-cx, -cy);
        ctx.drawImage(l.shadow, l.x, l.base, l.sw, l.sh);
        ctx.globalAlpha = 1;
      });
      letters.forEach((l, i) => { place(l, i); ctx.drawImage(l.border, l.x, l.base, l.sw, l.sh); });
      // Sparks from landings, behind the letters: small stars that fly out and fade
      for (const sp of sparks) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.translate(sp.x, sp.y); ctx.rotate(sp.life * 4);
        ctx.globalAlpha = Math.min(1, sp.life * 1.5);
        star(sp.r * 1.2, INK, 1 + size * 0.006);
        star(sp.r, '#ffd84d', 0);
      }
      ctx.globalAlpha = 1;
      letters.forEach((l, i) => {
        if (freshDots) dots(l, t, l.x);
        place(l, i);
        ctx.drawImage(l.bodies[(boil + i) % 3], l.x, l.base, l.sw, l.sh);
        ctx.drawImage(l.dotC, l.x, l.base, l.sw, l.sh);
        ctx.globalAlpha = 0.85;
        ctx.drawImage(l.shine, l.x, l.base, l.sw, l.sh);
        ctx.globalAlpha = 1;
        // Glint sweeping across the word
        const st = (t - sweepAt) / 1.1;
        if (!still && st > 0 && st < 1) {
          const x0 = letters[0].x - size * 0.4, x1 = letters[letters.length - 1].x + letters[letters.length - 1].sw + size * 0.4;
          const e = st * st * (3 - 2 * st);
          sweep(l, e, x0, x1);
          place(l, i);
          ctx.globalAlpha = 0.9;
          ctx.drawImage(scratch, 0, 0, l.sw * dpr, l.sh * dpr, l.x, l.base, l.sw, l.sh);
          ctx.globalAlpha = 1;
        }
      });
      if (!still && t - sweepAt > 1.1 && t > nextWave - 3 && t < nextWave - 2.9) sweepAt = t;

      // Sparkles: grow, flash and vanish, each on its own rhythm
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (const sp of sparkles) {
        const k = still ? 0.8 : Math.max(0, Math.sin(t * sp.sp + sp.ph));
        if (k < 0.02) continue;
        const r = sp.r * (0.4 + 0.6 * k);
        ctx.save();
        ctx.translate(sp.x, sp.y); ctx.rotate(still ? 0 : t * 0.4 + sp.ph);
        star(r, INK, 1 + size * 0.012);
        star(r * 0.92, '#ffd84d', 0);
        ctx.restore();
      }
    }
  };
};
