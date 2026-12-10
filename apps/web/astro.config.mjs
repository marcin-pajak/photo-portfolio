// @ts-check
import { readFileSync, readdirSync } from 'node:fs';
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import { LANGS, photoRedirects } from '@portfolio/content/client';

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

// A photo whose address was changed after it was published keeps its old
// addresses (`aliases` in its file). Each becomes a small page that sends the
// visitor, and search engines, on to the current address. Pages rather than a
// host's redirect file, so it works on any host and in the local preview.
function redirects() {
  try {
    const dir = new URL('../../content/photos/', import.meta.url);
    const photos = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')));
    return photoRedirects(photos, LANGS);
  } catch {
    return {}; // no content yet: nothing to redirect
  }
}

export default defineConfig({
  site,
  output: 'static',
  trailingSlash: 'always',
  redirects: redirects(),
  integrations: [
    react(),
    sitemap({
      i18n: { defaultLocale: 'en', locales: { en: 'en', pl: 'pl' } },
      // The root only forwards to a language; the page to list is /en/ or /pl/.
      filter: (page) => !page.endsWith('/404/') && new URL(page).pathname !== '/',
    }),
  ],
  server: { port: 4321 },
});
