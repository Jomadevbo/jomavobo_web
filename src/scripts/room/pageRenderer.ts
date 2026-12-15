/**
 * Draws book pages onto canvases. A page is a list of typed blocks laid out on one
 * editorial grid, so a new page is a new block list, not a new drawing routine.
 */
import { illustrate, type FigureKind } from './illustrations';

export const PAGE_W = 1200;
export const PAGE_H = 2080;

const SANS = '"Inter Tight Variable", "Inter Tight", system-ui, sans-serif';
const MONO = '"IBM Plex Mono", ui-monospace, monospace';
const SERIF = '"Newsreader Variable", Newsreader, Georgia, serif';
const DISPLAY = '"Instrument Serif", "Newsreader Variable", Georgia, serif';
const INK = '#17150f';
const SOFT = '#4a4339';
const MUTED = '#6c6457';
const HAIR = 'rgba(23, 21, 15, 0.14)';
const ACCENT = '#b4532a';

export type Block =
  | { k: 'kicker'; text: string }
  | { k: 'figure'; kind: FigureKind; seed: string; h: number; caption: string }
  | { k: 'display'; text: string }
  | { k: 'lede'; text: string }
  | { k: 'heading'; text: string }
  | { k: 'body'; text: string; dropcap?: boolean; size?: number }
  | { k: 'specs'; items: [string, string][] }
  | { k: 'button'; label: string; href: string }
  | { k: 'releases'; rows: { version: string; meta: string; notes?: string; href?: string }[] }
  | { k: 'stat'; value: string; label: string }
  | { k: 'bars'; items: { label: string; value: number }[] }
  | { k: 'timeline'; items: { date: string; title: string; text?: string }[] }
  | { k: 'note'; text: string }
  | { k: 'space'; h: number }
  | { k: 'rule' };

export interface Hit { x: number; y: number; w: number; h: number; href: string }
export interface PageSpec { blocks: Block[]; head: string; folio: number; side: 'left' | 'right'; accent?: string }

function setSpacing(ctx: CanvasRenderingContext2D, px: number) {
  if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${px}px`;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, firstIndent = 0): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    let limit = width - firstIndent;
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > limit && line) { lines.push(line); line = word; limit = width; }
      else line = test;
    }
    lines.push(line);
  }
  return lines;
}

function paper(ctx: CanvasRenderingContext2D, side: 'left' | 'right') {
  ctx.fillStyle = '#fbf9f4';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  let s = 11;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  ctx.fillStyle = 'rgba(80, 64, 40, 0.028)';
  for (let i = 0; i < 12000; i++) ctx.fillRect(rnd() * PAGE_W, rnd() * PAGE_H, 1.3, 1.3);
  const gx = side === 'left' ? PAGE_W : 0;
  const g = ctx.createLinearGradient(gx, 0, side === 'left' ? PAGE_W - 180 : 180, 0);
  g.addColorStop(0, 'rgba(50, 38, 20, 0.14)');
  g.addColorStop(1, 'rgba(50, 38, 20, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
}

export function renderPage(spec: PageSpec): { canvas: HTMLCanvasElement; hits: Hit[] } {
  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W;
  canvas.height = PAGE_H;
  const ctx = canvas.getContext('2d')!;
  const hits: Hit[] = [];
  const accent = spec.accent ?? ACCENT;
  paper(ctx, spec.side);
  // Lay out on a smaller virtual page and scale up: one place controls the type size of every block
  const S = 1.38;
  const VW = PAGE_W / S, VH = PAGE_H / S;
  ctx.scale(S, S);

  // Editorial grid: wider outer margin, narrower gutter
  const L = spec.side === 'left' ? 96 : 80;
  const R = VW - (spec.side === 'left' ? 80 : 96);
  const W = R - L;
  ctx.textBaseline = 'alphabetic';

  // Running head
  ctx.font = `500 25px ${MONO}`;
  setSpacing(ctx, 3);
  ctx.fillStyle = MUTED;
  const head = spec.head.toUpperCase();
  if (spec.side === 'left') ctx.fillText(head, L, 84);
  else ctx.fillText(head, R - ctx.measureText(head).width, 84);
  setSpacing(ctx, 0);
  ctx.fillStyle = HAIR;
  ctx.fillRect(L, 104, W, 1.5);

  let y = 178;
  for (const b of spec.blocks) {
    switch (b.k) {
      case 'kicker': {
        ctx.font = `500 22px ${MONO}`; setSpacing(ctx, 3);
        ctx.fillStyle = accent; ctx.fillText(b.text.toUpperCase(), L, y);
        setSpacing(ctx, 0);
        y += 56;
        break;
      }
      case 'figure': {
        illustrate(ctx, b.kind, L, y, W, b.h, b.seed, accent);
        y += b.h + 34;
        ctx.font = `500 22px ${MONO}`; setSpacing(ctx, 1.5);
        ctx.fillStyle = MUTED; ctx.fillText(b.caption.toUpperCase(), L, y);
        setSpacing(ctx, 0);
        y += 90;
        break;
      }
      case 'display': {
        let size = 168;
        ctx.font = `400 ${size}px ${DISPLAY}`;
        while (wrap(ctx, b.text, W).length > 2 && size > 90) { size -= 8; ctx.font = `400 ${size}px ${DISPLAY}`; }
        setSpacing(ctx, -size * 0.02);
        ctx.fillStyle = INK;
        for (const l of wrap(ctx, b.text, W)) { y += size * 0.86; ctx.fillText(l, L - 4, y); }
        setSpacing(ctx, 0);
        y += size * 0.36;
        break;
      }
      case 'lede': {
        ctx.font = `italic 400 44px ${SERIF}`;
        ctx.fillStyle = SOFT;
        for (const l of wrap(ctx, b.text, W * 0.92)) { y += 60; ctx.fillText(l, L, y); }
        y += 40;
        break;
      }
      case 'heading': {
        ctx.font = `400 96px ${DISPLAY}`; setSpacing(ctx, -1.5);
        ctx.fillStyle = INK; ctx.fillText(b.text, L - 3, y + 50);
        setSpacing(ctx, 0);
        y += 120;
        ctx.fillStyle = accent; ctx.fillRect(L, y, 56, 3);
        y += 70;
        break;
      }
      case 'body': {
        const size = b.size ?? 35, lh = size * 1.55;
        ctx.fillStyle = INK;
        let text = b.text;
        let indentLines = 0, capW = 0;
        if (b.dropcap && text.length > 1) {
          const cap = text[0];
          text = text.slice(1);
          ctx.font = `400 ${lh * 2.75}px ${DISPLAY}`;
          capW = ctx.measureText(cap).width + 18;
          ctx.fillStyle = accent;
          ctx.fillText(cap, L - 4, y + lh * 2.2);
          ctx.fillStyle = INK;
          indentLines = 3;
        }
        ctx.font = `450 ${size}px ${SERIF}`;
        // Wrap the first lines around the drop cap
        const words = text.split(/\s+/).filter(Boolean);
        let line = '', n = 0;
        const out: [string, number][] = [];
        for (const w of words) {
          const indent = n < indentLines ? capW : 0;
          const test = line ? `${line} ${w}` : w;
          if (ctx.measureText(test).width > W - indent && line) { out.push([line, indent]); n++; line = w; }
          else line = test;
        }
        if (line) out.push([line, n < indentLines ? capW : 0]);
        for (const [l, ind] of out) { y += lh; ctx.fillText(l, L + ind, y); }
        y += Math.max(0, (indentLines - out.length)) * lh + lh * 0.7;
        break;
      }
      case 'specs': {
        for (const [k, v] of b.items) {
          ctx.fillStyle = HAIR; ctx.fillRect(L, y, W, 2);
          ctx.font = `500 23px ${MONO}`; setSpacing(ctx, 2);
          ctx.fillStyle = MUTED; ctx.fillText(k.toUpperCase(), L, y + 54);
          setSpacing(ctx, 0);
          ctx.font = `450 36px ${SERIF}`; ctx.fillStyle = INK;
          const lines = wrap(ctx, v, W * 0.62);
          lines.forEach((l, i) => ctx.fillText(l, L + W * 0.38, y + 58 + i * 46));
          y += 64 + lines.length * 46;
        }
        ctx.fillStyle = HAIR; ctx.fillRect(L, y, W, 2);
        y += 70;
        break;
      }
      case 'button': {
        ctx.font = `500 34px ${SANS}`;
        const w = ctx.measureText(b.label).width + 130, h = 96;
        ctx.fillStyle = INK; ctx.beginPath(); ctx.roundRect(L, y, w, h, 48); ctx.fill();
        ctx.fillStyle = '#f6f1e8'; ctx.fillText(b.label, L + 44, y + 60);
        // Arrow
        ctx.strokeStyle = '#f6f1e8'; ctx.lineWidth = 3; ctx.beginPath();
        ctx.moveTo(L + w - 70, y + h / 2); ctx.lineTo(L + w - 40, y + h / 2);
        ctx.moveTo(L + w - 52, y + h / 2 - 12); ctx.lineTo(L + w - 40, y + h / 2); ctx.lineTo(L + w - 52, y + h / 2 + 12); ctx.stroke();
        hits.push({ x: L * S, y: y * S, w: w * S, h: h * S, href: b.href });
        y += h + 60;
        break;
      }
      case 'releases': {
        for (const r of b.rows) {
          ctx.fillStyle = HAIR; ctx.fillRect(L, y, W, 2);
          ctx.font = `400 84px ${DISPLAY}`; ctx.fillStyle = INK; ctx.fillText(r.version, L - 2, y + 96);
          ctx.font = `500 23px ${MONO}`; setSpacing(ctx, 2); ctx.fillStyle = MUTED; ctx.fillText(r.meta.toUpperCase(), L, y + 140);
          setSpacing(ctx, 0);
          let extra = 0;
          if (r.notes) {
            ctx.font = `italic 400 32px ${SERIF}`; ctx.fillStyle = SOFT;
            const lines = wrap(ctx, r.notes, W * 0.66);
            lines.forEach((l, i) => ctx.fillText(l, L, y + 196 + i * 44));
            extra = lines.length * 44 + 20;
          }
          if (r.href) {
            ctx.font = `500 30px ${SANS}`;
            const w = ctx.measureText('Download').width + 72, h = 80, bx = R - w, by = y + 40;
            ctx.fillStyle = INK; ctx.beginPath(); ctx.roundRect(bx, by, w, h, 40); ctx.fill();
            ctx.fillStyle = '#f6f1e8'; ctx.fillText('Download', bx + 36, by + 51);
            hits.push({ x: bx * S, y: by * S, w: w * S, h: h * S, href: r.href });
          } else {
            ctx.font = `500 19px ${MONO}`; setSpacing(ctx, 2); ctx.fillStyle = MUTED;
            const t = 'FILE PENDING'; ctx.fillText(t, R - ctx.measureText(t).width, y + 90);
            setSpacing(ctx, 0);
          }
          y += 180 + extra;
        }
        ctx.fillStyle = HAIR; ctx.fillRect(L, y, W, 2);
        y += 60;
        break;
      }
      case 'stat': {
        ctx.font = `400 300px ${DISPLAY}`; setSpacing(ctx, -6);
        ctx.fillStyle = INK; ctx.fillText(b.value, L - 10, y + 230);
        setSpacing(ctx, 0);
        ctx.font = `500 23px ${MONO}`; setSpacing(ctx, 2); ctx.fillStyle = MUTED;
        ctx.fillText(b.label.toUpperCase(), L, y + 290);
        setSpacing(ctx, 0);
        y += 380;
        break;
      }
      case 'bars': {
        const h = 420, n = Math.max(1, b.items.length);
        const max = Math.max(1, ...b.items.map((i) => i.value));
        const step = Math.min(150, W / n), bw = Math.min(46, step * 0.4);
        // Grid lines with values
        ctx.font = `400 18px ${MONO}`;
        for (let i = 0; i <= 4; i++) {
          const gy = y + h - (h - 40) * (i / 4);
          ctx.fillStyle = i === 0 ? 'rgba(23,21,15,0.4)' : HAIR;
          ctx.fillRect(L, gy, W, i === 0 ? 2 : 1);
          ctx.fillStyle = MUTED;
          ctx.fillText(String(Math.round((max * i) / 4)), R - 40, gy - 10);
        }
        b.items.forEach((it, i) => {
          const x = L + i * step + 10;
          const bh = Math.max(4, (it.value / max) * (h - 40));
          ctx.fillStyle = i === b.items.length - 1 ? accent : 'rgba(23,21,15,0.22)';
          ctx.fillRect(x, y + h - bh, bw, bh);
          ctx.fillStyle = MUTED; ctx.font = `400 18px ${MONO}`;
          ctx.fillText(it.label, x, y + h + 40);
        });
        y += h + 100;
        break;
      }
      case 'timeline': {
        const col = L + 210;
        for (const it of b.items) {
          ctx.font = `500 22px ${MONO}`; setSpacing(ctx, 1); ctx.fillStyle = MUTED;
          ctx.fillText(it.date, L, y + 34);
          setSpacing(ctx, 0);
          ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(col - 36, y + 26, 7, 0, Math.PI * 2); ctx.fill();
          ctx.font = `400 44px ${DISPLAY}`; ctx.fillStyle = INK;
          const tl = wrap(ctx, it.title, R - col);
          tl.forEach((l, i) => ctx.fillText(l, col, y + 40 + i * 52));
          let yy = y + 40 + (tl.length - 1) * 52;
          if (it.text) {
            ctx.font = `400 30px ${SERIF}`; ctx.fillStyle = SOFT;
            for (const l of wrap(ctx, it.text, R - col)) { yy += 44; ctx.fillText(l, col, yy); }
          }
          const next = yy + 74;
          ctx.fillStyle = HAIR; ctx.fillRect(col - 37, y + 44, 2, next - y - 50);
          y = next;
        }
        y += 20;
        break;
      }
      case 'note': {
        ctx.font = `500 22px ${MONO}`; setSpacing(ctx, 1); ctx.fillStyle = MUTED;
        for (const l of wrap(ctx, b.text, W)) { ctx.fillText(l, L, y); y += 32; }
        setSpacing(ctx, 0);
        y += 30;
        break;
      }
      case 'space': y += b.h; break;
      case 'rule': ctx.fillStyle = HAIR; ctx.fillRect(L, y, W, 2); y += 50; break;
    }
  }

  // Folio
  ctx.font = `italic 400 30px ${SERIF}`;
  ctx.fillStyle = MUTED;
  const f = String(spec.folio);
  ctx.fillText(f, VW / 2 - ctx.measureText(f).width / 2, VH - 64);
  return { canvas, hits };
}

export type SpineStyle = 'band' | 'patch' | 'cap';

/**
 * Spine of a white book: dark lettering plus one small mark of color.
 * The band position is shared with the covers so the stripe wraps around the book.
 */
export function renderSpine(title: string, version: string, accent: string, style: SpineStyle, band: { y: number; h: number }, tPx: number, hPx: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = tPx; c.height = hPx;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f6f4f0'; ctx.fillRect(0, 0, tPx, hPx);
  // Rounded spine shading: light falls from the left
  const g = ctx.createLinearGradient(0, 0, tPx, 0);
  g.addColorStop(0, 'rgba(255,255,255,0.5)'); g.addColorStop(0.4, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(70,55,35,0.08)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, tPx, hPx);

  ctx.fillStyle = accent;
  let textTop = hPx * 0.08, textBottom = hPx * 0.86;
  if (style === 'band' || style === 'cap') {
    ctx.fillRect(0, band.y * hPx, tPx, band.h * hPx);
    textTop = (band.y + band.h) * hPx + tPx * 0.4;
  } else {
    const s = tPx * 0.42;
    ctx.fillRect((tPx - s) / 2, hPx * 0.9 - s, s, s);
    textBottom = hPx * 0.9 - s - tPx * 0.4;
    ctx.fillStyle = 'rgba(26,24,20,0.5)'; ctx.fillRect(tPx * 0.25, hPx * 0.06, tPx * 0.5, 2);
  }

  ctx.save();
  ctx.translate(tPx / 2, (textTop + textBottom) / 2);
  ctx.rotate(-Math.PI / 2);
  let size = Math.min(tPx * 0.36, 56);
  ctx.font = `500 ${size}px ${SANS}`;
  while (ctx.measureText(title).width > (textBottom - textTop) * 0.92 && size > 12) { size -= 2; ctx.font = `500 ${size}px ${SANS}`; }
  ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(title, 0, 0);
  ctx.restore();
  if (version && style !== 'patch') {
    ctx.font = `400 ${Math.max(12, tPx * 0.17)}px ${MONO}`;
    ctx.textAlign = 'center'; ctx.fillStyle = MUTED;
    ctx.fillText(version, tPx / 2, hPx * 0.95);
  }
  return c;
}

/** Small engraved label for the shelf edge. */
export function renderLabel(text: string, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.font = `500 ${h * 0.5}px ${MONO}`;
  ctx.fillStyle = 'rgba(40, 34, 26, 0.55)';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.toUpperCase(), h * 0.4, h / 2);
  return c;
}
