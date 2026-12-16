import { reducedMotion } from './motion';

/**
 * Page sections as a vertical carousel of rounded cards. The card in focus (the one under the
 * middle of the screen) is full size; its neighbours shrink and dim. The stacking order never
 * changes: a later card always lies on top of an earlier one, and only the card that was scrolled
 * past tucks in under its successor. With a fixed order nothing swaps layers mid transition. A card taller than the screen stays in focus for as long as
 * any part of its body fills the middle, so it never shrinks while being read.
 * Layout stays untouched (transforms only), so anchors and scrollIntoView keep working.
 */
export function startDeck(sections: HTMLElement[]) {
  const still = reducedMotion();
  const dims = sections.map((s) => {
    s.classList.add('card');
    const d = document.createElement('div');
    d.className = 'card-dim';
    d.setAttribute('aria-hidden', 'true');
    s.append(d);
    return d;
  });
  if (still) return;

  const docTop = (el: HTMLElement) => { let y = 0, e: HTMLElement | null = el; while (e) { y += e.offsetTop; e = e.offsetParent as HTMLElement | null; } return y; };
  const ease = (t: number) => t * t * (3 - 2 * t);

  let queued = false;
  function update() {
    queued = false;
    const vh = innerHeight, mid = vh / 2;
    const narrow = innerWidth < 700;
    sections.forEach((s, i) => {
      const h = s.offsetHeight, top = docTop(s) - scrollY;
      // The band in which this card counts as centred
      const span = Math.min(h, vh) / 2;
      const a = top + span, b = top + h - span;
      // Signed distance in screens: positive while the card is below the middle, negative above
      const d = mid < a ? (a - mid) / vh : mid > b ? -(mid - b) / vh : 0;
      const e = ease(Math.min(1, Math.abs(d) * 1.25));
      const scale = 1 - e * (narrow ? 0.06 : 0.11);
      // Only a card above the focus slides down, under the card that follows it
      const pull = d < 0 ? e * vh * (narrow ? 0.03 : 0.07) : 0;
      s.style.transform = e > 0.001 ? `translate3d(0, ${pull.toFixed(1)}px, 0) scale(${scale.toFixed(4)})` : '';
      s.style.zIndex = String(10 + i);
      dims[i].style.opacity = (e * 0.34).toFixed(3);
      // Well out of focus and mostly off screen: pause its animation loops
      if (Math.abs(d) > 1.1) s.dataset.covered = '1'; else delete s.dataset.covered;
    });
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  new ResizeObserver(queue).observe(document.body);
  update();
}
