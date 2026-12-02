/**
 * `pnpm admin` — one process, one URL (http://127.0.0.1:4311):
 *   /api/*, /media/*  → the content API (server/app.ts)
 *   everything else   → the React UI, served by Vite with hot reload
 */
import {createServer} from 'node:http';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {getRequestListener} from '@hono/node-server';
import {createServer as createVite} from 'vite';
import {paths} from '@portfolio/content/node';
import {createApp} from './app.ts';

const HOST = '127.0.0.1';
const PORT = Number(process.env.ADMIN_PORT ?? 4311);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const api = getRequestListener(createApp().fetch);
const server = createServer((req, res) => {
  const url = req.url ?? '/';
  if (url.startsWith('/api/') || url.startsWith('/media/')) void api(req, res);
  else vite.middlewares(req, res);
});

const vite = await createVite({
  root,
  appType: 'spa',
  logLevel: 'warn',
  server: {middlewareMode: true, hmr: {server}, host: HOST},
});

server.listen(PORT, HOST, () => {
  console.log(`\n  Back panel   http://${HOST}:${PORT}`);
  console.log(`  Content      ${paths.photos.replace(/\/photos$/, '')}`);
  console.log(`  Renditions   ${paths.media}\n`);
});

const stop = () => {
  void vite.close().finally(() => server.close(() => process.exit(0)));
  setTimeout(() => process.exit(0), 1500).unref();
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
