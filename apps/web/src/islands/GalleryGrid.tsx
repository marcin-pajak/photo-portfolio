import type {PhotoGridProps} from './PhotoGrid';
import PhotoGrid from './PhotoGrid';

/**
 * Island entry for gallery pages: the grid and the photo dialog, without
 * filters. It uses no design-system components, so these pages ship only
 * React and this island.
 */
export default function GalleryGrid(props: PhotoGridProps) {
  return <PhotoGrid {...props} />;
}
