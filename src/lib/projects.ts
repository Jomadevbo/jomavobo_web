import { getCollection, type CollectionEntry } from 'astro:content';
import { CATEGORIES } from './categories';

export type Project = CollectionEntry<'projects'>;
export type Category = (typeof CATEGORIES)[number];
export type Release = Project['data']['releases'][number];

/** Display data for each category. One place, used by the picker, the shelf and the APIs. */
export const CATEGORY_INFO: Record<Category, { name: string; meta: string; desc: string }> = {
  tools: { name: 'Tools', meta: 'IM BROWSER', desc: 'Kleine Helfer, die direkt im Browser laufen.' },
  games: { name: 'Spiele', meta: 'ZUM SPIELEN', desc: 'Spiele, an denen ich gebaut habe.' },
  mods: { name: 'Mods', meta: 'MINECRAFT', desc: 'Minecraft-Mods, mit allen alten Versionen.' },
  simulations: { name: 'Simulationen', meta: 'EXPERIMENTE', desc: 'Experimente mit Physik, Logistik und Logik.' }
};

export { CATEGORIES };

export async function allProjects(): Promise<Project[]> {
  const list = await getCollection('projects', (p) => !p.data.draft);
  return list.sort((a, b) => a.data.order - b.data.order || a.data.title.localeCompare(b.data.title));
}

export async function getProject(slug: string): Promise<Project | undefined> {
  return (await allProjects()).find((p) => p.id === slug);
}

/** Releases sorted newest first. */
export function releasesOf(p: Project): Release[] {
  return [...p.data.releases].sort((a, b) => b.date.getTime() - a.date.getTime());
}

export function latestRelease(p: Project): Release | undefined {
  return releasesOf(p)[0];
}

export async function byCategory(): Promise<Record<Category, Project[]>> {
  const out = Object.fromEntries(CATEGORIES.map((c) => [c, [] as Project[]])) as Record<Category, Project[]>;
  for (const p of await allProjects()) out[p.data.category].push(p);
  return out;
}

export function downloadHref(p: Project, r: Release): string | null {
  return r.file ? `/download/${p.id}/${encodeURIComponent(r.version)}` : null;
}
