/**
 * Lens-style chromatic aberration for the page: every element gets a red and a blue fringe,
 * pushed outward from the middle of the window. The further an element sits from the middle,
 * the wider the fringe, like colour separation toward the edge of a lens. It depends on position
 * only (scroll and layout), never on pointer speed.
 *
 * Fringes are two CSS drop-shadows, which the GPU draws cheaply; a real per-pixel lens filter
 * (SVG displacement) would run in software on content this large. Text-level elements and media
 * get the effect; containers do not, so nothing is fringed twice. 3D glass bodies are skipped
 * (a filter would flatten them), and so is everything in `skip`.
 */
const PICK = '.g3-face, h1, h2, h3, h4, p, dt, dd, li, .mono, .btn, button, a, label, canvas, img, svg, input, select, textarea';
const MAX = 8;

export function startAberration(roots: HTMLElement[], skip: string) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let els: HTMLElement[] = [];
  function collect() {
    for (const e of els) e.classList.remove('ca');
    const picked = new Set<HTMLElement>();
    for (const root of roots) {
      for (const e of root.querySelectorAll<HTMLElement>(PICK)) {
        if (e.closest(skip)) continue;
        if (e.matches('.g3') || e.querySelector('.g3')) continue;
        // Inside something already picked: the parent's fringe covers it
        let p = e.parentElement, inside = false;
        while (p && p !== root) { if (picked.has(p)) { inside = true; break; } p = p.parentElement; }
        if (!inside) picked.add(e);
      }
    }
    els = [...picked];
  }

  let queued = false;
  function update() {
    queued = false;
    const cx = innerWidth / 2, cy = innerHeight / 2;
    const reach = Math.hypot(cx, cy);
    // Read every box first, then write, so the browser lays out once
    const boxes = els.map((e) => e.getBoundingClientRect());
    boxes.forEach((r, i) => {
      const e = els[i];
      const on = r.width > 0 && r.bottom > -100 && r.top < innerHeight + 100;
      if (!on) { if (e.classList.contains('ca')) e.classList.remove('ca'); return; }
      const dx = r.left + r.width / 2 - cx, dy = r.top + r.height / 2 - cy;
      const d = Math.min(1, Math.hypot(dx, dy) / reach);
      // Grows with distance from the middle, a little faster toward the edge
      const amt = MAX * Math.pow(d, 1.35);
      if (amt < 0.35) { e.classList.remove('ca'); return; }
      const n = Math.hypot(dx, dy) || 1;
      e.classList.add('ca');
      e.style.setProperty('--cax', `${((dx / n) * amt).toFixed(2)}px`);
      e.style.setProperty('--cay', `${((dy / n) * amt).toFixed(2)}px`);
      e.style.setProperty('--caa', (0.38 + d * 0.32).toFixed(3));
    });
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  collect();
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', () => { collect(); queue(); });
  // Panels that open, close or render later change the set of elements
  setInterval(collect, 3000);
  queue();
  // Carousels and decks move elements without scrolling: a slow refresh keeps fringes in place
  setInterval(queue, 250);
}
