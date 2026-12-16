/**
 * The flat book reader. The 3D room takes a book out, opens it and flies the camera in; once
 * the book fills the view this layer takes over. It is a fixed layer over the whole window, so
 * the book keeps upright pages and may grow beyond the shelf card. It lives on <body>: the cards
 * are transformed, and a fixed element inside a transformed one would be fixed to the card. From here
 * the pages are plain HTML, so screenshots can be large and text stays sharp; the page turn is
 * faked with one CSS 3D leaf.
 *
 * A book is a flat list of pages. Wide stages show them in pairs, narrow ones one at a time,
 * so the same list drives both layouts and the turn logic only knows "show index i".
 */
import { illustrate, type FigureKind } from './illustrations';
import type { ShelfProject } from './types';

type PageFn = () => HTMLElement;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

function el(cls: string, html = ''): HTMLElement {
  const d = document.createElement('div');
  d.className = cls;
  d.innerHTML = html;
  return d;
}

/** The category figure, used wherever a project has no screenshot yet */
function figure(p: ShelfProject, seed: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 1400; c.height = 900;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#efe9dd'; ctx.fillRect(0, 0, c.width, c.height);
  const kind = (['tools', 'games', 'mods', 'simulations'].includes(p.category) ? p.category : 'tools') as FigureKind;
  illustrate(ctx, kind, 90, 90, c.width - 180, c.height - 180, seed, p.spine);
  c.className = 'rd-fig';
  return c;
}

function shot(p: ShelfProject, i: number, cls: string): HTMLElement {
  const s = p.shots[i];
  const wrap = el(`rd-shot ${cls}`);
  if (s) {
    const img = document.createElement('img');
    img.src = s.src; img.alt = s.caption ?? `${p.title} screenshot ${i + 1}`; img.loading = 'lazy'; img.decoding = 'async';
    wrap.append(img);
    wrap.dataset.zoom = s.src;
    wrap.dataset.cursor = 'hover';
    wrap.dataset.cursorLabel = 'Zoom';
  } else wrap.append(figure(p, p.id + i));
  const cap = s?.caption ?? (s ? '' : 'Screenshots coming soon');
  if (cap) wrap.append(el('rd-cap mono', esc(cap)));
  return wrap;
}

function head(p: ShelfProject, label: string) {
  return `<div class="rd-head mono"><span>${esc(p.title)}</span><span>${esc(label)}</span></div>`;
}

function buildPages(p: ShelfProject, stats: Promise<{ total: number | null; versions: Record<string, number> }>): PageFn[] {
  const latest = p.releases[0];
  const action = p.url ?? p.releases.find((r) => r.href)?.href ?? null;
  const actionLabel = p.url ? 'Open in browser' : latest ? `Download ${latest.version}` : '';
  const pages: PageFn[] = [];

  // 1  Title and hero picture
  pages.push(() => el('rd-pg rd-title', `
    <div class="rd-kicker mono"><span>${esc(p.categoryName)}</span><span>${latest ? 'v ' + esc(latest.version) : 'In progress'}</span></div>
    <h1>${esc(p.title)}</h1>
    <p class="rd-lede">${esc(p.summary)}</p>
    ${p.stack.length ? `<ul class="rd-chips">${p.stack.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
    ${action ? `<a class="rd-btn" href="${esc(action)}" ${p.url ? 'target="_blank" rel="noopener"' : ''}>${esc(actionLabel)}<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>` : ''}
    <dl class="rd-facts">
      <div><dt class="mono">Version</dt><dd>${latest ? esc(latest.version) : 'None yet'}</dd></div>
      <div><dt class="mono">Runs on</dt><dd>${latest ? esc(latest.platform) : p.url ? 'Browser' : '...'}</dd></div>
      <div><dt class="mono">Updated</dt><dd>${esc(latest?.date ?? p.log[0]?.date ?? '...')}</dd></div>
    </dl>`));
  pages.push(() => { const pg = el('rd-pg rd-bleed'); pg.append(shot(p, 0, 'rd-full')); return pg; });

  // 2  Overview text and the gallery
  pages.push(() => {
    const specs: [string, string][] = [];
    if (latest) specs.push(['Latest', latest.version], ['Runs on', latest.platform], ['Released', latest.date]);
    if (p.stack.length) specs.push(['Built with', p.stack.join(', ')]);
    specs.push(['Shelf', p.categoryName]);
    return el('rd-pg', `${head(p, 'Overview')}<h2>Overview</h2>
      <div class="rd-body">${(p.body || p.summary).split(/\n{2,}/).map((t) => `<p>${esc(t)}</p>`).join('')}</div>
      <dl class="rd-specs">${specs.map(([k, v]) => `<dt class="mono">${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`);
  });
  pages.push(() => {
    const pg = el('rd-pg', `${head(p, 'Screens')}`);
    const n = Math.min(4, Math.max(0, p.shots.length - 1));
    const grid = el(`rd-gallery n${Math.max(1, n)}`);
    if (n === 0) grid.append(shot(p, p.shots.length ? 0 : 99, ''));
    for (let i = 1; i <= n; i++) grid.append(shot(p, i, ''));
    pg.append(grid);
    return pg;
  });
  // Every further screenshot gets a page of its own
  for (let i = 5; i < p.shots.length; i++) pages.push(() => { const pg = el('rd-pg rd-bleed'); pg.append(shot(p, i, 'rd-full')); return pg; });
  if (pages.length % 2) pages.push(() => el('rd-pg rd-blank', `<div class="rd-mark mono">${esc(p.title)}</div>`));

  // 3  Downloads and statistics
  pages.push(() => el('rd-pg', `${head(p, 'Downloads')}<h2>Downloads</h2>
    ${p.releases.length ? `<ol class="rd-rel">${p.releases.slice(0, 6).map((r) => `<li>
      <div><b>${esc(r.version)}</b><span class="mono">${esc(r.platform)}  ${esc(r.date)}</span>${r.notes ? `<p>${esc(r.notes)}</p>` : ''}</div>
      ${r.href ? `<a class="rd-btn small" href="${esc(r.href)}">Download</a>` : '<span class="mono rd-pending">File pending</span>'}
    </li>`).join('')}</ol>` : '<p class="rd-lede">No releases yet. The first one will appear here.</p>'}
    <p class="rd-note mono">Update feed  /api/projects/${esc(p.id)}/latest.json</p>`));
  pages.push(() => {
    const pg = el('rd-pg', `${head(p, 'Statistics')}<h2>Statistics</h2><div class="rd-stat"><b>...</b><span class="mono">Downloads in total</span></div><div class="rd-bars"></div>`);
    stats.then((s) => {
      pg.querySelector('.rd-stat b')!.textContent = String(s.total ?? 0);
      if (s.total == null) pg.querySelector('.rd-stat span')!.textContent = 'Downloads, not counted yet';
      const rows = [...p.releases].reverse().slice(-6);
      const max = Math.max(1, ...rows.map((r) => s.versions[r.version] ?? 0));
      if ((s.total ?? 0) > 0) pg.querySelector('.rd-bars')!.innerHTML = rows.map((r, i) =>
        `<div style="--v:${(s.versions[r.version] ?? 0) / max}" class="${i === rows.length - 1 ? 'on' : ''}"><i></i><span class="mono">${esc(r.version)}</span></div>`).join('');
    });
    return pg;
  });

  // 4  History and devlog
  const timeline = (items: { date: string; title: string; text?: string }[], empty: string) => items.length
    ? `<ol class="rd-time">${items.map((it) => `<li><span class="mono">${esc(it.date)}</span><div><b>${esc(it.title)}</b>${it.text ? `<p>${esc(it.text)}</p>` : ''}</div></li>`).join('')}</ol>`
    : `<p class="rd-lede">${empty}</p>`;
  pages.push(() => el('rd-pg', `${head(p, 'History')}<h2>History</h2>${timeline(p.releases.map((r) => ({ date: r.date, title: `Version ${r.version}`, text: r.notes })), 'Nothing released yet.')}`));
  pages.push(() => el('rd-pg', `${head(p, 'Devlog')}<h2>Devlog</h2>${timeline(p.log, 'Nothing logged yet.')}`));
  return pages;
}

export interface ReaderState { index: number; count: number }

export function createReader(onChange: (s: ReaderState) => void) {
  const root = el('rd', `<div class="rd-book"><div class="rd-side l"></div><div class="rd-side r"></div><div class="rd-spine"></div></div>`);
  root.hidden = true;
  document.body.append(root);
  const book = root.querySelector<HTMLElement>('.rd-book')!;
  const left = root.querySelector<HTMLElement>('.rd-side.l')!;
  const right = root.querySelector<HTMLElement>('.rd-side.r')!;
  const box = el('rd-zoom');
  box.hidden = true;
  document.body.append(box);

  let pages: PageFn[] = [];
  let index = 0;
  let busy = false;
  let wide = true;
  const per = () => (wide ? 2 : 1);
  const count = () => Math.ceil(pages.length / per());
  const page = (i: number) => (pages[i] ? pages[i]() : el('rd-pg rd-blank'));
  const fill = (side: HTMLElement, i: number) => side.replaceChildren(page(i));
  const emit = () => onChange({ index, count: count() });

  // Two upright pages side by side need a landscape window; otherwise one page at a time
  const isWide = () => innerWidth >= 760 && innerWidth > (innerHeight - 116) * 1.05;
  function render() {
    wide = isWide();
    root.classList.toggle('single', !wide);
    if (wide) { fill(left, index * 2); fill(right, index * 2 + 1); }
    else fill(right, index);
    emit();
  }
  addEventListener('resize', () => {
    if (root.hidden || busy) return;
    const w = isWide();
    if (w === wide) return;
    // Keep the reader on the same content across the layout switch
    index = w ? Math.floor(index / 2) : index * 2;
    render();
  });

  // Screenshots open full size
  root.addEventListener('click', (e) => {
    const z = (e.target as HTMLElement).closest<HTMLElement>('[data-zoom]');
    if (!z) return;
    box.innerHTML = `<img src="${esc(z.dataset.zoom!)}" alt="">`;
    box.hidden = false;
  });
  box.addEventListener('click', () => { box.hidden = true; });

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function leaf(front: HTMLElement, back: HTMLElement, over: HTMLElement, origin: 'left' | 'right') {
    const l = el(`rd-leaf ${origin}`);
    const f = el('rd-face front'), b = el('rd-face back');
    f.append(front, el('rd-shade')); b.append(back, el('rd-shade'));
    l.append(f, b);
    l.style.left = `${over.offsetLeft}px`;
    l.style.width = `${over.offsetWidth}px`;
    book.append(l);
    return l;
  }

  async function turn(dir: 1 | -1): Promise<boolean> {
    const next = index + dir;
    if (busy || next < 0 || next >= count()) return false;
    busy = true;
    if (reduced) { index = next; render(); busy = false; return true; }
    const ease = 'cubic-bezier(.42,.05,.22,1)';
    if (wide) {
      // The leaf is the page being turned: its back is the next spread's facing page
      const l = dir > 0
        ? leaf(page(index * 2 + 1), page(next * 2), right, 'left')
        : leaf(page(index * 2), page(next * 2 + 1), left, 'right');
      (dir > 0 ? right : left).replaceChildren(page(dir > 0 ? next * 2 + 1 : next * 2));
      const to = dir > 0 ? -180 : 180;
      const anim = l.animate([
        { transform: 'rotateY(0deg)' },
        { transform: `rotateY(${to / 2}deg) translateZ(1px)`, offset: 0.5 },
        { transform: `rotateY(${to}deg)` }
      ], { duration: 950, easing: ease });
      // Faces darken as they stand up and lighten as they lie down again
      l.querySelectorAll('.rd-shade').forEach((sh) => sh.animate([{ opacity: 0 }, { opacity: 0.32, offset: 0.5 }, { opacity: 0 }], { duration: 950, easing: ease }));
      await anim.finished.catch(() => {});
      (dir > 0 ? left : right).replaceChildren(page(dir > 0 ? next * 2 : next * 2 + 1));
      l.remove();
    } else {
      // One page at a time: the page lifts away to the left, the next lies beneath
      const l = leaf(page(dir > 0 ? index : next), el('rd-pg rd-blank'), right, 'left');
      if (dir > 0) right.replaceChildren(page(next));
      const frames = [{ transform: 'rotateY(0deg)', opacity: 1 }, { transform: 'rotateY(-110deg)', opacity: 0 }];
      await l.animate(dir > 0 ? frames : frames.reverse(), { duration: 700, easing: ease }).finished.catch(() => {});
      if (dir < 0) right.replaceChildren(page(next));
      l.remove();
    }
    index = next;
    busy = false;
    emit();
    return true;
  }

  return {
    show(p: ShelfProject) {
      const stats = fetch(`/api/projects/${p.id}/stats.json`).then((r) => r.json()).catch(() => ({ total: null, versions: {} }));
      pages = buildPages(p, stats);
      index = 0;
      root.style.setProperty('--book', p.spine);
      root.hidden = false;
      // The page behind stays put while reading
      document.documentElement.style.overflow = 'hidden';
      render();
      root.classList.remove('on');
      void root.offsetWidth;
      root.classList.add('on');
    },
    hide() {
      box.hidden = true;
      if (root.hidden) return;
      root.classList.remove('on');
      document.documentElement.style.overflow = '';
      setTimeout(() => { if (!root.classList.contains('on')) root.hidden = true; }, 380);
    },
    turn,
    get visible() { return !root.hidden && root.classList.contains('on'); }
  };
}
