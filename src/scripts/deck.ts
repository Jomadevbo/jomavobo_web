import { reducedMotion } from './motion';

/**
 * The page as a presentation. The cards sit on a fixed stage in the middle of the window, and
 * scrolling no longer moves through space: it drives the hand over from one card to the next.
 * The next card opens out of the middle of the window like an iris (a rounded window that grows
 * to the full card) while settling from a slight zoom; the card behind steps back and darkens.
 * The hand over follows the scroll position directly, so it can stop anywhere and every in
 * between state is a clean picture; nothing snaps. A card taller than the window is read by
 * panning through it before the hand over starts.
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
  // Darkens the card that steps back; sits between it and the card that opens over it
  const dim = document.createElement('div');
  dim.className = 'deck-dim';
  dim.setAttribute('aria-hidden', 'true');
  stage.append(dim);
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

  function place(s: HTMLElement, y: number, scale = 1, clip = '') {
    s.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)${scale !== 1 ? ` scale(${scale.toFixed(4)})` : ''}`;
    s.style.clipPath = clip;
  }

  let queued = false;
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
    const e = ease(clamp01(p));
    dim.style.opacity = (e * 0.6).toFixed(3);
    dim.style.zIndex = '2';
    sections.forEach((s, k) => {
      const sg = segs[k];
      // Panning through a tall card: it starts at the top and ends with its bottom in view
      const panY = sg.pan > 0 ? -sg.pan * clamp01((k === i ? inHold : k < i ? 1 : 0) * 1.15 - 0.075) : 0;
      if (k === i) {
        // Steps back: a little smaller, darkened by the layer above it
        place(s, gutter + panY, 1 - e * 0.07);
        s.style.zIndex = '1';
        delete s.dataset.covered;
      } else if (k === i + 1 && p > 0) {
        // Opens as a rounded window from the middle of what will be visible of it
        const w = s.offsetWidth, h = s.offsetHeight, view = Math.min(h, vh - gutter * 2);
        const t = 1 - e, cy = view / 2;
        const clip = t > 0.001
          ? `inset(${(cy * t).toFixed(1)}px ${(w / 2 * t).toFixed(1)}px ${((h - cy) * t).toFixed(1)}px ${(w / 2 * t).toFixed(1)}px round var(--card-r))`
          : '';
        place(s, gutter, 1 + t * 0.08, clip);
        s.style.zIndex = '3';
        delete s.dataset.covered;
      } else if (k === i + 1) {
        // Waiting just below the window, out of sight
        place(s, vh * 1.1);
        s.style.zIndex = '1';
        s.dataset.covered = '1';
      } else {
        place(s, k < i ? -vh * 2.5 : vh * 2.5);
        s.style.zIndex = '1';
        s.dataset.covered = '1';
      }
    });
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };

  addEventListener('scroll', queue, { passive: true });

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
