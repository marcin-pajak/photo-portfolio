/**
 * Brings a folder of photos in as a gallery, from the command line or an agent.
 *
 * It goes through the back panel's own API (in process, no server needed), so
 * the result is exactly what dropping the same folder on the Upload screen
 * gives: the same names, sizes, defaults and hidden state. There is one code
 * path, whoever runs it.
 */
import {readdirSync, readFileSync, statSync} from 'node:fs';
import {basename, extname, join, relative} from 'node:path';
import type {Hono} from 'hono';
import {slugify, type Gallery, type Photo} from '@portfolio/content';

const IMAGE_NAME = /\.(jpe?g|png|webp|tiff?|avif|heic|heif)$/i;
const HOST = {host: '127.0.0.1'};
const TYPES: Record<string, string> = {'.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.tif': 'image/tiff', '.tiff': 'image/tiff', '.avif': 'image/avif', '.heic': 'image/heic', '.heif': 'image/heif'};

export interface ImportOptions {
  /** Folder holding the photos (sub-folders are read too). */
  folder: string;
  /** Gallery title; the folder's name when not given. */
  title?: string;
  /** Details shared by every photo. */
  types?: string[];
  country?: string;
  tags?: string[];
  /** Add to a gallery that already has photos (numbering carries on). Refused otherwise. */
  append?: boolean;
  /** Only report what would happen. */
  dryRun?: boolean;
}

export interface ImportResult {
  gallery: {slug: string; title: string; created: boolean};
  photos: {source: string; id?: string; error?: string}[];
  dryRun: boolean;
}

/** Image files under a folder, in the order they are numbered: by name, numbers compared as numbers. */
export function photosIn(folder: string): string[] {
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      if (name.startsWith('.')) continue;
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (IMAGE_NAME.test(name)) found.push(path);
    }
  };
  walk(folder);
  return found.sort((a, b) => basename(a).localeCompare(basename(b), 'en', {numeric: true, sensitivity: 'base'}));
}

async function call<T>(app: Hono, path: string, init: RequestInit = {}): Promise<T> {
  const res = await app.request(path, {...init, headers: {...HOST, ...(init.headers as Record<string, string> | undefined)}});
  const body = (await res.json().catch(() => ({}))) as {message?: string};
  if (!res.ok) throw new Error(body.message ?? `${path} answered ${res.status}`);
  return body as T;
}

export async function importGallery(app: Hono, opts: ImportOptions): Promise<ImportResult> {
  if (!statSync(opts.folder, {throwIfNoEntry: false})?.isDirectory()) throw new Error(`Not a folder: ${opts.folder}`);
  const files = photosIn(opts.folder);
  if (files.length === 0) throw new Error(`No photos found in ${opts.folder}`);
  const title = (opts.title ?? basename(opts.folder)).trim();
  const slug = slugify(title);
  if (!slug) throw new Error(`"${title}" cannot be turned into a gallery address. Give a title.`);

  const galleries = await call<Gallery[]>(app, '/api/galleries');
  const existing = galleries.find((g) => g.slug === slug);
  // Running the same import twice must not quietly double a gallery.
  if (existing && !opts.append) {
    const taken = (await call<Photo[]>(app, '/api/photos')).some((p) => existing.include.includes(p.id));
    if (taken) throw new Error(`The gallery "${existing.title.en}" (${slug}) already has photos. Add --append to put these after them.`);
  }
  const result: ImportResult = {
    gallery: {slug, title: existing?.title.en ?? title, created: !existing},
    photos: files.map((f) => ({source: relative(opts.folder, f)})),
    dryRun: !!opts.dryRun,
  };
  if (opts.dryRun) return result;

  if (!existing) {
    const order = galleries.reduce((max, g) => Math.max(max, g.order), -1) + 1;
    await call(app, '/api/galleries', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({slug, title: {en: title}, published: false, order})});
  }
  const defaults = {
    ...(opts.types?.length ? {types: opts.types.map(slugify)} : {}),
    ...(opts.country ? {country: slugify(opts.country)} : {}),
    ...(opts.tags?.length ? {tags: opts.tags.map(slugify)} : {}),
  };
  for (const [i, path] of files.entries()) {
    const form = new FormData();
    form.append('file', new File([readFileSync(path)], basename(path), {type: TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream'}));
    form.append('gallery', slug);
    if (Object.keys(defaults).length > 0) form.append('defaults', JSON.stringify(defaults));
    try {
      result.photos[i]!.id = (await call<Photo>(app, '/api/photos', {method: 'POST', body: form})).id;
    } catch (err) {
      result.photos[i]!.error = (err as Error).message;
    }
  }
  return result;
}
