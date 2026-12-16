/**
 * Shared motion system. Every animated part of the site uses these pieces:
 * one frame loop, damped springs, pointer tracking and visibility gating.
 */

export const reducedMotion = (): boolean =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

type Tick = (t: number) => void;
const ticks = new Set<Tick>();
let raf = 0;
const t0 = typeof performance !== 'undefined' ? performance.now() : 0;

function loop(): void {
  raf = requestAnimationFrame((now) => {
    const t = (now - t0) / 1000;
    ticks.forEach((fn) => fn(t));
    if (ticks.size) loop();
    else raf = 0;
  });
}

/** Adds a callback to the shared frame loop. Returns a remover. */
export function onTick(fn: Tick): () => void {
  ticks.add(fn);
  if (!raf) loop();
  return () => ticks.delete(fn);
}

/** Runs the callback every frame, but only while the element is on screen. */
export function tickWhileVisible(el: Element, fn: Tick): void {
  let stop: (() => void) | null = null;
  // A section fully covered by the next layer (see layers.ts) is visible to the observer but not to people
  const covered = () => !!el.closest('[data-covered]');
  const run: Tick = (t) => { if (!covered()) fn(t); };
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !stop) stop = onTick(run);
    if (!e.isIntersecting && stop) { stop(); stop = null; }
  }).observe(el);
}

/** Calls back once when the element first enters the viewport. */
export function whenVisible(el: Element, fn: () => void, threshold = 0.25): void {
  const io = new IntersectionObserver(([e]) => {
    if (e.isIntersecting) { io.disconnect(); fn(); }
  }, { threshold });
  io.observe(el);
}

/** Damped 2D spring. k: stiffness, d: velocity kept per frame. */
export class Spring2 {
  vx = 0;
  vy = 0;
  constructor(public x = 0, public y = 0, public k = 0.03, public d = 0.86) {}
  step(tx: number, ty: number): this {
    this.vx = (this.vx + (tx - this.x) * this.k) * this.d;
    this.vy = (this.vy + (ty - this.y) * this.k) * this.d;
    this.x += this.vx;
    this.y += this.vy;
    return this;
  }
  get speed(): number { return Math.hypot(this.vx, this.vy); }
}

/** 1D version, for radii, angles and scales. */
export class Spring1 {
  v = 0;
  constructor(public x = 0, public k = 0.04, public d = 0.82) {}
  step(t: number): number {
    this.v = (this.v + (t - this.x) * this.k) * this.d;
    this.x += this.v;
    return this.x;
  }
}

export interface PointerState {
  /** Position in px relative to the element */
  x: number;
  y: number;
  /** Position from -1 to 1 across the element */
  nx: number;
  ny: number;
  inside: boolean;
}

/** Tracks the pointer over an element. Works for mouse, pen and touch drags. */
export function trackPointer(el: HTMLElement): PointerState {
  const s: PointerState = { x: 0, y: 0, nx: 0, ny: 0, inside: false };
  const move = (e: PointerEvent) => {
    const b = el.getBoundingClientRect();
    s.x = e.clientX - b.left;
    s.y = e.clientY - b.top;
    s.nx = (s.x / b.width) * 2 - 1;
    s.ny = (s.y / b.height) * 2 - 1;
    s.inside = true;
  };
  el.addEventListener('pointermove', move, { passive: true });
  el.addEventListener('pointerdown', move, { passive: true });
  el.addEventListener('pointerleave', () => { s.inside = false; });
  return s;
}
