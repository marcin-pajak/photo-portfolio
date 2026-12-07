/**
 * Expected values are derived from the content files, not hard-coded, so the
 * tests keep passing when photos are added or edited in the back panel.
 */
import {readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const dir = fileURLToPath(new URL('../../../../content', import.meta.url));
const read = (file: string) => JSON.parse(readFileSync(join(dir, file), 'utf8'));
const readAll = (sub: string) => readdirSync(join(dir, sub)).filter((f) => f.endsWith('.json')).map((f) => read(join(sub, f)));

export interface P {
  id: string;
  title: {en: string; pl?: string};
  types: string[];
  country?: string;
  color: 'color' | 'bw';
  tags: string[];
  favorite: boolean;
  published: boolean;
  createdAt: string;
  takenAt?: string;
  year?: number;
  showCamera?: boolean;
  showSettings?: boolean;
  print?: boolean;
  exif?: {camera?: string; aperture?: string};
  credit?: {author?: string};
  /** Addresses the photo had before; they redirect to the current one. */
  aliases?: string[];
}

export const photos: P[] = readAll('photos').filter((p: P) => p.published);
export const galleries = readAll('galleries').filter((g) => g.published);
export const site = read('site.json');
/** The site's "newest first": by when a photo was taken (full date, else its year), undated last. */
const takenKey = (p: P) => p.takenAt ?? (p.year ? `${String(p.year).padStart(4, '0')}-01-01` : '');
const uploaded = (a: P, b: P) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id);
const byTaken = (direction: 1 | -1) => (a: P, b: P) => {
  const ka = takenKey(a);
  const kb = takenKey(b);
  if (!ka || !kb) return (ka ? -1 : 0) - (kb ? -1 : 0) || uploaded(a, b); // undated last, either way
  return direction * kb.localeCompare(ka) || uploaded(a, b);
};
export const newest = [...photos].sort(byTaken(1));
export const oldest = [...photos].sort(byTaken(-1));
export const favourites = newest.filter((p) => p.favorite);
export const PAGE_SIZE = 36;

/** The country with the most photos: a filter that is guaranteed to match. */
export const topCountry = (() => {
  const counts = new Map<string, number>();
  for (const p of photos) if (p.country) counts.set(p.country, (counts.get(p.country) ?? 0) + 1);
  const [id, count] = [...counts].sort((a, b) => b[1] - a[1])[0]!;
  return {id, count};
})();
