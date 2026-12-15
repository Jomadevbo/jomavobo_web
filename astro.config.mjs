// @ts-check
import { defineConfig } from 'astro/config';
import vercel from '@astrojs/vercel';

export default defineConfig({
  site: 'https://jomavobo.vercel.app',
  adapter: vercel({ webAnalytics: { enabled: false } }),
  trailingSlash: 'ignore'
});
