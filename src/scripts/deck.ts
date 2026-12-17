import { reducedMotion } from './motion';

/**
 * Page sections as cards that rise out of the data field behind the page, along the depth axis.
 *
 * A card's depth u (0 at the surface, 1 deep) follows its distance from the middle of the window.
 * Deep down a card is small, drawn in toward the middle of the window, soft and veiled by the
 * data in front of it: a dark tint and a scatter of 0s and 1s that thickens with depth. As it
 * rises the veil thins out and the card grows to full size and sharpness. A card scrolled past
 * sinks back the same way. The deeper card always lies behind the shallower one.
 *
 * The veil is one canvas per card, drawn only while the card is below the surface. Layout is
 * untouched (transforms and filters only), so anchors and scrollIntoView keep working.
 */
const CELL = 14;
const BG = [16, 14, 11];

export function startDeck(sections: HTMLElement[]) {
  const still = reducedMotion();
  const cards = sections.map((s, i) => {
    s.classList.add('card');
    const c = document.createElement('canvas');
    c.className = 'card-veil';
    c.setAttribute('aria-hidden', 'true');
    s.append(c);
    return { s, c, ctx: c.getContext('2d')!, seed: i * 31 + 7, last: '', shown: false, grain: null as Float32Array | null, gw: 0, gh: 0 };
  });
  if (still) return;

  const dpr = Math.min(devicePixelRatio || 1, 1.5);
  const AW = CELL + 8;
  const atlas = document.createElement('canvas');
  function buildAtlas() {
    atlas.width = Math.ceil(AW * 2 * dpr); atlas.height = Math.ceil(AW * dpr);
    const g = atlas.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, AW * 2, AW);
    g.font = `500 ${CELL - 3}px "IBM Plex Mono", ui-monospace, monospace`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = '#ffcf9a'; g.shadowBlur = 4; g.fillStyle = 'rgb(242, 230, 210)';
    ['0', '1'].forEach((ch, k) => g.fillText(ch, k * AW + AW / 2, AW / 2));
  }
  buildAtlas();
  document.fonts?.ready.then(buildAtlas);

  function veil(card: (typeof cards)[number], u: number, t: number) {
    const key = `${u.toFixed(3)}|${Math.floor(t * 8)}`;
    if (key === card.last) return;
    card.last = key;
    const w = card.s.offsetWidth, h = card.s.offsetHeight;
    const cols = Math.ceil(w / CELL), rows = Math.ceil(h / CELL);
    if (card.c.width !== Math.ceil(w * dpr) || card.c.height !== Math.ceil(h * dpr)) {
      card.c.width = Math.ceil(w * dpr); card.c.height = Math.ceil(h * dpr);
    }
    if (!card.grain || card.gw !== cols || card.gh !== rows) {
      card.grain = new Float32Array(cols * rows);
      for (let i = 0; i < card.grain.length; i++) card.grain[i] = Math.random();
      card.gw = cols; card.gh = rows;
    }
    const { ctx } = card;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    // The water of data in front of the card: darker with depth
    ctx.fillStyle = `rgba(${BG[0]}, ${BG[1]}, ${BG[2]}, ${(u * 0.82).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
    // Digits in front: denser and brighter the deeper the card, a slow flicker
    const sw = AW * dpr, density = u * 0.55;
    const g = card.grain;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c, k = g[i];
      if (k > density) continue;
      const bit = (k * 97 + Math.floor(t * 1.5 + k * 11)) % 2 < 1 ? 0 : 1;
      ctx.globalAlpha = Math.min(0.75, (0.12 + (density - k) * 1.6) * u);
      ctx.drawImage(atlas, bit * sw, 0, sw, sw, c * CELL - 4, r * CELL - 4, AW, AW);
    }
    ctx.globalAlpha = 1;
  }

  const docTop = (el: HTMLElement) => { let y = 0, e: HTMLElement | null = el; while (e) { y += e.offsetTop; e = e.offsetParent as HTMLElement | null; } return y; };
  const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
  let queued = false;

  function update(now: number) {
    queued = false;
    let active = false;
    const vh = innerHeight, mid = vh / 2;
    const t = now / 1000;
    cards.forEach((card) => {
      const { s, c } = card;
      const h = s.offsetHeight, top = docTop(s) - scrollY;
      const span = Math.min(h, vh) / 2;
      const a = top + span, b = top + h - span;
      const d = mid < a ? (a - mid) / vh : mid > b ? -(mid - b) / vh : 0;
      // Arriving cards rise from 0.9 screens away to the surface at 0.05; passed cards sink from 0.1
      const u = d > 0 ? clamp01((d - 0.05) / 0.85) : clamp01((-d - 0.1) / 0.8);
      const eu = u * u * (3 - 2 * u);
      // Deep cards are drawn toward the middle of the window, so they recede into the screen
      // instead of just sliding off its edge
      const centre = top + h / 2;
      const pull = (mid - centre) * eu * 0.55;
      s.style.zIndex = String(100 - Math.round(u * 80));
      s.style.setProperty('--shade', (1 - eu).toFixed(3));
      if (eu > 0.002) {
        s.style.transform = `translate3d(0, ${pull.toFixed(1)}px, 0) scale(${(1 - eu * 0.42).toFixed(4)})`;
        s.style.filter = `blur(${(eu * 2.6).toFixed(2)}px)`;
      } else if (s.style.transform) {
        s.style.transform = '';
        s.style.filter = '';
      }
      // Fully sunk cards sit hidden behind the one in focus: no veil needed there
      const deep = u > 0.004 && u < 0.985 && top + h > -vh && top < vh * 2;
      if (deep) {
        c.style.display = 'block';
        veil(card, eu, t);
        active = true;
      } else if (card.shown) {
        c.style.display = 'none';
        card.last = '';
      }
      card.shown = deep;
      if (u > 0.97) s.dataset.covered = '1'; else delete s.dataset.covered;
    });
    // Veils flicker slowly while visible
    if (active) setTimeout(queue, 120);
  }
  function queue() { if (!queued) { queued = true; requestAnimationFrame(update); } }
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  new ResizeObserver(queue).observe(document.body);
  queue();
}
