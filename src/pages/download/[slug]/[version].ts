import type { APIRoute } from 'astro';
import { tryRun } from '../../../lib/db';
import { getProject } from '../../../lib/projects';

export const prerender = false;

/** Counts the download, then hands over the file. A database error never blocks the download. */
export const GET: APIRoute = async ({ params, redirect, url }) => {
  const p = params.slug ? await getProject(params.slug) : undefined;
  const r = p?.data.releases.find((x) => x.version === params.version);
  if (!p || !r?.file) return new Response('Nicht gefunden', { status: 404 });
  await tryRun('INSERT INTO downloads (project, version) VALUES (?, ?)', [p.id, r.version]);
  return redirect(new URL(r.file, url).toString(), 302);
};
