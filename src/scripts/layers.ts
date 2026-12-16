import { reducedMotion } from './motion';

/**
 * Page sections as stacked layers. Each boundary between two sections has one progress value
 * (0 while the next section is below the fold, 1 once its top reaches the top of the screen) and
 * that value drives both sides:
 *   leaving section: holds back (moves down with the scroll), shrinks a little, rounds and dims,
 *                    as if a new sheet were pushed over it
 *   entering section: arrives as a rounded card with side margins and widens to full bleed
 * Layout stays untouched (only transforms and clip-path), so anchors and scrollIntoView keep working.
 * A fully covered section gets data-covered, which pauses its animation loops (see tickWhileVisible).
 */
export function startLayers(sections: HTMLElement[]) {
  if (sections.length < 2 || reducedMotion()) return;
  const dims = sections.map((s, i) => {
    s.classList.add('layer');
    s.style.zIndex = String(i + 1);
    const d = document.createElement('div');
    d.className = 'layer-dim';
    d.setAttribute('aria-hidden', 'true');
    s.append(d);
    return d;
  });

  // Layout positions, untouched by our own transforms
  const docTop = (el: HTMLElement) => { let y = 0, e: HTMLElement | null = el; while (e) { y += e.offsetTop; e = e.offsetParent as HTMLElement | null; } return y; };

  /**
   * Progress of the boundary below section i. The window starts once section i stands at the top
   * (so a section shorter than the screen is never shrunk while it is being read) and ends where
   * the page can actually scroll to (so the last boundary always completes).
   */
  function boundary(i: number, vh: number, maxScroll: number) {
    const next = sections[i + 1];
    if (!next) return 0;
    const span = Math.min(vh, sections[i].offsetHeight);
    const nextDoc = docTop(next);
    const top = nextDoc - scrollY;
    const end = Math.max(0, nextDoc - maxScroll);
    return clamp((span - top) / Math.max(1, span - end));
  }

  let queued = false;
  function update() {
    queued = false;
    const vh = innerHeight;
    const narrow = innerWidth < 700;
    const maxScroll = document.documentElement.scrollHeight - vh;
    const progress = sections.map((_, i) => boundary(i, vh, maxScroll));
    for (let i = 0; i < sections.length; i++) {
      const s = sections[i];
      // Leaving: the boundary below; entering: the boundary above
      const p = progress[i];
      const q = i > 0 ? progress[i - 1] : 1;
      const e = ease(p);
      const hold = e * vh * 0.55;
      const scale = 1 - e * (narrow ? 0.04 : 0.07);
      s.style.transform = p > 0 ? `translate3d(0, ${hold.toFixed(1)}px, 0) scale(${scale.toFixed(4)})` : '';
      s.style.borderRadius = p > 0 ? `${(e * 28).toFixed(1)}px` : '';
      dims[i].style.opacity = (e * 0.42).toFixed(3);
      if (i > 0) {
        const r = 1 - ease(q);
        const side = r * (narrow ? 3 : 5);
        s.style.clipPath = r > 0.001 ? `inset(0 ${side.toFixed(2)}vw 0 ${side.toFixed(2)}vw round ${(r * 40).toFixed(1)}px ${(r * 40).toFixed(1)}px 0 0)` : '';
      }
      if (p > 0.985) s.dataset.covered = '1'; else delete s.dataset.covered;
    }
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  update();
}

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ease = (t: number) => t * t * (3 - 2 * t);
