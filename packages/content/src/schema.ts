/**
 * Content model — the contract between the back panel (writes), the image
 * pipeline (enriches) and the public site (reads).
 *
 * Phase 1 stores each entity as a JSON file under /content. Phase 2 can swap
 * the storage for a database without touching these shapes.
 */
import {z} from 'zod';

import {EMPTY_FACETS, SORTS} from './model.ts';

/** A slug-like identifier: lowercase letters, digits and dashes. */
export const Id = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, digits and dashes');

/** Text in English (required) with an optional Polish version. */
export const Localized = z.object({
  en: z.string().trim().min(1, 'English text is required'),
  pl: z.string().trim().optional(),
});
export type Localized = z.infer<typeof Localized>;

/** Like Localized, but may be left empty entirely. */
export const OptionalLocalized = z.object({
  en: z.string().trim().default(''),
  pl: z.string().trim().optional(),
});
export type OptionalLocalized = z.infer<typeof OptionalLocalized>;

export const ColorMode = z.enum(['color', 'bw']);
export type ColorMode = z.infer<typeof ColorMode>;

/** A web link. Anything else (javascript:, data:) is refused, since it ends up in an href. */
export const WebUrl = z
  .string()
  .trim()
  .refine((v) => v === '' || /^https?:\/\/\S+$/i.test(v), 'Use a link starting with http:// or https://');

export const Credit = z.object({
  author: z.string().optional(),
  license: z.string().optional(),
  licenseUrl: WebUrl.optional(),
  source: WebUrl.optional(),
});

export const Exif = z.object({
  camera: z.string().optional(),
  lens: z.string().optional(),
  focalLength: z.string().optional(),
  aperture: z.string().optional(),
  shutter: z.string().optional(),
  iso: z.number().optional(),
});

/** Fields produced by the image pipeline, never typed in by hand. */
export const ImageMeta = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  /** Tiny blurred preview as a data URI, inlined in the HTML. */
  lqip: z.string(),
  /** Dominant colour, used as the placeholder background. */
  dominant: z.string().regex(/^#[0-9a-f]{6}$/i),
});
export type ImageMeta = z.infer<typeof ImageMeta>;

export const Photo = z.object({
  /** Stable identifier and URL slug. */
  id: Id,
  /** File name of the original inside content/originals. */
  file: z.string().min(1),
  /**
   * Addresses this photo used to have while it was published. They redirect
   * to the current one, so links that were shared or indexed keep working.
   */
  aliases: z.array(Id).default([]),
  title: Localized,
  description: OptionalLocalized.default({en: ''}),
  /** Photography types (taxonomy ids), e.g. landscape, travel. One or more. */
  types: z.array(Id).default([]),
  /** Country (taxonomy id), e.g. italy. */
  country: Id.optional(),
  /** Free-text finer location, e.g. "Dolomites". */
  region: z.string().trim().optional(),
  year: z.number().int().min(1800).max(2200).optional(),
  /**
   * When the photo was taken: "2024-06-18" or "2024-06-18T06:42:10". Read from
   * the file on upload, editable afterwards. It decides the photo's place in
   * "newest first"; when it is set, `year` follows it.
   */
  takenAt: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?)?$/, 'Use a date like 2024-06-18')
    .refine((v) => !Number.isNaN(Date.parse(v.length === 10 ? `${v}T00:00:00Z` : `${v}Z`)), 'That date does not exist')
    .optional(),
  color: ColorMode.default('color'),
  tags: z.array(Id).default([]),
  favorite: z.boolean().default(false),
  /** Unpublished photos stay in the back panel only. */
  published: z.boolean().default(true),
  /** Show which camera and lens were used. The data is kept either way. */
  showCamera: z.boolean().default(true),
  /** Show the exposure settings: focal length, aperture, shutter speed, ISO. */
  showSettings: z.boolean().default(true),
  /** Offered as a print: listed on the Prints page and marked on the photo. */
  print: z.boolean().default(false),
  createdAt: z.string(),
  image: ImageMeta,
  exif: Exif.optional(),
  credit: Credit.optional(),
});
export type Photo = z.infer<typeof Photo>;

export const Sort = z.enum(SORTS);
export type Sort = z.infer<typeof Sort>;

/** The facet part of a filter — shared by the Photos page URL and galleries. */
export const Facets = z.object({
  types: z.array(Id).default([]),
  countries: z.array(Id).default([]),
  tags: z.array(Id).default([]),
  years: z.array(z.number().int()).default([]),
  color: ColorMode.nullable().default(null),
  favorites: z.boolean().default(false),
});
export type Facets = z.infer<typeof Facets>;


/**
 * A gallery is its own entity: a saved filter that keeps itself up to date,
 * plus hand-picked additions, exclusions and (optionally) a manual order.
 */
export const Gallery = z.object({
  slug: Id,
  title: Localized,
  description: OptionalLocalized.default({en: ''}),
  /** Cover photo id; falls back to the first photo of the gallery. */
  cover: Id.optional(),
  /** Saved filter. When no facet is set, only `include` defines the content. */
  filter: Facets.default(EMPTY_FACETS),
  /** Photos added by hand, on top of the filter. */
  include: z.array(Id).default([]),
  /** Photos removed by hand from the filter result. */
  exclude: z.array(Id).default([]),
  sort: Sort.default('newest'),
  /** Photo ids pinned to the front, in this order. */
  pinned: z.array(Id).default([]),
  /** Position on the galleries page (lower first). */
  order: z.number().int().default(0),
  published: z.boolean().default(true),
});
export type Gallery = z.infer<typeof Gallery>;

/** Translated labels for facet values. Values themselves come from photos. */
export const TaxonomyKind = z.enum(['types', 'countries', 'tags']);
export type TaxonomyKind = z.infer<typeof TaxonomyKind>;
export const Taxonomy = z.object({
  types: z.record(Id, Localized).default({}),
  countries: z.record(Id, Localized).default({}),
  tags: z.record(Id, Localized).default({}),
});
export type Taxonomy = z.infer<typeof Taxonomy>;

export const Site = z.object({
  name: z.string().trim().min(1),
  tagline: OptionalLocalized.default({en: ''}),
  /** Public URL, used for canonical links and the sitemap. */
  url: WebUrl.default('http://localhost:4321'),
  home: z.object({
    photo: Id.optional(),
    quote: OptionalLocalized.default({en: ''}),
    quoteAuthor: z.string().trim().default(''),
  }),
  about: z.object({
    photo: Id.optional(),
    heading: OptionalLocalized.default({en: ''}),
    /** Plain text; blank lines separate paragraphs. */
    body: OptionalLocalized.default({en: ''}),
  }),
  contact: z
    .object({
      email: z.string().optional(),
      instagram: z.string().optional(),
      /** 500px profile: a user name or a full profile link. */
      fivehundredpx: z.string().optional(),
    })
    .default({}),
});
export type Site = z.infer<typeof Site>;
