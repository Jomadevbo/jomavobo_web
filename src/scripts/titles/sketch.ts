/**
 * Construction sketch around the wordmark, like a type designer's drawing: metric guide lines
 * (ascender, x-height, baseline, descender) running past the word with their labels, faint
 * side bearings between the letters, construction circles in the round bowls, an angle on the
 * diagonal of the v, an overall width dimension and registration marks at the corners.
 *
 * Measured from the real layout (character boxes from a Range, the baseline from a probe,
 * heights from the font metrics), so it sits exactly on the letters at every size. It draws itself
 * in once (each stroke grows in turn) and then stays still; it only redraws on resize.
 */
const INK = 'rgba(36, 34, 46, ';
const MONO = '"IBM Plex Mono", ui-monospace, monospace';

type Line = { kind: 'line'; x0: number; y0: number; x1: number; y1: number; dash?: number[]; a: number; at: number };
type Arc = { kind: 'arc'; cx: number; cy: number; r: number; a0: number; a1: number; dash?: number[]; a: number; at: number };
type Label = { kind: 'label'; x: number; y: number; text: string; align: CanvasTextAlign; a: number; at: number };
type Prim = Line | Arc | Label;

export function sketch(box: HTMLElement, word: HTMLElement) {
  const canvas = document.createElement('canvas');
  canvas.className = 'sketch';
  canvas.setAttribute('aria-hidden', 'true');
  box.prepend(canvas);
  const ctx = canvas.getContext('2d')!;
  let prims: Prim[] = [];
  let W = 0, H = 0, dpr = 1, born = -1, done = false;

  function measure() {
    const bb = box.getBoundingClientRect();
    W = bb.width; H = bb.height; dpr = Math.min(devicePixelRatio || 1, 2);
    // Extend the canvas past the box so guide lines can run out to the sides
    const OUT = 80;
    canvas.width = Math.round((W + OUT * 2) * dpr); canvas.height = Math.round((H + OUT * 2) * dpr);
    canvas.style.left = canvas.style.top = `${-OUT}px`;
    canvas.style.width = `${W + OUT * 2}px`; canvas.style.height = `${H + OUT * 2}px`;
    const ox = bb.left - OUT, oy = bb.top - OUT;

    const text = word.firstChild as Text | null;
    if (!text || !text.data) return;
    const range = document.createRange();
    const chars: DOMRect[] = [];
    for (let i = 0; i < text.data.length; i++) { range.setStart(text, i); range.setEnd(text, i + 1); chars.push(range.getBoundingClientRect()); }
    // Baseline: a zero height inline box sits on it
    const probe = document.createElement('span');
    probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
    word.append(probe);
    const base = probe.getBoundingClientRect().top - oy;
    probe.remove();
    const cs = getComputedStyle(word);
    const size = parseFloat(cs.fontSize);
    const m = document.createElement('canvas').getContext('2d')!;
    m.font = `${cs.fontWeight} ${size}px ${cs.fontFamily}`;
    const xh = m.measureText('x').actualBoundingBoxAscent;
    const asc = m.measureText('b').actualBoundingBoxAscent;
    const desc = m.measureText('j').actualBoundingBoxDescent;
    const L = chars[0].left - ox, R = chars[chars.length - 1].right - ox;

    prims = [];
    let at = 0;
    const step = (d: number) => (at += d);
    const fine = 0.16, mid = 0.3;
    // Metric guides, running out past the word on both sides
    const guides: [number, string, number[] | undefined, number][] = [
      [base - asc, 'ASC', [6, 6], fine],
      [base - xh, `X ${(xh / size).toFixed(2)}`, [2, 5], mid],
      [base, 'BASE', undefined, mid],
      [base + desc, 'DESC', [6, 6], fine]
    ];
    for (const [y, label, dash, a] of guides) {
      prims.push({ kind: 'line', x0: L - 64, y0: y, x1: R + 64, y1: y, dash, a, at: step(0.12) });
      prims.push({ kind: 'label', x: R + 64, y: y - 4, text: label, align: 'right', a: a + 0.25, at: at + 0.3 });
    }
    // Side bearings: faint verticals between letters
    chars.forEach((c, i) => {
      const x = c.left - ox;
      prims.push({ kind: 'line', x0: x, y0: base - asc - 18, x1: x, y1: base + desc + 18, dash: [1, 4], a: 0.12, at: step(0.04) });
      if (i === chars.length - 1) prims.push({ kind: 'line', x0: c.right - ox, y0: base - asc - 18, x1: c.right - ox, y1: base + desc + 18, dash: [1, 4], a: 0.12, at: at });
    });
    // Construction circles in the round bowls, with a centre cross
    const txt = text.data;
    let firstO = true;
    for (let i = 0; i < txt.length; i++) {
      if (!'obap'.includes(txt[i])) continue;
      const c = chars[i];
      const w = c.width;
      // The bowl sits on the right for b and p, on the left for a, centred for o
      const cx = c.left - ox + w * (txt[i] === 'o' ? 0.5 : txt[i] === 'a' ? 0.44 : 0.56);
      const cy = base - xh / 2, r = Math.min(xh / 2, w * 0.47) * 1.04;
      prims.push({ kind: 'arc', cx, cy, r, a0: -Math.PI / 2, a1: Math.PI * 1.5, dash: txt[i] === 'o' ? undefined : [3, 4], a: 0.28, at: step(0.18) });
      prims.push({ kind: 'line', x0: cx - 7, y0: cy, x1: cx + 7, y1: cy, a: 0.35, at: at + 0.2 });
      prims.push({ kind: 'line', x0: cx, y0: cy - 7, x1: cx, y1: cy + 7, a: 0.35, at: at + 0.2 });
      if (txt[i] === 'o' && firstO) {
        firstO = false;
        prims.push({ kind: 'line', x0: cx - r, y0: cy, x1: cx + r, y1: cy, dash: [2, 3], a: 0.3, at: at + 0.35 });
        prims.push({ kind: 'label', x: cx, y: cy - 8, text: `Ø ${(r * 2 / size).toFixed(2)}`, align: 'center', a: 0.5, at: at + 0.5 });
      }
    }
    // Angle on the first diagonal of the v
    const vi = txt.indexOf('v');
    if (vi >= 0) {
      const c = chars[vi];
      const x0 = c.left - ox + c.width * 0.08, x1 = c.left - ox + c.width * 0.5;
      const ang = Math.atan2(xh, x1 - x0);
      prims.push({ kind: 'line', x0: x1, y0: base, x1: x1 - Math.cos(ang) * xh * 1.35, y1: base - Math.sin(ang) * xh * 1.35, dash: [4, 4], a: 0.3, at: step(0.2) });
      prims.push({ kind: 'line', x0: x1, y0: base, x1: x1 + xh * 0.9, y1: base, a: 0.3, at: at });
      prims.push({ kind: 'arc', cx: x1, cy: base, r: xh * 0.55, a0: Math.PI + ang, a1: Math.PI * 2, a: 0.4, at: at + 0.2 });
      prims.push({ kind: 'label', x: x1 + xh * 0.6, y: base - xh * 0.18, text: `${Math.round(90 - (ang * 180) / Math.PI)}°`, align: 'left', a: 0.55, at: at + 0.45 });
    }
    // Overall width above the word, with end ticks
    const dy = base - asc - 34;
    prims.push({ kind: 'line', x0: L, y0: dy, x1: R, y1: dy, a: 0.35, at: step(0.25) });
    for (const x of [L, R]) prims.push({ kind: 'line', x0: x, y0: dy - 7, x1: x, y1: dy + 7, a: 0.45, at: at });
    prims.push({ kind: 'label', x: (L + R) / 2, y: dy - 9, text: `W ${((R - L) / size).toFixed(2)} EM`, align: 'center', a: 0.55, at: at + 0.3 });
    // Height dimension at the right end: baseline to x-height
    const hx = R + 30;
    prims.push({ kind: 'line', x0: hx, y0: base, x1: hx, y1: base - xh, a: 0.35, at: step(0.15) });
    for (const y of [base, base - xh]) prims.push({ kind: 'line', x0: hx - 6, y0: y, x1: hx + 6, y1: y, a: 0.45, at: at });
    // Registration marks at the corners of the word's box
    for (const [x, y] of [[L - 20, base - asc - 20], [R + 20, base - asc - 20], [L - 20, base + desc + 20], [R + 20, base + desc + 20]]) {
      prims.push({ kind: 'line', x0: x - 8, y0: y, x1: x + 8, y1: y, a: 0.4, at: step(0.05) });
      prims.push({ kind: 'line', x0: x, y0: y - 8, x1: x, y1: y + 8, a: 0.4, at: at });
    }
    done = false;
  }

  function draw(t: number) {
    if (born < 0) born = t;
    const age = t - born - 0.6;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineWidth = 1;
    ctx.font = `500 10px ${MONO}`;
    ctx.textBaseline = 'alphabetic';
    let all = true;
    for (const p of prims) {
      // Each stroke grows in over 0.7 s, in order
      const k = Math.min(1, Math.max(0, (age - p.at) / 0.7));
      if (k < 1) all = false;
      if (k <= 0) continue;
      const e = 1 - Math.pow(1 - k, 3);
      if (p.kind === 'label') {
        ctx.fillStyle = `${INK}${(p.a * e).toFixed(3)})`;
        ctx.textAlign = p.align;
        ctx.fillText(p.text, p.x, p.y);
        continue;
      }
      ctx.strokeStyle = `${INK}${p.a})`;
      ctx.setLineDash(p.dash ?? []);
      ctx.beginPath();
      if (p.kind === 'line') { ctx.moveTo(p.x0, p.y0); ctx.lineTo(p.x0 + (p.x1 - p.x0) * e, p.y0 + (p.y1 - p.y0) * e); }
      else ctx.arc(p.cx, p.cy, p.r, p.a0, p.a0 + (p.a1 - p.a0) * e);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    done = all;
  }

  let timer = 0;
  new ResizeObserver(() => { clearTimeout(timer); timer = window.setTimeout(() => { measure(); born = born < 0 ? -1 : born; done = false; }, 120); }).observe(box);
  measure();
  return {
    /** Call every frame; it only draws while strokes are still growing or after a resize */
    frame(t: number) { if (!done) draw(t); }
  };
}
