/**
 * Filter engine — pure functions shared by the public site (browser and build)
 * and the back panel (gallery preview). No I/O here.
 *
 * Semantics (standard faceted search):
 *   - values inside one facet are OR-ed  (type = landscape OR travel)
 *   - facets are AND-ed with each other  (… AND country = Italy AND B&W)
 */
import {EMPTY_FACETS, SORTS, localize, takenKey, type Lang, type PhotoCard} from './model.ts';
import type {Facets, Gallery, Sort} from './schema.ts';

export const PAGE_SIZE = 24;

export interface Query extends Facets {
  sort: Sort;
  page: number;
}

export const DEFAULT_QUERY: Query = {...EMPTY_FACETS, favorites: true, sort: 'newest', page: 1};

type FacetKey = 'types' | 'countries' | 'tags' | 'years' | 'color';

const list = (v: string | null) =>
  (v ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => /^[a-z0-9-]+$/.test(s));

/**
 * URL → query. The Photos page shows favourites when the URL is bare;
 * `show=all` (or any facet) switches to the full archive.
 */
export function parseQuery(params: URLSearchParams): Query {
  const color = params.get('color');
  const sort = params.get('sort') as Sort | null;
  const page = Number.parseInt(params.get('page') ?? '1', 10);
  const q: Query = {
    types: list(params.get('type')),
    countries: list(params.get('country')),
    tags: list(params.get('tag')),
    years: list(params.get('year'))
      .map(Number)
      .filter((n) => Number.isInteger(n)),
    color: color === 'color' || color === 'bw' ? color : null,
    favorites: false,
    // The two year orders are now the same as newest and oldest; old links still work.
    sort: sort && SORTS.includes(sort) ? (sort === 'year-desc' ? 'newest' : sort === 'year-asc' ? 'oldest' : sort) : 'newest',
    page: Number.isFinite(page) && page > 0 ? page : 1,
  };
  const show = params.get('show');
  q.favorites = show === 'favorites' || (show !== 'all' && !hasFacets(q));
  return q;
}

/** Query → URL. Produces the shortest canonical form (defaults are omitted). */
export function toSearchParams(q: Query): URLSearchParams {
  const p = new URLSearchParams();
  const facets = hasFacets(q);
  if (q.favorites && facets) p.set('show', 'favorites');
  if (!q.favorites && !facets) p.set('show', 'all');
  if (q.types.length) p.set('type', q.types.join(','));
  if (q.countries.length) p.set('country', q.countries.join(','));
  if (q.tags.length) p.set('tag', q.tags.join(','));
  if (q.years.length) p.set('year', q.years.join(','));
  if (q.color) p.set('color', q.color);
  if (q.sort !== 'newest') p.set('sort', q.sort);
  if (q.page > 1) p.set('page', String(q.page));
  return p;
}

export function toQueryString(q: Query): string {
  // Commas are safe in a query string and keep shared links readable.
  const s = toSearchParams(q).toString().replace(/%2C/g, ',');
  return s ? `?${s}` : '';
}

export function hasFacets(f: Facets): boolean {
  return f.types.length > 0 || f.countries.length > 0 || f.tags.length > 0 || f.years.length > 0 || f.color !== null;
}

function matchFacet(p: PhotoCard, f: Facets, key: FacetKey): boolean {
  switch (key) {
    case 'types':
      return f.types.length === 0 || f.types.some((t) => p.types.includes(t));
    case 'countries':
      return f.countries.length === 0 || (p.country !== undefined && f.countries.includes(p.country));
    case 'tags':
      return f.tags.length === 0 || f.tags.some((t) => p.tags.includes(t));
    case 'years':
      return f.years.length === 0 || (p.year !== undefined && f.years.includes(p.year));
    case 'color':
      return f.color === null || p.color === f.color;
  }
}

const FACET_KEYS: FacetKey[] = ['types', 'countries', 'tags', 'years', 'color'];

export function matches(p: PhotoCard, f: Facets, skip?: FacetKey): boolean {
  if (f.favorites && !p.favorite) return false;
  return FACET_KEYS.every((k) => k === skip || matchFacet(p, f, k));
}

export function filterPhotos<T extends PhotoCard>(photos: readonly T[], f: Facets): T[] {
  return photos.filter((p) => matches(p, f));
}

/**
 * Orders photos. "Newest" and "oldest" mean when the photo was taken, never
 * when it was uploaded: a 2019 photo added today sits among the 2019 work.
 * Photos with no date at all come last in either direction. Ties (the same
 * moment, or only a year known) fall back to upload order, then to the id,
 * so the order is always the same.
 */
export function sortPhotos<T extends PhotoCard>(photos: readonly T[], sort: Sort, lang: Lang = 'en'): T[] {
  const uploaded = (a: T, b: T) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id);
  const byTaken = (direction: 1 | -1) => (a: T, b: T) => {
    const ka = takenKey(a);
    const kb = takenKey(b);
    if (!ka || !kb) return (ka ? -1 : 0) - (kb ? -1 : 0) || uploaded(a, b); // undated last
    return direction * kb.localeCompare(ka) || uploaded(a, b);
  };
  const out = [...photos];
  switch (sort) {
    case 'newest':
    case 'year-desc':
      return out.sort(byTaken(1));
    case 'oldest':
    case 'year-asc':
      return out.sort(byTaken(-1));
    case 'title':
      return out.sort((a, b) => localize(a.title, lang).localeCompare(localize(b.title, lang), lang) || byTaken(1)(a, b));
  }
}

export interface Page<T> {
  items: T[];
  page: number;
  pages: number;
  total: number;
}

export function paginate<T>(items: readonly T[], page: number, size = PAGE_SIZE): Page<T> {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, page), pages);
  return {items: items.slice((current - 1) * size, current * size), page: current, pages, total: items.length};
}

export function runQuery<T extends PhotoCard>(photos: readonly T[], q: Query, lang: Lang = 'en', size = PAGE_SIZE): Page<T> {
  return paginate(sortPhotos(filterPhotos(photos, q), q.sort, lang), q.page, size);
}

export interface FacetOption<V extends string | number = string> {
  value: V;
  /** Photos you would see if this value were selected, given the other facets. */
  count: number;
  selected: boolean;
}

export interface FacetCounts {
  types: FacetOption[];
  countries: FacetOption[];
  tags: FacetOption[];
  years: FacetOption<number>[];
  color: FacetOption<'color' | 'bw'>[];
  favorites: number;
  all: number;
}

/**
 * Builds the filter options straight from the photos: a value appears as soon
 * as one photo uses it. Counts for a facet ignore that facet's own selection,
 * so options show what choosing them would give, not zero.
 */
export function facetCounts(photos: readonly PhotoCard[], f: Facets): FacetCounts {
  const tally = <V extends string | number>(key: FacetKey, values: (p: PhotoCard) => readonly V[], selected: readonly V[]) => {
    const all = new Set<V>();
    const counts = new Map<V, number>();
    for (const p of photos) {
      const vs = values(p);
      for (const v of vs) all.add(v);
      if (!matches(p, f, key)) continue;
      for (const v of vs) counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    return [...all].map((value) => ({value, count: counts.get(value) ?? 0, selected: selected.includes(value)}));
  };
  const alpha = (a: FacetOption, b: FacetOption) => a.value.localeCompare(b.value);
  return {
    types: tally('types', (p) => p.types, f.types).sort(alpha),
    countries: tally('countries', (p) => (p.country ? [p.country] : []), f.countries).sort(alpha),
    tags: tally('tags', (p) => p.tags, f.tags).sort(alpha),
    years: tally('years', (p) => (p.year ? [p.year] : []), f.years).sort((a, b) => b.value - a.value),
    color: tally<'color' | 'bw'>('color', (p) => [p.color], f.color ? [f.color] : []).sort((a, b) => b.value.localeCompare(a.value)),
    favorites: photos.filter((p) => p.favorite && matches(p, {...f, favorites: false})).length,
    all: photos.filter((p) => matches(p, {...f, favorites: false})).length,
  };
}

/** Resolves a gallery to its photos: filter ∪ include − exclude, sorted, pinned first. */
export function resolveGallery<T extends PhotoCard>(gallery: Gallery, photos: readonly T[], lang: Lang = 'en'): T[] {
  const f = gallery.filter;
  const useFilter = hasFacets(f) || f.favorites;
  const include = new Set(gallery.include);
  const exclude = new Set(gallery.exclude);
  const picked = photos.filter((p) => !exclude.has(p.id) && (include.has(p.id) || (useFilter && matches(p, f))));
  const sorted = sortPhotos(picked, gallery.sort, lang);
  if (gallery.pinned.length === 0) return sorted;
  const rank = new Map(gallery.pinned.map((id, i) => [id, i]));
  const pinned = sorted.filter((p) => rank.has(p.id)).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
  return [...pinned, ...sorted.filter((p) => !rank.has(p.id))];
}

/**
 * A photo moved by hand to a new place in a gallery: returns the new `pinned`
 * list. Only as much of the order as the move needs is pinned (everything up
 * to the moved photo, and whatever was pinned before); the photos after that
 * keep following the gallery's sort order, as will photos added later.
 *
 * `order` is the gallery as it is shown now (see resolveGallery).
 */
export function placeInGallery(order: readonly string[], pinned: readonly string[], id: string, to: number): string[] {
  const from = order.indexOf(id);
  if (from < 0) return [...pinned];
  const next = order.filter((x) => x !== id);
  const at = Math.max(0, Math.min(to, next.length));
  next.splice(at, 0, id);
  if (at === from) return [...pinned];
  // Keep everything up to the moved photo, and up to the last photo that was already pinned.
  const wasPinned = new Set(pinned);
  const lastPinned = next.reduce((last, x, i) => (wasPinned.has(x) ? i : last), -1);
  return next.slice(0, Math.max(at, lastPinned) + 1);
}

export function galleryCover<T extends PhotoCard>(gallery: Gallery, resolved: readonly T[]): T | undefined {
  return resolved.find((p) => p.id === gallery.cover) ?? resolved[0];
}
