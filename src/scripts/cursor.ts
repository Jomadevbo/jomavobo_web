import { onTick, Spring1, Spring2, reducedMotion } from './motion';
import { settings } from './settings';

/**
 * Site wide cursor: a precise dot plus a ring with four ticks, like a measuring reticle.
 * Areas opt into states with attributes, no per component code needed:
 *   data-cursor="field"  ring grows to --cursor-size and turns dashed (a force field)
 *   data-cursor="drag"   ring widens with side arrows
 *   data-cursor="hover"  same as hovering a link, for things like 3D objects under the pointer
 *   data-cursor-label    short text shown next to the ring
 * Links, buttons and tabs get the hover state automatically. Text fields keep the native cursor.
 * Only on devices with a fine pointer; touch screens never see it.
 */
const INTERACTIVE = 'a, button, [role="tab"], [role="radio"], label, select, summary';
const NATIVE = 'input, textarea, [contenteditable="true"]';

export function startCursor() {
  if (!matchMedia('(pointer: fine)').matches) return;
  const still = reducedMotion();

  const el = document.createElement('div');
  el.className = 'cur';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<span class="cur-ring"><i></i><i></i><i></i><i></i><b class="cur-arrow l"></b><b class="cur-arrow r"></b></span><span class="cur-dot"></span><span class="cur-label mono"></span>';
  document.body.append(el);
  // The Cursor setting switches between this and the system pointer at any time
  let enabled = true;
  settings.sub((s) => {
    enabled = s.cursor === 'custom';
    document.documentElement.classList.toggle('has-cur', enabled);
    el.hidden = !enabled;
  });
  const ring = el.querySelector<HTMLElement>('.cur-ring')!;
  const dot = el.querySelector<HTMLElement>('.cur-dot')!;
  const label = el.querySelector<HTMLElement>('.cur-label')!;

  let x = -100, y = -100, visible = false, down = false;
  let mode = '', hover = false, native = false, fieldSize = 0;
  const lag = new Spring2(-100, -100, 0.22, 0.62);
  const size = new Spring1(30, 0.16, 0.66);
  const spin = new Spring1(0, 0.1, 0.7);
  const show = new Spring1(0, 0.2, 0.7);
  const squash = new Spring1(0, 0.25, 0.55);

  function inspect(target: EventTarget | null) {
    const t = target instanceof Element ? target : null;
    native = !!t?.closest(NATIVE);
    const zone = t?.closest<HTMLElement>('[data-cursor]');
    mode = zone?.dataset.cursor ?? '';
    hover = (!!t?.closest(INTERACTIVE) || mode === 'hover') && !native;
    fieldSize = zone ? parseFloat(getComputedStyle(zone).getPropertyValue('--cursor-size')) || 0 : 0;
    const text = t?.closest<HTMLElement>('[data-cursor-label]')?.dataset.cursorLabel ?? '';
    if (label.textContent !== text) label.textContent = text;
    el.dataset.mode = hover ? 'hover' : mode;
  }

  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    x = e.clientX; y = e.clientY;
    if (!visible) { lag.x = x; lag.y = y; }
    visible = true;
    inspect(e.target);
  }, { passive: true });
  // Content scrolls under a resting mouse, so the target changes without a move
  addEventListener('scroll', () => { if (visible) inspect(document.elementFromPoint(x, y)); }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { visible = false; });
  addEventListener('pointerdown', () => { down = true; });
  addEventListener('pointerup', () => { down = false; });
  addEventListener('blur', () => { visible = false; });

  onTick(() => {
    const on = visible && !native && enabled;
    const o = show.step(on ? 1 : 0);
    if (o < 0.002 && !on) { el.style.opacity = '0'; return; }
    if (still) { lag.x = x; lag.y = y; } else lag.step(x, y);
    // The ring stretches along its direction of travel, the dot stays exact
    const sp = still ? 0 : Math.min(lag.speed / 90, 0.22);
    const ang = Math.atan2(lag.vy, lag.vx);
    const target = mode === 'field' && fieldSize && !hover ? fieldSize : hover ? 54 : mode === 'drag' ? 64 : 30;
    const s = size.step(target);
    const p = squash.step(down ? 1 : 0);
    const r = spin.step(hover ? 45 : 0);
    el.style.opacity = o.toFixed(3);
    dot.style.transform = `translate(${x}px, ${y}px) scale(${hover ? 0.5 : 1 - p * 0.3})`;
    ring.style.width = ring.style.height = `${s.toFixed(1)}px`;
    ring.style.setProperty('--half', `${(s / 2).toFixed(1)}px`);
    ring.style.transform = `translate(${lag.x.toFixed(1)}px, ${lag.y.toFixed(1)}px) translate(-50%, -50%) rotate(${ang}rad) scale(${(1 + sp) * (1 - p * 0.18)}, ${(1 - sp * 0.5) * (1 - p * 0.18)}) rotate(${-ang + r * Math.PI / 180}rad)`;
    label.style.transform = `translate(${(lag.x + s / 2 + 10).toFixed(1)}px, ${(lag.y - 7).toFixed(1)}px)`;
  });
}
