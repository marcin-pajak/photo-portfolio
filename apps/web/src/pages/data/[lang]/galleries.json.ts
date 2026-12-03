/**
 * The photos of every gallery, in order, as a small JSON file per language.
 * A photo page opened from a gallery (?gallery=<slug>) reads it to offer
 * "previous" and "next" within that gallery instead of the whole archive.
 */
import type {APIRoute} from 'astro';
import {LANGS, localize, type Lang} from '@portfolio/content/client';
import {resolvedGalleries} from '../../../lib/content';

export function getStaticPaths() {
  return LANGS.map((lang) => ({params: {lang}}));
}

export const GET: APIRoute = ({params}) => {
  const lang = params.lang as Lang;
  const data = Object.fromEntries(
    resolvedGalleries(lang).map(({gallery, photos}) => [
      gallery.slug,
      {title: localize(gallery.title, lang), photos: photos.map((p) => ({id: p.id, title: localize(p.title, lang)}))},
    ]),
  );
  return new Response(JSON.stringify(data), {headers: {'content-type': 'application/json; charset=utf-8'}});
};
