import { CATEGORIES, CATEGORY_COLORS } from '../lib/categories';

type Listener<T> = (value: T) => void;

/** Minimal observable value, shared between islands on the same page. */
export function store<T>(initial: T) {
  let value = initial;
  const subs = new Set<Listener<T>>();
  return {
    get: () => value,
    set(next: T) {
      if (next === value) return;
      value = next;
      subs.forEach((fn) => fn(value));
    },
    sub(fn: Listener<T>) {
      subs.add(fn);
      fn(value);
      return () => subs.delete(fn);
    }
  };
}

export type CategoryId = (typeof CATEGORIES)[number];

function initialCategory(): CategoryId {
  if (typeof location === 'undefined') return 'tools';
  const q = new URLSearchParams(location.search).get('shelf');
  return (CATEGORIES as readonly string[]).includes(q ?? '') ? (q as CategoryId) : 'tools';
}

/** The selected category. The picker writes it, the shelf reads it, the URL mirrors it without reloading. */
export const category = store<CategoryId>(initialCategory());

if (typeof history !== 'undefined') {
  category.sub((c) => {
    const col = CATEGORY_COLORS[c], st = document.documentElement.style;
    st.setProperty('--cat', col.cat);
    st.setProperty('--cat-soft', col.soft);
    st.setProperty('--cat-deep', col.deep);
    const url = new URL(location.href);
    url.searchParams.set('shelf', c);
    history.replaceState(history.state, '', url);
  });
}
