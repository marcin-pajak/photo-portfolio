/**
 * Brings every stored original in line with the current rules for masters
 * (see toMaster in src/node/images.ts): no larger than the site serves, and
 * without the camera's own data. For originals stored under earlier rules.
 * Safe to run again: originals that already comply are left alone.
 *
 *   pnpm masters              rewrite what does not comply
 *   pnpm masters --dry-run    only list it
 *
 * Run `pnpm images` afterwards: a rewritten original gets new resized images.
 */
import {statSync} from 'node:fs';
import {join} from 'node:path';
import {isMaster, listPhotos, paths, remaster} from '../src/node/index.ts';

const dryRun = process.argv.includes('--dry-run');
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;
let changed = 0;
let before = 0;
let after = 0;
const photos = listPhotos({includeUnpublished: true});
for (const photo of photos) {
  const file = join(paths.originals, photo.file);
  const size = statSync(file).size;
  if (dryRun) {
    if (await isMaster(file)) continue;
    changed++;
    before += size;
    console.log(`  ${photo.id}: ${photo.image.width} × ${photo.image.height}, ${mb(size)}`);
    continue;
  }
  const updated = await remaster(photo);
  if (!updated) continue;
  changed++;
  before += size;
  after += statSync(file).size;
  console.log(`  ${photo.id}: ${photo.image.width} × ${photo.image.height} → ${updated.image.width} × ${updated.image.height}, ${mb(size)} → ${mb(statSync(file).size)}`);
}
console.log(
  dryRun
    ? `[masters] ${changed} of ${photos.length} originals would be rewritten (${mb(before)} now)`
    : `[masters] ${changed} of ${photos.length} originals rewritten${changed ? `: ${mb(before)} → ${mb(after)}` : ''}`,
);
