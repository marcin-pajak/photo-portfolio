/**
 * Build-time content access for the public site. Reads the JSON files once
 * per build through the shared repository, then derives what pages need.
 */
import {
  galleryCover, resolveGallery, toCard, type Gallery, type Lang, type Photo, type PhotoCard, type Site, type Taxonomy,
} from '@portfolio/content/client';
import {getSite, getTaxonomy, listGalleries, listPhotos} from '@portfolio/content/repo'; // storage only: the image pipeline (sharp) is not needed to render pages

interface Content {
  site: Site;
  taxonomy: Taxonomy;
  photos: Photo[];
  cards: PhotoCard[];
  byId: Map<string, Photo>;
  galleries: Gallery[];
}

let cache: Content | undefined;

export function content(): Content {
  // In dev the files change under us (the back panel writes them), so only
  // cache for production builds.
  if (cache && import.meta.env.PROD) return cache;
  const photos = listPhotos();
  cache = {
    site: getSite(),
    taxonomy: getTaxonomy(),
    photos,
    cards: photos.map(toCard),
    byId: new Map(photos.map((p) => [p.id, p])),
    galleries: listGalleries(),
  };
  return cache;
}

export interface ResolvedGallery {
  gallery: Gallery;
  photos: PhotoCard[];
  cover?: PhotoCard;
}

export function resolvedGalleries(lang: Lang): ResolvedGallery[] {
  const {galleries, cards} = content();
  return galleries
    .map((gallery) => {
      const photos = resolveGallery(gallery, cards, lang);
      return {gallery, photos, cover: galleryCover(gallery, photos)};
    })
    .filter((g) => g.photos.length > 0);
}

export type Membership = Record<string, {slug: string; title: Gallery['title']}[]>;

/** Photo id → the galleries it appears in. */
export function membership(lang: Lang): Membership {
  const out: Membership = {};
  for (const {gallery, photos} of resolvedGalleries(lang)) {
    for (const p of photos) (out[p.id] ??= []).push({slug: gallery.slug, title: gallery.title});
  }
  return out;
}
