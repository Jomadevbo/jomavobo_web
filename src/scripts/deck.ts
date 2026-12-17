import { reducedMotion } from './motion';

/**
 * The page as a presentation. The cards sit on a fixed stage in the middle of the window, and
 * scrolling no longer moves through space: it drives the hand over from one card to the next.
 * The card on stage steps back (fades, shrinks a little, drifts up), then the next one is
 * presented (rises a little, grows to full size, fades in). When the scrolling stops between two
 * cards, it settles on the nearer one. A card taller than the window is read by panning through it
 * before the hand over starts.
 *
 * The document keeps a normal scroll length (main is as tall as the whole show), so the scrollbar,
 * keys and touch work as usual. Links to #ids and scrollIntoView on anything inside a card are
 * redirected to "show that card". Cards that are not on stage are moved out of the window, so
 * lazy loaders and paused animations behave as before (the next card waits just below the window,
 * which lets the shelf start loading while the card before it is shown).
 */
type Seg = { start: number; hold: number; pan: number };

export function startDeck(sections: HTMLElement[]) {
  const main = sections[0].parentElement as HTMLElement;
  const stage = document.createElement('div');
  stage.className = 'deck-stage';
  main.prepend(stage);
  for (const s of sections) { s.classList.add('card'); stage.append(s); }
  const still = reducedMotion();

  let segs: Seg[] = [];
  let trans = 0, gutter = 16, mainTop = 0;
  const ease = (t: number) => t * t * (3 - 2 * t);
  const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

  function layout() {
    const vh = innerHeight;
    gutter = Math.max(10, Math.min(40, innerWidth * 0.02));
    trans = vh * (still ? 0.4 : 0.85);
    let y = 0;
    segs = sections.map((s) => {
      const pan = Math.max(0, s.offsetHeight - (vh - gutter * 2));
      const seg = { start: y, hold: vh * 0.25 + pan, pan };
      y += seg.hold + trans;
      return seg;
    });
    const total = y - trans + vh;
    main.style.height = `${Math.ceil(total)}px`;
    let e: HTMLElement | null = main; mainTop = 0;
    while (e) { mainTop += e.offsetTop; e = e.offsetParent as HTMLElement | null; }
  }

  /** Scroll offset where card i is shown at the top of its hold */
  const startOf = (i: number) => mainTop + segs[i].start;

  function place(s: HTMLElement, y: number, scale = 1, opacity = 1) {
    s.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)${scale !== 1 ? ` scale(${scale.toFixed(4)})` : ''}`;
    s.style.opacity = opacity >= 0.999 ? '' : opacity.toFixed(3);
    s.style.visibility = opacity <= 0.001 ? 'hidden' : '';
  }

  let queued = false;
  let state = { i: 0, p: 0 };
  function update() {
    queued = false;
    const vh = innerHeight;
    const y = scrollY - mainTop;
    // Which card holds the stage, and how far into the hand over to the next one
    let i = 0, inHold = 0, p = 0;
    for (let k = 0; k < segs.length; k++) {
      const sg = segs[k];
      if (y < sg.start + sg.hold || k === segs.length - 1) { i = k; inHold = clamp01((y - sg.start) / Math.max(1, sg.hold)); p = 0; break; }
      if (y < sg.start + sg.hold + trans) { i = k; inHold = 1; p = (y - sg.start - sg.hold) / trans; break; }
    }
    state = { i, p };
    sections.forEach((s, k) => {
      const sg = segs[k];
      // Panning through a tall card: it starts at the top and ends with its bottom in view
      const panY = sg.pan > 0 ? -sg.pan * clamp01((k === i ? inHold : k < i ? 1 : 0) * 1.15 - 0.075) : 0;
      if (k === i) {
        const e = ease(clamp01(p / 0.5));
        place(s, gutter + panY - e * vh * 0.05, 1 - e * 0.06, 1 - e);
        s.style.zIndex = '2';
        delete s.dataset.covered;
      } else if (k === i + 1) {
        const q = ease(clamp01((p - 0.45) / 0.55));
        if (q > 0) {
          place(s, gutter + (1 - q) * vh * 0.07, 0.95 + q * 0.05, q);
          delete s.dataset.covered;
        } else {
          // Waiting just below the window, out of sight
          place(s, vh * 1.1, 1, 1);
          s.dataset.covered = '1';
        }
        s.style.zIndex = '3';
      } else {
        place(s, k < i ? -vh * 2.5 : vh * 2.5, 1, 1);
        s.style.zIndex = '1';
        s.dataset.covered = '1';
      }
    });
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };

  // Settle on the nearer card when the scrolling stops mid hand over
  let idle = 0, settling = false;
  // ?nosnap turns settling off (for checking single frames of a hand over)
  const snap = !new URLSearchParams(location.search).has('nosnap');
  addEventListener('scroll', () => {
    queue();
    clearTimeout(idle);
    if (settling || !snap) return;
    idle = window.setTimeout(() => {
      const { i, p } = state;
      if (p <= 0.001 || p >= 0.999 || i >= segs.length - 1) return;
      const target = p < 0.5 ? startOf(i) + segs[i].hold : startOf(i + 1);
      settling = true;
      scrollTo({ top: target, behavior: still ? 'auto' : 'smooth' });
      setTimeout(() => { settling = false; }, 700);
    }, 160);
  }, { passive: true });

  /** Show the card that contains this element */
  function go(el: Element, smooth = true) {
    const k = sections.findIndex((s) => s.contains(el));
    if (k < 0) return false;
    scrollTo({ top: startOf(k), behavior: smooth && !still ? 'smooth' : 'auto' });
    return true;
  }
  // Links to ids inside the cards
  document.addEventListener('click', (e) => {
    const a = (e.target as Element).closest?.('a[href^="#"]') as HTMLAnchorElement | null;
    if (!a) return;
    const id = decodeURIComponent(a.getAttribute('href')!.slice(1));
    const el = id && document.getElementById(id);
    if (el && go(el)) { e.preventDefault(); history.replaceState(null, '', `#${id}`); }
  });
  // scrollIntoView inside a card means: present that card
  const native = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (this: Element, arg?: boolean | ScrollIntoViewOptions) {
    if (stage.contains(this)) { go(this, typeof arg === 'object' ? arg.behavior !== 'auto' : true); return; }
    native.call(this, arg as ScrollIntoViewOptions);
  };

  addEventListener('resize', () => { layout(); queue(); });
  new ResizeObserver(() => { layout(); queue(); }).observe(stage);
  layout();
  update();
  if (location.hash) {
    const el = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (el) requestAnimationFrame(() => go(el, false));
  }
}
