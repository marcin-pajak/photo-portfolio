/**
 * Generates the web renditions for every photo. Incremental: a photo whose
 * original has not changed since its renditions were made is left alone (see
 * renderPhoto). Renditions of photos that no longer exist are removed.
 * Use --force to rebuild all.
 *
 *   pnpm images            build what is missing
 *   pnpm images --force    rebuild everything
 */
import {existsSync, readdirSync, rmSync} from 'node:fs';
import {cpus} from 'node:os';
import {join} from 'node:path';
import {listPhotos, paths, renderPhoto} from '../src/node/index.ts';

const force = process.argv.includes('--force');
const photos = listPhotos({includeUnpublished: true});
const started = Date.now();
let written = 0;
let skipped = 0;
let failed = 0;

// Renditions of photos that are gone (deleted, or renamed) would otherwise be
// published with the site and carried along in CI's cache for ever.
const known = new Set(photos.map((p) => p.id));
let removed = 0;
for (const dir of existsSync(paths.media) ? readdirSync(paths.media, {withFileTypes: true}) : []) {
  if (!dir.isDirectory() || known.has(dir.name)) continue;
  rmSync(join(paths.media, dir.name), {recursive: true, force: true});
  removed++;
}

const queue = [...photos];
const workers = Math.max(1, Math.min(4, cpus().length - 1));
await Promise.all(
  Array.from({length: workers}, async () => {
    for (let p = queue.shift(); p; p = queue.shift()) {
      try {
        const r = await renderPhoto(p, {force});
        written += r.written;
        skipped += r.skipped;
        if (r.written) console.log(`  ${p.id}: ${r.written} files`);
      } catch (err) {
        failed++;
        console.error(`  ✗ ${p.id}: ${(err as Error).message}`);
      }
    }
  }),
);

console.log(`[images] ${photos.length} photos · ${written} written · ${skipped} up to date${removed ? ` · ${removed} old removed` : ''} · ${((Date.now() - started) / 1000).toFixed(1)}s`);
if (failed) {
  console.error(`[images] ${failed} photo(s) failed`);
  process.exit(1);
}
