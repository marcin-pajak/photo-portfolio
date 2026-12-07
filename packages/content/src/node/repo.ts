/**
 * File-based repository (phase 1 storage).
 *
 *   content/site.json            site settings, home and about
 *   content/taxonomy.json        translated labels for facet values
 *   content/photos/<id>.json     one file per photo
 *   content/galleries/<slug>.json
 *   content/originals/<file>     untouched uploads
 *
 * Every read is validated with the schemas, so a hand-edited file that is
 * wrong fails loudly at build time instead of producing a broken page.
 * Phase 2 replaces this module with a database-backed one of the same shape.
 */
import {existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {humanize} from '../model.ts';
import {Gallery, Id, Photo, Site, Taxonomy, type TaxonomyKind} from '../schema.ts';

function findRoot(): string {
  if (process.env.PORTFOLIO_ROOT) return resolve(process.env.PORTFOLIO_ROOT);
  let dir = dirname(fileURLToPath(import.meta.url));
  for (;;) {
    if (existsSync(join(dir, 'pnpm-workspace.yaml'))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return process.cwd();
    dir = parent;
  }
}

export const ROOT = findRoot();
export const CONTENT_DIR = process.env.PORTFOLIO_CONTENT ? resolve(process.env.PORTFOLIO_CONTENT) : join(ROOT, 'content');
export const paths = {
  site: join(CONTENT_DIR, 'site.json'),
  taxonomy: join(CONTENT_DIR, 'taxonomy.json'),
  photos: join(CONTENT_DIR, 'photos'),
  galleries: join(CONTENT_DIR, 'galleries'),
  originals: join(CONTENT_DIR, 'originals'),
  /** Generated renditions, served by the site at /media. Not committed. */
  media: process.env.PORTFOLIO_MEDIA ? resolve(process.env.PORTFOLIO_MEDIA) : join(ROOT, 'apps/web/public/media'),
};

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, 'utf8'));
}

/** Atomic, pretty-printed write: stable diffs and no half-written files. */
function writeJson(file: string, data: unknown): void {
  mkdirSync(dirname(file), {recursive: true});
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`);
  renameSync(tmp, file);
}

function readDir<T>(dir: string, parse: (raw: unknown, file: string) => T): T[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => {
      try {
        return parse(readJson(join(dir, f)), f);
      } catch (err) {
        throw new Error(`Invalid content file ${join(dir, f)}: ${(err as Error).message}`);
      }
    });
}

// ── Photos ────────────────────────────────────────────────────────────────

export function listPhotos(opts: {includeUnpublished?: boolean} = {}): Photo[] {
  const all = readDir(paths.photos, (raw) => Photo.parse(raw));
  return opts.includeUnpublished ? all : all.filter((p) => p.published);
}

export function getPhoto(id: string): Photo | undefined {
  const file = join(paths.photos, `${id}.json`);
  return existsSync(file) ? Photo.parse(readJson(file)) : undefined;
}

export function savePhoto(input: unknown): Photo {
  const photo = Photo.parse(input);
  writeJson(join(paths.photos, `${photo.id}.json`), photo);
  ensureTaxonomy(photo);
  return photo;
}

/**
 * An address for a photo that nothing else uses: `wanted`, or `wanted-2`,
 * `wanted-3`… Taken means another photo has it now or had it before (its old
 * address still redirects there). The photo's own id and old addresses are free to it.
 */
export function freePhotoId(wanted: string, forId?: string): string {
  const others = listPhotos({includeUnpublished: true}).filter((p) => p.id !== forId);
  const taken = new Set(others.flatMap((p) => [p.id, ...p.aliases]));
  let id = wanted;
  for (let n = 2; taken.has(id); n++) id = `${wanted.slice(0, 76)}-${n}`;
  return id;
}

/**
 * Gives a photo a new address: its entry, its original and its resized files
 * move with it, and every gallery and setting that names it is updated. With
 * `keepOld`, the old address is remembered so that it redirects to the new one.
 */
export function renamePhoto(id: string, nextId: string, opts: {keepOld?: boolean} = {}): Photo {
  const photo = getPhoto(id);
  if (!photo) throw new Error(`Photo not found: ${id}`);
  const to = Id.parse(nextId);
  if (to === id) return photo;
  if (freePhotoId(to, id) !== to) throw new Error(`The address "${to}" is in use by another photo.`);

  // The original keeps its extension and takes the new name, unless a file of that name is in the way.
  const ext = photo.file.includes('.') ? photo.file.slice(photo.file.lastIndexOf('.')) : '';
  let file = photo.file;
  const wantedFile = `${to}${ext}`;
  if (wantedFile !== photo.file && !existsSync(join(paths.originals, wantedFile)) && existsSync(join(paths.originals, photo.file))) {
    renameSync(join(paths.originals, photo.file), join(paths.originals, wantedFile));
    file = wantedFile;
  }
  // The resized files are named by address: move the folder (their fingerprint does not depend on the name).
  const media = join(paths.media, id);
  if (existsSync(media) && !existsSync(join(paths.media, to))) renameSync(media, join(paths.media, to));

  const aliases = [...new Set([...photo.aliases, ...(opts.keepOld ? [id] : [])])].filter((a) => a !== to);
  const moved = savePhoto({...photo, id: to, file, aliases});
  rmSync(join(paths.photos, `${id}.json`), {force: true});

  const swap = (x: string) => (x === id ? to : x);
  for (const g of listGalleries({includeUnpublished: true})) {
    const next = {...g, cover: g.cover ? swap(g.cover) : g.cover, include: g.include.map(swap), exclude: g.exclude.map(swap), pinned: g.pinned.map(swap)};
    if (JSON.stringify(next) !== JSON.stringify(g)) saveGallery(next);
  }
  const site = getSite();
  if (site.home.photo === id || site.about.photo === id) {
    saveSite({...site, home: {...site.home, photo: site.home.photo ? swap(site.home.photo) : undefined}, about: {...site.about, photo: site.about.photo ? swap(site.about.photo) : undefined}});
  }
  return moved;
}

export function deletePhoto(id: string): void {
  const photo = getPhoto(id);
  rmSync(join(paths.photos, `${id}.json`), {force: true});
  rmSync(join(paths.media, id), {recursive: true, force: true});
  if (photo) rmSync(join(paths.originals, photo.file), {force: true});
  // Drop dangling references so galleries and settings stay valid.
  for (const g of listGalleries({includeUnpublished: true})) {
    const cleaned = {
      ...g,
      cover: g.cover === id ? undefined : g.cover,
      include: g.include.filter((x) => x !== id),
      exclude: g.exclude.filter((x) => x !== id),
      pinned: g.pinned.filter((x) => x !== id),
    };
    if (JSON.stringify(cleaned) !== JSON.stringify(g)) saveGallery(cleaned);
  }
  const site = getSite();
  if (site.home.photo === id || site.about.photo === id) {
    saveSite({
      ...site,
      home: {...site.home, photo: site.home.photo === id ? undefined : site.home.photo},
      about: {...site.about, photo: site.about.photo === id ? undefined : site.about.photo},
    });
  }
}

// ── Galleries ─────────────────────────────────────────────────────────────

export function listGalleries(opts: {includeUnpublished?: boolean} = {}): Gallery[] {
  const all = readDir(paths.galleries, (raw) => Gallery.parse(raw)).sort((a, b) => a.order - b.order || a.slug.localeCompare(b.slug));
  return opts.includeUnpublished ? all : all.filter((g) => g.published);
}

export function getGallery(slug: string): Gallery | undefined {
  const file = join(paths.galleries, `${slug}.json`);
  return existsSync(file) ? Gallery.parse(readJson(file)) : undefined;
}

export function saveGallery(input: unknown): Gallery {
  const gallery = Gallery.parse(input);
  writeJson(join(paths.galleries, `${gallery.slug}.json`), gallery);
  return gallery;
}

export function deleteGallery(slug: string): void {
  rmSync(join(paths.galleries, `${slug}.json`), {force: true});
}

// ── Site and taxonomy ─────────────────────────────────────────────────────

const DEFAULT_SITE: Site = Site.parse({name: 'Portfolio', home: {}, about: {}});

export function getSite(): Site {
  return existsSync(paths.site) ? Site.parse(readJson(paths.site)) : DEFAULT_SITE;
}

export function saveSite(input: unknown): Site {
  const site = Site.parse(input);
  writeJson(paths.site, site);
  return site;
}

export function getTaxonomy(): Taxonomy {
  return existsSync(paths.taxonomy) ? Taxonomy.parse(readJson(paths.taxonomy)) : Taxonomy.parse({});
}

export function saveTaxonomy(input: unknown): Taxonomy {
  const parsed = Taxonomy.parse(input);
  const sorted = (rec: Taxonomy[TaxonomyKind]) => Object.fromEntries(Object.entries(rec).sort(([a], [b]) => a.localeCompare(b)));
  const tax: Taxonomy = {types: sorted(parsed.types), countries: sorted(parsed.countries), tags: sorted(parsed.tags)};
  writeJson(paths.taxonomy, tax);
  return tax;
}

/**
 * Categories are dynamic: the first photo that uses a new value creates its
 * label entry (English derived from the id, Polish left for the back panel).
 */
export function ensureTaxonomy(photo: Pick<Photo, 'types' | 'tags' | 'country'>): void {
  const tax = getTaxonomy();
  let changed = false;
  const ensure = (kind: TaxonomyKind, id: string | undefined) => {
    if (!id || tax[kind][id]) return;
    tax[kind][id] = {en: humanize(id)};
    changed = true;
  };
  photo.types.forEach((id) => ensure('types', id));
  photo.tags.forEach((id) => ensure('tags', id));
  ensure('countries', photo.country);
  if (changed) saveTaxonomy(tax);
}
