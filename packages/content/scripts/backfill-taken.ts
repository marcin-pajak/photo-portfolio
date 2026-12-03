/**
 * Fills in "date taken" for photos that do not have one yet, from the EXIF
 * data of their original files. Photos whose file has no capture date are
 * left alone (they keep sorting by their year, if they have one).
 *
 *   pnpm --filter @portfolio/content backfill:taken
 */
import {join} from 'node:path';
import {listPhotos, paths, readExif, savePhoto} from '../src/node/index.ts';

let filled = 0;
let missing = 0;
for (const photo of listPhotos({includeUnpublished: true})) {
  if (photo.takenAt) continue;
  const {takenAt} = await readExif(join(paths.originals, photo.file));
  if (!takenAt) {
    missing++;
    continue;
  }
  // A date decides the year; say so when it changes one that was typed in.
  const year = Number(takenAt.slice(0, 4));
  if (photo.year && photo.year !== year) console.log(`  ${photo.id}: year ${photo.year} → ${year} (from the file)`);
  savePhoto({...photo, takenAt, year});
  filled++;
}
console.log(`[backfill] date taken filled in for ${filled} photo(s); ${missing} have no capture date in their file.`);
