/**
 * Plain constants and helpers with no dependencies. Kept apart from the zod
 * schemas so browser bundles (the public site's islands) never ship the
 * validation library: they import types only, which cost nothing at runtime.
 */
import type {Facets, OptionalLocalized, ImageMeta, Photo, Taxonomy, TaxonomyKind} from './schema.ts';

export const LANGS = ['en', 'pl'] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = 'en';

export const SORTS = ['newest', 'oldest', 'year-desc', 'year-asc', 'title'] as const;

export const EMPTY_FACETS: Facets = {
  types: [],
  countries: [],
  tags: [],
  years: [],
  color: null,
  favorites: false,
};

/** The compact photo shape shipped to the browser for filtering. */
export type PhotoCard = Pick<
  Photo,
  'id' | 'title' | 'types' | 'country' | 'region' | 'year' | 'color' | 'tags' | 'favorite' | 'createdAt'
> & Partial<Pick<Photo, 'print'>> & {description?: OptionalLocalized; image: ImageMeta; exif?: Photo['exif']; credit?: Photo['credit']};

export function toCard(p: Photo): PhotoCard {
  const card: PhotoCard = {
    id: p.id,
    title: p.title,
    types: p.types,
    country: p.country,
    region: p.region,
    year: p.year,
    color: p.color,
    tags: p.tags,
    favorite: p.favorite,
    createdAt: p.createdAt,
    image: p.image,
  };
  if (p.description.en || p.description.pl) card.description = p.description;
  // Camera details come in two parts, each with its own switch. A hidden part
  // never leaves the build: it is not sent to the browser at all.
  if (p.exif) {
    const {camera, lens, ...settings} = p.exif;
    const shown = {...(p.showCamera ? {camera, lens} : {}), ...(p.showSettings ? settings : {})};
    const kept = Object.fromEntries(Object.entries(shown).filter(([, v]) => v !== undefined));
    if (Object.keys(kept).length > 0) card.exif = kept;
  }
  if (p.print) card.print = true;
  if (p.credit?.author || p.credit?.source) card.credit = p.credit;
  return card;
}

/** Picks the text for a language, falling back to English. */
export function localize(text: {en?: string; pl?: string} | undefined, lang: Lang): string {
  if (!text) return '';
  return (lang === 'pl' ? text.pl?.trim() || text.en : text.en) ?? '';
}

/** Turns free text ("Zakopane, Poland") into an id ("zakopane-poland"). */
export function slugify(input: string): string {
  // Letters that do not decompose into a base letter plus an accent.
  const map: Record<string, string> = {ł: 'l', ø: 'o', đ: 'd', ß: 'ss', æ: 'ae', œ: 'oe', þ: 'th', ð: 'd'};
  return (
    input
      .toLowerCase()
      .replace(/[łøđßæœþð]/g, (c) => map[c] ?? c)
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 80)
      // Trim last: cutting at 80 characters can leave a dash at the end.
      .replace(/^-+|-+$/g, '')
  );
}

/** "black-and-white" → "Black and white": label for ids without a translation. */
export function humanize(id: string): string {
  const s = id.replace(/-/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function taxonomyLabel(tax: Taxonomy, kind: TaxonomyKind, id: string, lang: Lang): string {
  return localize(tax[kind][id], lang) || humanize(id);
}
