// @ts-check
import { readFileSync } from 'node:fs';
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';

// The public URL, used for canonical links, social cards and the sitemap.
// SITE_URL (e.g. in CI) wins; otherwise the address set in the back panel.
function contentSiteUrl() {
  try {
    const file = new URL('../../content/site.json', import.meta.url);
    return JSON.parse(readFileSync(file, 'utf8')).url;
  } catch {
    return undefined;
  }
}
const site = process.env.SITE_URL || contentSiteUrl() || 'http://localhost:4321';

export default defineConfig({
  site,
  output: 'static',
  trailingSlash: 'always',
  integrations: [
    react(),
    sitemap({
      i18n: { defaultLocale: 'en', locales: { en: 'en', pl: 'pl' } },
      filter: (page) => !page.endsWith('/404/'),
    }),
  ],
  server: { port: 4321 },
});
