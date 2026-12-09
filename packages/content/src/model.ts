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
  'id' | 'title' | 'types' | 'country' | 'region' | 'year' | 'takenAt' | 'color' | 'tags' | 'favorite' | 'createdAt'
> & Partial<Pick<Photo, 'print'>> & {description?: OptionalLocalized; image: ImageMeta; exif?: Photo['exif']; credit?: Photo['credit']};

export function toCard(p: Photo): PhotoCard {
  const card: PhotoCard = {
    id: p.id,
    title: p.title,
    types: p.types,
    country: p.country,
    region: p.region,
    year: p.year,
    takenAt: p.takenAt,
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

/** The sort menu's choices. The two year orders still work in old links and saved galleries. */
export const SORT_CHOICES = ['newest', 'oldest', 'title'] as const;

/**
 * When a photo was taken, as a sortable string, or '' when nothing is known.
 * The full date if there is one, otherwise the start of its year. The time a
 * photo was uploaded plays no part.
 */
export function takenKey(p: Pick<Photo, 'takenAt' | 'year'>): string {
  if (p.takenAt) return p.takenAt;
  return p.year ? `${String(p.year).padStart(4, '0')}-01-01` : '';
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

/**
 * Old photo addresses and where they lead now, for every language: the
 * site's redirects. Only published photos: a hidden one has no page to lead to.
 */
export function photoRedirects(
  photos: readonly {id: string; aliases?: readonly string[]; published?: boolean}[],
  langs: readonly string[],
): Record<string, string> {
  const current = new Set(photos.map((p) => p.id));
  const out: Record<string, string> = {};
  for (const p of photos) {
    if (p.published === false) continue;
    for (const old of p.aliases ?? []) {
      // An address that a photo has taken since is that photo's, not a redirect.
      if (current.has(old)) continue;
      for (const lang of langs) out[`/${lang}/photos/${old}/`] = `/${lang}/photos/${p.id}/`;
    }
  }
  return out;
}
