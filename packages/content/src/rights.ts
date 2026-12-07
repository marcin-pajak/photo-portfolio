/**
 * Who a photograph belongs to and on what terms, in one place, so the image
 * files, the pages and the data for search engines all say the same thing.
 * No zod here: the browser bundle may import it.
 */

/** Where the site states its terms of use (the About page's Copyright section). */
export const RIGHTS_PATH = '/en/about/#copyright';
/** Where permission to use a photograph can be asked for (the About page's Contact section). */
export const LICENSING_PATH = '/en/about/#contact-heading';

/** The terms, in the words that travel inside each image file. */
export const USAGE_TERMS =
  'All rights reserved. No use of any kind, commercial or non-commercial, without written permission. Not to be used to train or develop artificial-intelligence systems.';

/**
 * IPTC "Data Mining" value (PLUS vocabulary): mining and AI training are
 * prohibited, indexing by search engines is not.
 */
export const DATA_MINING = 'http://ns.useplus.org/ldf/vocab/DMI-PROHIBITED-EXCEPTSEARCHENGINEINDEXING';

export interface Rights {
  /** The photographer. */
  creator: string;
  /** "© 2024 Name. All rights reserved." */
  notice: string;
  /** Absolute address of the site's terms, when the site has a public address. */
  statementUrl?: string;
  /** Absolute address for asking permission. */
  licensingUrl?: string;
  /** False for a photograph credited to someone else, whose own licence applies. */
  own: boolean;
}

interface PhotoLike {
  year?: number;
  credit?: {author?: string; license?: string; licenseUrl?: string};
}
interface SiteLike {
  name: string;
  url?: string;
}

/** A public address only: a local one must not be written into files that leave the machine. */
function publicBase(url?: string): string | undefined {
  if (!url || !/^https:\/\//i.test(url) || /\/\/(localhost|127\.|\[::1\])/i.test(url)) return undefined;
  return url.replace(/\/+$/, '');
}

export function rightsFor(photo: PhotoLike, site: SiteLike): Rights {
  const credited = photo.credit?.author?.trim();
  const year = photo.year ? `${photo.year} ` : '';
  // Someone else's photograph under its own licence: name them and their terms, claim nothing more.
  if (credited && photo.credit?.license) {
    return {creator: credited, notice: `© ${year}${credited}. ${photo.credit.license}.`, statementUrl: photo.credit.licenseUrl, own: false};
  }
  const creator = credited || site.name;
  const base = publicBase(site.url);
  return {
    creator,
    notice: `© ${year}${creator}. All rights reserved.`,
    statementUrl: base ? `${base}${RIGHTS_PATH}` : undefined,
    licensingUrl: base ? `${base}${LICENSING_PATH}` : undefined,
    own: true,
  };
}
