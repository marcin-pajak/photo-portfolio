import type {Lang, PhotoCard, Taxonomy} from '@portfolio/content/client';
import PhotoGrid from './PhotoGrid';
import {Island} from './shared';

/** Island entry for gallery pages: the grid and viewer, without filters. */
export default function GalleryGrid(props: {photos: PhotoCard[]; lang: Lang; taxonomy: Taxonomy; label: string}) {
  return (
    <Island lang={props.lang}>
      <PhotoGrid {...props} />
    </Island>
  );
}
