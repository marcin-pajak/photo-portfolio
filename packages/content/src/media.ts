/**
 * Responsive image contract: which sizes exist and how to address them.
 * The pipeline (node/images.ts) writes these files; the site reads them.
 */
import type {ImageMeta} from './schema.ts';

/** Widths generated for every photo (never upscaled past the original). */
export const WIDTHS = [400, 800, 1280, 1920, 2560] as const;
export const FORMATS = ['avif', 'webp'] as const;
export type Format = (typeof FORMATS)[number];
/** One JPEG is kept for social cards and very old browsers. */
export const FALLBACK_WIDTH = 1280;

export const MEDIA_BASE = '/media';

export function widthsFor(image: Pick<ImageMeta, 'width'>): number[] {
  const fit = WIDTHS.filter((w) => w <= image.width);
  // Small originals still get one rendition at their native width.
  return fit.length > 0 ? [...fit] : [image.width];
}

export function mediaUrl(id: string, width: number, format: Format | 'jpg'): string {
  return `${MEDIA_BASE}/${id}/${width}.${format}`;
}

export function fallbackUrl(id: string, image: Pick<ImageMeta, 'width'>): string {
  return mediaUrl(id, Math.min(FALLBACK_WIDTH, widthsFor(image).at(-1)!), 'jpg');
}

export interface SrcsetOptions {
  /** Largest width to offer. Data-saver mode lowers this. */
  maxWidth?: number;
}

export function srcset(id: string, image: Pick<ImageMeta, 'width'>, format: Format, opts: SrcsetOptions = {}): string {
  const all = widthsFor(image);
  const capped = all.filter((w) => w <= (opts.maxWidth ?? Infinity));
  const widths = capped.length > 0 ? capped : [all[0]!];
  return widths.map((w) => `${mediaUrl(id, w, format)} ${w}w`).join(', ');
}

/** Caps applied when the visitor asks for reduced data usage. */
export const DATA_SAVER = {grid: 400, lightbox: 1280, hero: 1280} as const;
export const FULL_QUALITY = {grid: 1280, lightbox: 2560, hero: 2560} as const;
