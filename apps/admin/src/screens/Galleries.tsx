import {useMemo} from 'react';
import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Spinner} from '@astryxdesign/core/Spinner';
import {Text} from '@astryxdesign/core/Text';
import {galleryCover, hasFacets, resolveGallery, type Gallery, type Photo} from '@portfolio/content';
import {api} from '../api.ts';
import {navigate} from '../router.ts';
import {GalleryIcon, Page, PhotoThumb, useLoad} from '../ui.tsx';

/** One-line summary of how a gallery is defined. */
export function describeGallery(g: Gallery): string {
  const f = g.filter;
  const parts = [...f.types, ...f.countries, ...f.tags, ...f.years.map(String)];
  if (f.color) parts.push(f.color === 'bw' ? 'black & white' : 'colour');
  if (f.favorites) parts.push('favourites');
  const rule = hasFacets(f) || f.favorites ? `Filter: ${parts.join(', ')}` : 'Hand-picked';
  const extras = [g.include.length ? `+${g.include.length} added` : '', g.exclude.length ? `−${g.exclude.length} removed` : ''].filter(Boolean).join(', ');
  return extras ? `${rule} · ${extras}` : rule;
}

export function Galleries() {
  const galleries = useLoad(() => api.galleries(), []);
  const photos = useLoad(() => api.photos(), []);
  const published = useMemo<Photo[]>(() => (photos.data ?? []).filter((p) => p.published), [photos.data]);
  const list = galleries.data ?? [];

  return (
    <Page
      title="Galleries"
      description="A gallery is a saved filter that keeps itself up to date, plus photos you add or remove by hand. Each has its own shareable link."
      actions={<Button label="New gallery" variant="primary" onClick={() => navigate('/galleries/new')} />}
    >
      {galleries.error ? <Banner status="error" title="Could not load galleries" description={galleries.error} /> : null}
      {!galleries.data && !galleries.error ? <Spinner label="Loading galleries" /> : null}
      {galleries.data && list.length === 0 ? (
        <EmptyState title="No galleries yet" description="Group photos by place or theme, e.g. Iceland or Dolomites." actions={<Button label="New gallery" variant="primary" onClick={() => navigate('/galleries/new')} />} />
      ) : null}
      {list.length > 0 ? (
        <ul className="photo-grid" aria-label="Galleries" style={{gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))'}}>
          {list.map((g) => {
            const resolved = resolveGallery(g, published);
            const cover = galleryCover(g, resolved);
            return (
              <li key={g.slug} className={`photo-card ${g.published ? '' : 'is-hidden'}`}>
                <a className="photo-card-link" href={`#/galleries/${g.slug}`} aria-label={`Edit gallery ${g.title.en}`}>
                  {cover ? (
                    <PhotoThumb photo={cover} className="gallery-cover" />
                  ) : (
                    <span className="gallery-cover-empty">
                      <GalleryIcon />
                    </span>
                  )}
                </a>
                {g.published ? null : (
                  <span className="photo-card-badges">
                    <Badge label="Hidden" variant="warning" />
                  </span>
                )}
                <div className="photo-card-body">
                  <span className="photo-card-text">
                    <Text weight="medium" maxLines={1}>
                      {g.title.en}
                    </Text>
                    <Text type="supporting" color="secondary" maxLines={1}>
                      {resolved.length} {resolved.length === 1 ? 'photo' : 'photos'} · {describeGallery(g)}
                    </Text>
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
    </Page>
  );
}
