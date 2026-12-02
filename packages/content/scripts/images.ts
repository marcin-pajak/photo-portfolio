/**
 * Generates the web renditions for every photo. Incremental: files that are
 * newer than their original are left alone. Use --force to rebuild all.
 *
 *   pnpm images            build what is missing
 *   pnpm images --force    rebuild everything
 */
import {cpus} from 'node:os';
import {listPhotos, renderPhoto} from '../src/node/index.ts';

const force = process.argv.includes('--force');
const photos = listPhotos({includeUnpublished: true});
const started = Date.now();
let written = 0;
let skipped = 0;
let failed = 0;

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

console.log(`[images] ${photos.length} photos · ${written} written · ${skipped} up to date · ${((Date.now() - started) / 1000).toFixed(1)}s`);
if (failed) {
  console.error(`[images] ${failed} photo(s) failed`);
  process.exit(1);
}
