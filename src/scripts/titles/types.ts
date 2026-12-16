/** Pointer in coordinates of the title box */
export interface TitlePointer { x: number; y: number; inside: boolean; vx: number; vy: number }

/**
 * A way of drawing the wordmark. Mounted once on the title box and its heading,
 * then called every frame while the hero is on screen.
 */
export type TitleMode = (host: HTMLElement, heading: HTMLElement, opts: { still: boolean }) => {
  frame(t: number, p: TitlePointer): void;
};

/**
 * Glyph boxes of the heading as the browser laid them out, relative to the host.
 * Shared by every canvas mode so tracking and size always match the real text.
 */
let cache: { at: number; heading: HTMLElement; w: number; boxes: ReturnType<typeof measureGlyphs> } | null = null;
export function glyphBoxes(heading: HTMLElement, host: HTMLElement) {
  // Layout only changes on resize; re-measure at most twice a second or when the width changed
  const now = performance.now(), w = host.clientWidth;
  if (cache && cache.heading === heading && cache.w === w && now - cache.at < 500) return cache.boxes;
  cache = { at: now, heading, w, boxes: measureGlyphs(heading, host) };
  return cache.boxes;
}

function measureGlyphs(heading: HTMLElement, host: HTMLElement) {
  const text = heading.firstChild as Text;
  const box = host.getBoundingClientRect();
  const range = document.createRange();
  const out: { ch: string; x: number; y: number; w: number; h: number }[] = [];
  for (let i = 0; i < text.data.length; i++) {
    range.setStart(text, i);
    range.setEnd(text, i + 1);
    const r = range.getBoundingClientRect();
    out.push({ ch: text.data[i], x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height });
  }
  return out;
}

/** Draws the heading's glyphs into a 2D context at their laid out positions */
export function fillHeading(ctx: CanvasRenderingContext2D, heading: HTMLElement, host: HTMLElement, ox = 0, oy = 0) {
  const cs = getComputedStyle(heading);
  const fs = parseFloat(cs.fontSize);
  ctx.font = `${cs.fontWeight} ${fs}px ${cs.fontFamily}`;
  ctx.textBaseline = 'alphabetic';
  const m = ctx.measureText('jomavobo');
  const asc = m.fontBoundingBoxAscent ?? fs * 0.92, desc = m.fontBoundingBoxDescent ?? fs * 0.24;
  for (const g of glyphBoxes(heading, host)) {
    const base = g.y + (g.h - (asc + desc)) / 2 + asc;
    ctx.fillText(g.ch, g.x + ox, base + oy);
  }
}
