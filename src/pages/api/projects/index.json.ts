import type { APIRoute } from 'astro';
import { allProjects, latestRelease } from '../../../lib/projects';

export const GET: APIRoute = async () => {
  const list = (await allProjects()).map((p) => ({
    id: p.id,
    title: p.data.title,
    category: p.data.category,
    summary: p.data.summary,
    url: p.data.url ?? null,
    latest: latestRelease(p)?.version ?? null
  }));
  return new Response(JSON.stringify(list), { headers: { 'content-type': 'application/json; charset=utf-8' } });
};
