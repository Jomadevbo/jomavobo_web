/** Plain module, safe to import from client scripts. */
export const CATEGORIES = ['tools', 'games', 'mods', 'simulations'] as const;

/**
 * One colour family per category. The selected category drives --cat, --cat-soft and --cat-deep on the
 * page root, so every section that uses them shifts together.
 */
export const CATEGORY_COLORS: Record<(typeof CATEGORIES)[number], { cat: string; soft: string; deep: string }> = {
  tools: { cat: '#d0683a', soft: '#f5cfb8', deep: '#9a4219' },
  games: { cat: '#4c6fb8', soft: '#cbd8f1', deep: '#2c4682' },
  mods: { cat: '#3f9466', soft: '#c6e5d1', deep: '#21633f' },
  simulations: { cat: '#8a5cc0', soft: '#dfd0f2', deep: '#5a3590' }
};
