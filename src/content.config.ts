import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

import { CATEGORIES } from './lib/categories';

const release = z.object({
  version: z.string(),
  date: z.coerce.date(),
  platform: z.string(),
  // URL or path of the file. Empty means the release is listed but not downloadable yet.
  file: z.string().optional(),
  notes: z.string().optional(),
  // Extra fields for the update feed, for example { mc: "26.3", loader: "fabric" }
  meta: z.record(z.string(), z.string()).optional()
});

const projects = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/projects' }),
  schema: z.object({
    title: z.string(),
    category: z.enum(CATEGORIES),
    summary: z.string(),
    // Opens in the browser instead of downloading
    url: z.string().optional(),
    // Spine color and lettering on the shelf
    spine: z.string().default('#1A1814'),
    ink: z.string().default('#EFE6D6'),
    // Shelf order inside the category, low first
    order: z.number().default(100),
    stack: z.array(z.string()).default([]),
    // Screenshots for the open book: a path under public/ (e.g. /shots/enchcrack/1.png) or a URL.
    // The first one is the large picture on the title spread.
    screenshots: z.array(z.object({ src: z.string(), caption: z.string().optional() })).default([]),
    releases: z.array(release).default([]),
    draft: z.boolean().default(false)
  })
});

const log = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/log' }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    project: z.string().optional()
  })
});

export const collections = { projects, log };
