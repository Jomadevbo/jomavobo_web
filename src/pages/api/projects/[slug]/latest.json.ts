import type { APIRoute, GetStaticPaths } from 'astro';
import { allProjects, latestRelease, downloadHref, type Project } from '../../../../lib/projects';

export const getStaticPaths = (async () => {
  return (await allProjects()).map((project) => ({ params: { slug: project.id }, props: { project } }));
}) satisfies GetStaticPaths;

/** Update feed: mods and apps ask this for the newest version. Static, so it is served from the CDN. */
export const GET: APIRoute = ({ props, site }) => {
  const p = props.project as Project;
  const r = latestRelease(p);
  const href = r && downloadHref(p, r);
  return new Response(
    JSON.stringify({
      project: p.id,
      title: p.data.title,
      version: r?.version ?? null,
      date: r?.date.toISOString().slice(0, 10) ?? null,
      platform: r?.platform ?? null,
      notes: r?.notes ?? null,
      download: href && site ? new URL(href, site).toString() : null,
      ...(r?.meta ?? {})
    }),
    { headers: { 'content-type': 'application/json; charset=utf-8' } }
  );
};
