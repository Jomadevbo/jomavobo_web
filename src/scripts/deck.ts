import { reducedMotion } from './motion';
import type { Lake } from './bits';

/**
 * Page sections as cards that surface from the lake behind the page.
 *
 * A card's depth u (0 dry, 1 deep) follows its distance from the middle of the window: an
 * arriving card rises out of the water, a card scrolled past sinks back. Under water a card is
 * blurred, darker and tinted, with moving caustics over it. It surfaces bottom-last: the top
 * edge breaks through first and the water film drains down the card, with a bright meniscus at
 * the waterline. When it breaks the surface (and when it goes under) ring waves spread on the
 * lake around its outline.
 *
 * The film is a small canvas per card (one cell per 7 css px, scaled up by CSS, which also
 * softens it), only drawn while the card is wet. The stacking order never changes. Layout is
 * untouched (filters and transforms only), so anchors and scrollIntoView keep working.
 */
const CELL = 7;

export function startDeck(sections: HTMLElement[], lake?: Lake) {
  const still = reducedMotion();
  const cards = sections.map((s) => {
    s.classList.add('card');
    const c = document.createElement('canvas');
    c.className = 'card-water';
    c.setAttribute('aria-hidden', 'true');
    s.append(c);
    return { s, c, ctx: c.getContext('2d')!, img: null as ImageData | null, u: 0, wet: false, last: '' };
  });
  if (still) return;

  function film(card: (typeof cards)[number], u: number, t: number) {
    const key = `${u.toFixed(3)}|${Math.floor(t * 20)}`;
    if (key === card.last) return;
    card.last = key;
    const w = Math.max(2, Math.ceil(card.s.offsetWidth / CELL)), h = Math.max(2, Math.ceil(card.s.offsetHeight / CELL));
    if (card.c.width !== w || card.c.height !== h || !card.img) {
      card.c.width = w; card.c.height = h;
      card.img = card.ctx.createImageData(w, h);
    }
    const d = card.img.data;
    const ratio = card.s.offsetHeight / card.s.offsetWidth;
    for (let y = 0; y < h; y++) {
      const yn = y / (h - 1);
      // Wetness of this row: the bottom stays under longest, the top surfaces first
      const lineY = 1 - Math.min(1, u * 1.6) + 0;
      const wave = 0.012 * Math.sin(t * 1.7 + y * 0.03);
      for (let x = 0; x < w; x++) {
        const xn = x / (w - 1);
        // Waterline wobbles a little across the card
        const line = lineY + wave + 0.018 * Math.sin(xn * 9 + t * 2.1) + 0.01 * Math.sin(xn * 23 - t * 3);
        const s = Math.max(0, Math.min(1, (yn - line) / 0.08 + 0.5)) * Math.min(1, u * 1.3 + 0.15);
        const i = (y * w + x) * 4;
        if (s <= 0.002 && Math.abs(yn - line) > 0.03) { d[i + 3] = 0; continue; }
        // Caustics: two crossing wave sets, sharpened
        const cx = xn * 14, cy = yn * 14 * ratio;
        const c1 = Math.sin(cx + Math.sin(cy * 0.8 + t * 0.9) * 1.6 + t * 0.6);
        const c2 = Math.sin(cy * 1.1 + Math.sin(cx * 0.7 - t * 0.8) * 1.6 - t * 0.5);
        const caus = Math.pow(Math.max(0, 1 - Math.abs(c1 + c2) * 0.7), 7) * 0.6;
        // Meniscus: a thin bright line where the water ends
        const men = Math.max(0, 1 - Math.abs(yn - line) / 0.012) * Math.min(1, u * 4);
        const a = s * 0.55;
        d[i] = 12 + caus * 120 * s + men * 220;
        d[i + 1] = 34 + caus * 150 * s + men * 200;
        d[i + 2] = 40 + caus * 140 * s + men * 170;
        d[i + 3] = Math.min(255, (a + caus * 0.18 * s + men * 0.55) * 255);
      }
    }
    card.ctx.putImageData(card.img, 0, 0);
  }

  // Ring waves along the outline of a card that breaks the surface
  function splash(s: HTMLElement, strength: number) {
    if (!lake) return;
    const r = s.getBoundingClientRect();
    const pts = 10;
    for (let k = 0; k < pts; k++) {
      const f = k / (pts - 1);
      lake.ripple(r.left + r.width * f, Math.min(innerHeight + 40, r.bottom), strength * (0.6 + Math.random() * 0.4));
      if (k % 3 === 0) lake.ripple(r.left + r.width * f, Math.max(-40, r.top), strength * 0.5);
    }
    lake.ripple(r.left - 10, r.top + r.height / 2, strength * 0.7);
    lake.ripple(r.right + 10, r.top + r.height / 2, strength * 0.7);
  }

  const docTop = (el: HTMLElement) => { let y = 0, e: HTMLElement | null = el; while (e) { y += e.offsetTop; e = e.offsetParent as HTMLElement | null; } return y; };
  const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
  let queued = false, active = false;

  function update(now: number) {
    queued = false;
    active = false;
    const vh = innerHeight, mid = vh / 2;
    const t = now / 1000;
    cards.forEach((card, i) => {
      const { s, c } = card;
      const h = s.offsetHeight, top = docTop(s) - scrollY;
      const span = Math.min(h, vh) / 2;
      const a = top + span, b = top + h - span;
      const d = mid < a ? (a - mid) / vh : mid > b ? -(mid - b) / vh : 0;
      // Depth: arriving cards rise between 0.75 and 0.1 screens away, passed cards sink from 0.15 on
      const u = d > 0 ? clamp01((d - 0.12) / 0.5) : clamp01((-d - 0.25) / 0.55);
      const eu = u * u * (3 - 2 * u);
      // Breaking the surface (either way) sends rings across the lake
      if ((card.u > 0.12 && u <= 0.12) || (card.u < 0.12 && u >= 0.12)) splash(s, u <= 0.12 ? 1 : 0.6);
      card.u = u;
      s.style.zIndex = String(10 + i);
      s.style.setProperty('--shade', (1 - eu).toFixed(3));
      if (eu > 0.002) {
        s.style.transform = `scale(${(1 - eu * 0.07).toFixed(4)})`;
        s.style.filter = `blur(${(eu * 3).toFixed(2)}px) brightness(${(1 - eu * 0.35).toFixed(3)}) saturate(${(1 - eu * 0.45).toFixed(3)})`;
      } else if (s.style.filter) {
        s.style.transform = '';
        s.style.filter = '';
      }
      // The film stays a moment after surfacing so the meniscus can run off the bottom edge
      const wet = u > 0.001 && Math.abs(d) < 1.5 && top < vh && top + h > 0;
      if (wet) {
        c.style.display = 'block';
        film(card, u, t);
        active = true;
      } else if (card.wet) {
        c.style.display = 'none';
        card.last = '';
      }
      card.wet = wet;
      if (Math.abs(d) > 1.1) s.dataset.covered = '1'; else delete s.dataset.covered;
    });
    // While a card is wet its caustics move, so keep drawing
    if (active) requestAnimationFrame(() => queue());
  }
  function queue() { if (!queued) { queued = true; requestAnimationFrame(update); } }
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  new ResizeObserver(queue).observe(document.body);
  queue();
}
