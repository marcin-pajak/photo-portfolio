/**
 * robots.txt, generated at build time. The Sitemap line must be an absolute
 * URL, so it is built from the site's public address (SITE_URL, or the
 * address set in the back panel).
 */
import type {APIRoute} from 'astro';

export const GET: APIRoute = ({site}) => {
  const sitemap = new URL('/sitemap-index.xml', site).href;
  return new Response(`User-agent: *\nAllow: /\n\nSitemap: ${sitemap}\n`, {
    headers: {'content-type': 'text/plain; charset=utf-8'},
  });
};
