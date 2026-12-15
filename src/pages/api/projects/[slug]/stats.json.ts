import type { APIRoute } from 'astro';
import { run, json } from '../../../../lib/db';
import { getProject } from '../../../../lib/projects';

export const prerender = false;

export const GET: APIRoute = async ({ params }) => {
  const p = params.slug ? await getProject(params.slug) : undefined;
  if (!p) return json({ error: 'unknown project' }, { status: 404 });
  try {
    const res = await run('SELECT version, COUNT(*) AS n FROM downloads WHERE project = ? GROUP BY version', [p.id]);
    const versions = Object.fromEntries(res.rows.map((r) => [String(r.version), Number(r.n)]));
    const total = Object.values(versions).reduce((a, b) => a + b, 0);
    return json({ project: p.id, total, versions }, { headers: { 'cache-control': 'public, s-maxage=60' } });
  } catch {
    return json({ project: p.id, total: null, versions: {} }, { status: 503 });
  }
};
