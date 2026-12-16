import '@fontsource-variable/roboto-flex/full.css';
import { Spring1 } from '../motion';
import type { TitleMode } from './types';

/**
 * Pure typography. Each letter is real text in Roboto Flex; width and weight are live axes.
 * Letters near the pointer swell wide and heavy, so their neighbours are pushed along the line;
 * pointer speed leans them into a slant. At rest a slow wave of weight runs through the word.
 */
export const flex: TitleMode = (host, heading, { still }) => {
  const text = heading.textContent ?? '';
  heading.setAttribute('aria-label', text);
  heading.innerHTML = [...text].map((c) => `<span class="fx-l" aria-hidden="true">${c}</span>`).join('');
  heading.classList.add('fx');
  const letters = [...heading.querySelectorAll<HTMLElement>('.fx-l')];
  const wdth = letters.map(() => new Spring1(60, 0.09, 0.72));
  const wght = letters.map(() => new Spring1(420, 0.09, 0.72));
  const slnt = new Spring1(0, 0.06, 0.8);
  let centres: number[] = [];
  const measure = () => {
    const box = host.getBoundingClientRect();
    centres = letters.map((l) => { const r = l.getBoundingClientRect(); return r.left - box.left + r.width / 2; });
  };
  let lastX = 0;

  return {
    frame(t, p) {
      if (!centres.length || t % 1 < 0.02) measure();
      const fs = parseFloat(getComputedStyle(heading).fontSize);
      const reach = fs * 1.6;
      const speed = p.inside ? p.x - lastX : 0;
      lastX = p.x;
      slnt.step(still ? 0 : Math.max(-10, Math.min(10, -speed * 0.6)));
      letters.forEach((l, i) => {
        let w = 60, g = 420;
        if (!still) {
          // Idle: a slow wave of weight travels through the word
          const wave = Math.sin(t * 1.3 - i * 0.7);
          g = 380 + wave * 140; w = 58 + wave * 10;
        }
        if (p.inside && !still) {
          const d = Math.abs(p.x - centres[i]) + Math.abs(p.y - fs * 0.45) * 0.4;
          const f = Math.max(0, 1 - d / reach);
          const e = f * f * (3 - 2 * f);
          w = w + (151 - w) * e;
          g = g + (1000 - g) * e;
        }
        const W = wdth[i].step(w), G = wght[i].step(g);
        l.style.fontVariationSettings = `"wdth" ${Math.max(25, Math.min(151, W)).toFixed(1)}, "wght" ${Math.max(100, Math.min(1000, G)).toFixed(0)}, "slnt" ${slnt.x.toFixed(2)}, "opsz" 144`;
        // The heaviest letters take the accent colour
        l.style.color = G > 760 ? 'var(--cat-deep)' : '';
      });
    }
  };
};
