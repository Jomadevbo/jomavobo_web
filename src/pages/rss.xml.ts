import rss from '@astrojs/rss';
import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';

export const GET: APIRoute = async ({ site }) => {
  const posts = (await getCollection('log')).sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
  return rss({
    title: 'jomavobo devlog',
    description: 'Releases and progress on tools, games and mods.',
    site: site!,
    items: posts.map((p) => ({ title: p.data.title, pubDate: p.data.date, description: p.body?.trim() ?? '', link: `/#log-${p.id}` }))
  });
};
