import { Spring1, Spring2, reducedMotion, trackPointer } from './motion';

/**
 * Shared 3D glass. Turns an element into a slab with real thickness: a stack of edge layers behind
 * the face, a soft shadow that drifts away as the slab lifts, a glare that follows the pointer and a
 * dispersion rim that lights up on hover. Every glass panel on the site goes through this, so a
 * change in feel lands everywhere at once.
 *
 * Markup: <el class="g3"><div class="g3-face glass">content</div></el>
 * The outer element is the 3D body (never give it backdrop-filter, that would flatten it).
 */
export interface GlassOptions {
  /** Thickness in px */
  depth?: number;
  /** Tilt toward the pointer on hover, in degrees */
  tilt?: number;
  /** Lift toward the viewer on hover, in px */
  lift?: number;
  /** Upward travel on hover, in px, so a panel in a stack clears the ones in front */
  rise?: number;
}

export interface Glass {
  /** Call once per frame. base: extra transform in front (parallax), bx/by: ambient tilt in degrees */
  update(base?: string, bx?: number, by?: number): void;
  readonly hover: boolean;
  /** Push the panel back while another one has the focus */
  recede(on: boolean): void;
}

const still = reducedMotion();

export function glass3d(el: HTMLElement, { depth = 14, tilt = 9, lift = 34, rise = 0 }: GlassOptions = {}): Glass {
  el.classList.add('g3');
  const face = el.querySelector<HTMLElement>('.g3-face')!;
  const layers = Math.max(3, Math.round(depth / 2.2));
  const body = document.createElement('span');
  body.className = 'g3-body';
  body.setAttribute('aria-hidden', 'true');
  body.innerHTML = '<span class="g3-shadow"></span>' +
    Array.from({ length: layers }, (_, i) => `<span class="g3-layer" style="--z:${(-((i + 1) / layers) * depth).toFixed(1)}px;--t:${((i + 1) / layers).toFixed(2)}"></span>`).join('');
  el.prepend(body);
  const fx = document.createElement('span');
  fx.className = 'g3-fx';
  fx.setAttribute('aria-hidden', 'true');
  fx.innerHTML = '<span class="g3-glare"></span><span class="g3-rim"></span>';
  face.append(fx);

  const p = trackPointer(el);
  const rot = new Spring2(0, 0, 0.06, 0.78);
  const up = new Spring1(0, 0.07, 0.74);
  const press = new Spring1(0, 0.2, 0.6);
  const glare = new Spring2(50, 30, 0.12, 0.7);
  const back = new Spring1(0, 0.06, 0.78);
  let down = false, receding = false, lastState = '';
  el.addEventListener('pointerdown', () => { down = true; });
  addEventListener('pointerup', () => { down = false; });
  el.style.setProperty('--depth', `${depth}px`);

  return {
    get hover() { return p.inside; },
    recede(on) { receding = on; },
    update(base = '', bx = 0, by = 0) {
      const on = p.inside && !still;
      rot.step(on ? -p.ny * tilt + by : by, on ? p.nx * tilt + bx : bx);
      const h = up.step(on ? 1 : 0);
      const s = press.step(down && p.inside ? 1 : 0);
      const r = back.step(receding && !still ? 1 : 0);
      glare.step(on ? (p.nx * 0.5 + 0.5) * 100 : 50 + bx * 4, on ? (p.ny * 0.5 + 0.5) * 100 : 30 - by * 4);
      const tf = `${base} translate3d(0, ${(-h * rise + r * 8).toFixed(1)}px, ${(h * lift - s * 12 - r * 36).toFixed(1)}px) rotateX(${rot.x.toFixed(2)}deg) rotateY(${rot.y.toFixed(2)}deg) scale(${(1 - s * 0.015).toFixed(4)})`;
      // A settled panel writes nothing: an unchanged style never re-renders the backdrop blur
      const state = `${tf}|${h.toFixed(3)}|${r.toFixed(3)}|${glare.x.toFixed(1)}|${glare.y.toFixed(1)}`;
      if (state === lastState) return;
      lastState = state;
      el.style.transform = tf;
      el.style.setProperty('--h', Math.max(0, h).toFixed(3));
      el.style.setProperty('--r', Math.max(0, r).toFixed(3));
      el.style.setProperty('--gx', `${glare.x.toFixed(1)}%`);
      el.style.setProperty('--gy', `${glare.y.toFixed(1)}%`);
      // Rim colours rotate with the light direction
      el.style.setProperty('--ga', `${(Math.atan2(rot.x, rot.y) * 57.3 + 90).toFixed(0)}deg`);
      // Shadow falls down and away from the light as the slab lifts or tilts
      el.style.setProperty('--sx', `${(rot.y * 1.6).toFixed(1)}px`);
      el.style.setProperty('--sy', `${(14 + h * 26 - rot.x * 1.6).toFixed(1)}px`);
    }
  };
}
