/**
 * Draws book pages onto canvases. A page is a list of typed blocks laid out on one
 * editorial grid, so a new page is a new block list, not a new drawing routine.
 */
import { illustrate, type FigureKind } from './illustrations';

export const PAGE_W = 1200;
export const PAGE_H = 2080;

const SANS = '"Inter Tight Variable", "Inter Tight", system-ui, sans-serif';
const MONO = '"IBM Plex Mono", ui-monospace, monospace';
// Pages use the site's own type and palette (Inter Tight, Plex Mono, cream), with a darker ink
// than on screen: the page is seen lit and at an angle, so it needs the extra contrast
const SERIF = SANS;
const DISPLAY = SANS;
const INK = '#12100c';
const SOFT = '#36302a';
const MUTED = '#5a5246';
const HAIR = 'rgba(18, 16, 12, 0.2)';
const ACCENT = '#a8471f';

/** Accent dark enough to read on cream: light colours are pulled down, very dark ones use the house accent */
function inkAccent(hex: string | undefined): string {
  if (!hex) return ACCENT;
  const n = parseInt(hex.slice(1), 16);
  let rr = (n >> 16) & 255, gg = (n >> 8) & 255, bb = n & 255;
  const lum = (0.2126 * rr + 0.7152 * gg + 0.0722 * bb) / 255;
  if (lum < 0.12 || Math.max(rr, gg, bb) - Math.min(rr, gg, bb) < 24) return ACCENT;
  const k = lum > 0.42 ? 0.42 / lum : 1;
  rr = Math.round(rr * k); gg = Math.round(gg * k); bb = Math.round(bb * k);
  return `rgb(${rr},${gg},${bb})`;
}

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
  ctx.fillStyle = '#f5f0e6';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  let s = 11;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  ctx.fillStyle = 'rgba(80, 64, 40, 0.028)';
  for (let i = 0; i < 6000; i++) ctx.fillRect(rnd() * PAGE_W, rnd() * PAGE_H, 1.3, 1.3);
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
  const accent = inkAccent(spec.accent);
  paper(ctx, spec.side);
  // Lay out on a smaller virtual page and scale up: one place controls the type size of every block
  const S = 1.56;
  const VW = PAGE_W / S, VH = PAGE_H / S;
  ctx.scale(S, S);

  // Editorial grid: wider outer margin, narrower gutter
  const L = spec.side === 'left' ? 96 : 80;
  const R = VW - (spec.side === 'left' ? 80 : 96);
  const W = R - L;
  ctx.textBaseline = 'alphabetic';

  // Running head
  ctx.font = `600 24px ${MONO}`;
  setSpacing(ctx, 2.5);
  ctx.fillStyle = MUTED;
  const head = spec.head.toUpperCase();
  if (spec.side === 'left') ctx.fillText(head, L, 84);
  else ctx.fillText(head, R - ctx.measureText(head).width, 84);
  setSpacing(ctx, 0);
  ctx.fillStyle = HAIR;
  ctx.fillRect(L, 104, W, 1.5);

  let y = 170;
  // Nothing is drawn below this line, long text ends in an ellipsis instead of running off
  const floor = VH - 130;
  for (const b of spec.blocks) {
    switch (b.k) {
      case 'kicker': {
        ctx.font = `600 23px ${MONO}`; setSpacing(ctx, 3);
        ctx.fillStyle = accent; ctx.fillText(b.text.toUpperCase(), L, y);
        setSpacing(ctx, 0);
        y += 56;
        break;
      }
      case 'figure': {
        illustrate(ctx, b.kind, L, y, W, b.h, b.seed, accent);
        y += b.h + 34;
        ctx.font = `600 23px ${MONO}`; setSpacing(ctx, 1.5);
        ctx.fillStyle = MUTED; ctx.fillText(b.caption.toUpperCase(), L, y);
        setSpacing(ctx, 0);
        y += 90;
        break;
      }
      case 'display': {
        let size = 120;
        ctx.font = `700 ${size}px ${DISPLAY}`;
        while (wrap(ctx, b.text, W).length > 2 && size > 64) { size -= 6; ctx.font = `700 ${size}px ${DISPLAY}`; }
        setSpacing(ctx, -size * 0.035);
        ctx.fillStyle = INK;
        for (const l of wrap(ctx, b.text, W)) { y += size * 0.95; ctx.fillText(l, L - 4, y); }
        setSpacing(ctx, 0);
        y += size * 0.45;
        ctx.fillStyle = accent; ctx.fillRect(L, y - size * 0.15, 64, 5);
        y += 30;
        break;
      }
      case 'lede': {
        ctx.font = `500 38px ${SANS}`;
        ctx.fillStyle = SOFT;
        for (const l of wrap(ctx, b.text, W)) { if (y + 54 > floor) break; y += 54; ctx.fillText(l, L, y); }
        y += 40;
        break;
      }
      case 'heading': {
        ctx.font = `700 76px ${DISPLAY}`; setSpacing(ctx, -2.5);
        ctx.fillStyle = INK; ctx.fillText(b.text, L - 3, y + 50);
        setSpacing(ctx, 0);
        y += 92;
        ctx.fillStyle = accent; ctx.fillRect(L, y, 64, 5);
        y += 72;
        break;
      }
      case 'body': {
        const size = b.size ?? 33, lh = size * 1.5;
        ctx.fillStyle = INK;
        let text = b.text;
        let indentLines = 0, capW = 0;
        if (b.dropcap && text.length > 1) {
          const cap = text[0];
          text = text.slice(1);
          ctx.font = `700 ${lh * 2.6}px ${DISPLAY}`;
          capW = ctx.measureText(cap).width + 18;
          ctx.fillStyle = accent;
          ctx.fillText(cap, L - 4, y + lh * 2.2);
          ctx.fillStyle = INK;
          indentLines = 3;
        }
        ctx.font = `450 ${size}px ${SANS}`;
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
        // Cut to what fits above the floor, last line ends in an ellipsis
        const fit = Math.max(1, Math.floor((floor - y) / lh));
        if (out.length > fit) { out.length = fit; out[fit - 1][0] = out[fit - 1][0].replace(/[\s,.;:]*\S*$/, '') + ' ...'; }
        for (const [l, ind] of out) { y += lh; ctx.fillText(l, L + ind, y); }
        y += Math.max(0, (indentLines - out.length)) * lh + lh * 0.7;
        break;
      }
      case 'specs': {
        for (const [k, v] of b.items) {
          ctx.fillStyle = HAIR; ctx.fillRect(L, y, W, 2);
          ctx.font = `600 23px ${MONO}`; setSpacing(ctx, 2);
          ctx.fillStyle = MUTED; ctx.fillText(k.toUpperCase(), L, y + 54);
          setSpacing(ctx, 0);
          ctx.font = `550 32px ${SANS}`; ctx.fillStyle = INK;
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
          ctx.font = `700 64px ${DISPLAY}`; ctx.fillStyle = INK; ctx.fillText(r.version, L - 2, y + 90);
          ctx.font = `600 23px ${MONO}`; setSpacing(ctx, 2); ctx.fillStyle = MUTED; ctx.fillText(r.meta.toUpperCase(), L, y + 140);
          setSpacing(ctx, 0);
          let extra = 0;
          if (r.notes) {
            ctx.font = `450 30px ${SANS}`; ctx.fillStyle = SOFT;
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
        ctx.font = `700 260px ${DISPLAY}`; setSpacing(ctx, -12);
        ctx.fillStyle = INK; ctx.fillText(b.value, L - 10, y + 230);
        setSpacing(ctx, 0);
        ctx.font = `600 23px ${MONO}`; setSpacing(ctx, 2); ctx.fillStyle = MUTED;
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
        ctx.font = `500 20px ${MONO}`;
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
          ctx.fillStyle = MUTED; ctx.font = `500 20px ${MONO}`;
          ctx.fillText(it.label, x, y + h + 40);
        });
        y += h + 100;
        break;
      }
      case 'timeline': {
        const col = L + 210;
        for (const it of b.items) {
          ctx.font = `600 23px ${MONO}`; setSpacing(ctx, 1); ctx.fillStyle = MUTED;
          ctx.fillText(it.date, L, y + 34);
          setSpacing(ctx, 0);
          ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(col - 36, y + 26, 7, 0, Math.PI * 2); ctx.fill();
          if (y + 60 > floor) break;
          ctx.font = `600 36px ${DISPLAY}`; ctx.fillStyle = INK;
          const tl = wrap(ctx, it.title, R - col);
          tl.forEach((l, i) => ctx.fillText(l, col, y + 40 + i * 52));
          let yy = y + 40 + (tl.length - 1) * 52;
          if (it.text) {
            ctx.font = `450 28px ${SANS}`; ctx.fillStyle = SOFT;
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
        ctx.font = `600 23px ${MONO}`; setSpacing(ctx, 1); ctx.fillStyle = MUTED;
        for (const l of wrap(ctx, b.text, W)) { ctx.fillText(l, L, y); y += 32; }
        setSpacing(ctx, 0);
        y += 30;
        break;
      }
      case 'space': y += b.h; break;
      case 'rule': ctx.fillStyle = HAIR; ctx.fillRect(L, y, W, 2); y += 50; break;
    }
  }

  return { canvas, hits };
}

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
