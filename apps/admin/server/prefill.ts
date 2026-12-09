/**
 * Suggested titles, descriptions and tags for a gallery that was just brought in.
 *
 * Two halves, so that whoever writes the suggestions (an agent looking at the
 * photos, or a person) never edits content files directly:
 *
 *   listForPrefill   what there is to describe, and the tags already in use
 *   applyPrefill     writes a file of suggestions through the panel's own API
 *
 * Suggestions are a starting point for the owner. They only ever go onto
 * hidden photos, and never over text the owner has already written. A hidden
 * photo's address follows its title, so a suggested title also gives the
 * photo a readable address in place of "gallery-3".
 */
import {join} from 'node:path';
import type {Hono} from 'hono';
import {FALLBACK_WIDTH, resolveGallery, slugify, widthsFor, type Gallery, type Photo} from '@portfolio/content';
import {paths} from '@portfolio/content/node';

const HOST = {host: '127.0.0.1'};

async function call<T>(app: Hono, path: string, init: RequestInit = {}): Promise<T> {
  const res = await app.request(path, {...init, headers: {...HOST, ...(init.headers as Record<string, string> | undefined)}});
  const body = (await res.json().catch(() => ({}))) as {message?: string; issues?: {path: string; message: string}[]};
  if (!res.ok) throw new Error([body.message ?? `${path} answered ${res.status}`, ...(body.issues ?? []).map((i) => `${i.path}: ${i.message}`)].join(' · '));
  return body as T;
}

async function galleryPhotos(app: Hono, slug: string): Promise<{gallery: Gallery; photos: Photo[]}> {
  const gallery = await call<Gallery>(app, `/api/galleries/${slug}`);
  return {gallery, photos: resolveGallery(gallery, await call<Photo[]>(app, '/api/photos'))};
}

/** True while a photo still carries the title it was given at upload ("Lofoten 3"). */
const hasUploadTitle = (photo: Photo, gallery: Gallery) => new RegExp(`^${gallery.title.en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\d+$`).test(photo.title.en);

export interface PrefillListing {
  gallery: {slug: string; title: string};
  /** Tags, types and countries already used on the site: prefer these to new ones. */
  vocabulary: {types: string[]; countries: string[]; tags: string[]};
  photos: {
    id: string;
    /** A file to look at: about 1280px wide. */
    view: string;
    title: string;
    takenAt?: string;
    country?: string;
    region?: string;
    tags: string[];
    /** Why a suggestion would not be applied to this photo, if so. */
    skip?: string;
  }[];
}

export async function listForPrefill(app: Hono, slug: string): Promise<PrefillListing> {
  const {gallery, photos} = await galleryPhotos(app, slug);
  const facets = await call<{types: {id: string}[]; countries: {id: string}[]; tags: {id: string}[]}>(app, '/api/facets');
  return {
    gallery: {slug: gallery.slug, title: gallery.title.en},
    vocabulary: {types: facets.types.map((t) => t.id), countries: facets.countries.map((t) => t.id), tags: facets.tags.map((t) => t.id)},
    photos: photos.map((p) => ({
      id: p.id,
      view: join(paths.media, p.id, `${Math.min(FALLBACK_WIDTH, widthsFor(p.image).at(-1)!)}.jpg`),
      title: p.title.en,
      ...(p.takenAt ? {takenAt: p.takenAt} : {}),
      ...(p.country ? {country: p.country} : {}),
      ...(p.region ? {region: p.region} : {}),
      tags: p.tags,
      ...(p.published ? {skip: 'already published'} : !hasUploadTitle(p, gallery) ? {skip: 'already has a title of its own'} : {}),
    })),
  };
}

export interface Suggestion {
  title?: {en: string; pl?: string};
  description?: {en?: string; pl?: string};
  tags?: string[];
  region?: string;
}
export interface PrefillResult {
  applied: string[];
  skipped: {id: string; reason: string}[];
  /** Photos whose address changed with their new title (a hidden photo's address follows its title): old → new. */
  renamed: Record<string, string>;
}

/**
 * Applies suggestions keyed by photo id. Refuses the whole file, before
 * writing anything, if it names a photo that is not in the gallery.
 * Tags are added to the ones a photo already has.
 */
export async function applyPrefill(app: Hono, slug: string, suggestions: Record<string, Suggestion>, opts: {overwrite?: boolean} = {}): Promise<PrefillResult> {
  const {gallery, photos} = await galleryPhotos(app, slug);
  const byId = new Map(photos.map((p) => [p.id, p]));
  const strangers = Object.keys(suggestions).filter((id) => !byId.has(id));
  if (strangers.length > 0) throw new Error(`Not in the gallery "${gallery.title.en}": ${strangers.join(', ')}. Nothing was changed.`);
  for (const [id, s] of Object.entries(suggestions)) {
    if (s.title && !s.title.en?.trim()) throw new Error(`${id}: a suggested title needs English text. Nothing was changed.`);
  }
  const result: PrefillResult = {applied: [], skipped: [], renamed: {}};
  for (const [id, s] of Object.entries(suggestions)) {
    const photo = byId.get(id)!;
    if (photo.published) {
      result.skipped.push({id, reason: 'already published'});
      continue;
    }
    if (!opts.overwrite && !hasUploadTitle(photo, gallery)) {
      result.skipped.push({id, reason: 'already has a title of its own'});
      continue;
    }
    const clean = (text?: string) => text?.trim() || undefined;
    const next: Photo = {
      ...photo,
      ...(s.title ? {title: {en: s.title.en.trim(), ...(clean(s.title.pl) ? {pl: clean(s.title.pl)} : {})}} : {}),
      ...(s.description ? {description: {en: clean(s.description.en) ?? '', ...(clean(s.description.pl) ? {pl: clean(s.description.pl)} : {})}} : {}),
      ...(clean(s.region) && !photo.region ? {region: clean(s.region)} : {}),
      tags: [...new Set([...photo.tags, ...(s.tags ?? []).map(slugify).filter(Boolean)])],
    };
    const saved = await call<Photo>(app, `/api/photos/${id}`, {method: 'PUT', headers: {'content-type': 'application/json'}, body: JSON.stringify(next)});
    result.applied.push(id);
    if (saved.id !== id) result.renamed[id] = saved.id;
  }
  return result;
}
