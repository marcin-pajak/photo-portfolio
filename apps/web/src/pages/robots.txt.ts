/**
 * robots.txt, generated at build time. The Sitemap line must be an absolute
 * URL, so it is built from the site's public address (SITE_URL, or the
 * address set in the back panel).
 */
import type {APIRoute} from 'astro';

/**
 * Crawlers that collect pages and images to train AI models or to feed AI
 * products, by the names their operators publish. They are asked to stay out;
 * search engines are not affected. A request, not a lock: it works for
 * crawlers that respect robots.txt.
 */
const AI_CRAWLERS = [
  'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-Web', 'anthropic-ai', 'Google-Extended', 'Applebot-Extended',
  'CCBot', 'PerplexityBot', 'Bytespider', 'Amazonbot', 'meta-externalagent', 'FacebookBot', 'cohere-ai', 'Diffbot', 'ImagesiftBot',
  'Omgilibot', 'YouBot', 'Timpibot', 'img2dataset',
];

export const GET: APIRoute = ({site}) => {
  const sitemap = new URL('/sitemap-index.xml', site).href;
  const ai = `${AI_CRAWLERS.map((name) => `User-agent: ${name}`).join('\n')}\nDisallow: /\n`;
  return new Response(`User-agent: *\nAllow: /\n\n${ai}\nSitemap: ${sitemap}\n`, {
    headers: {'content-type': 'text/plain; charset=utf-8'},
  });
};
