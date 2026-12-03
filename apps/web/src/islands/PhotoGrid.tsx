/**
 * Masonry grid whose tiles open the photo dialog.
 *
 * Layout is pure CSS (see .masonry in site.css): each photo spans
 * round(100 × height ÷ width) rows, so the server-rendered HTML is already
 * the final layout and DOM order equals reading order.
 *
 * Every tile is a real link to the photo's own page. With JavaScript a plain
 * click opens that page as a dialog instead, and the address bar shows the
 * photo's URL while it is open:
 *
 *   open            pushState(/photos/<id>/)     one history entry
 *   arrows          replaceState(/photos/<id>/)  no extra entries
 *   close, Escape   history.back()               back to the list URL
 *   browser Back    closes the dialog            same path as above
 *
 * Closing is always driven by the popstate event, so the button, Escape and
 * the browser's own Back button behave identically.
 */
import {Suspense, lazy, useCallback, useEffect, useRef, useState} from 'react';
import {
  DATA_SAVER, FULL_QUALITY, fallbackUrl, localize, srcset, taxonomyLabel,
  type Lang, type Localized, type PhotoCard, type Taxonomy,
} from '@portfolio/content/client';

// The dialog is not needed to browse, so it loads on demand: warmed up when
// a tile is hovered or focused.
const loadViewer = () => import('./PhotoViewer');
const PhotoViewer = lazy(loadViewer);

const SIZES = {
  grid: '(min-width: 72em) 25vw, (min-width: 44em) 33vw, 50vw',
  gallery: '(min-width: 44em) 33vw, 50vw',
  lead: '(min-width: 44em) 66vw, 100vw',
};
/** A landscape photo wide enough to carry a gallery as its lead image. */
const LEAD_MIN_RATIO = 1.2;

export interface PhotoGridProps {
  /** Photos shown as tiles. */
  photos: PhotoCard[];
  /** Photos the dialog steps through (defaults to the tiles). */
  viewerPhotos?: PhotoCard[];
  /** Index of the first tile within viewerPhotos. */
  viewerOffset?: number;
  lang: Lang;
  taxonomy: Taxonomy;
  /** Photo id → galleries it is in, shown in the dialog's details. */
  membership?: Record<string, {slug: string; title: Localized}[]>;
  /**
   * 'gallery' is for small curated sets: larger photos (three columns at
   * most), tighter gaps, softened corners, and the first photo shown as a
   * lead image two columns wide when it is a landscape shot.
   */
  variant?: 'grid' | 'gallery';
  /**
   * The gallery these photos are shown in. Photo links then carry
   * ?gallery=<slug>, so the photo's own page (a reload, a shared link, no
   * JavaScript) can keep "previous" and "next" within the gallery.
   */
  gallery?: string;
  /** Called after the dialog has closed, with the index it was on. */
  onViewerClose?: (index: number) => void;
  label: string;
}

export function place(p: PhotoCard, taxonomy: Taxonomy, lang: Lang): string {
  const country = p.country ? taxonomyLabel(taxonomy, 'countries', p.country, lang) : '';
  return [p.region, country].filter(Boolean).join(', ');
}

const photoPath = (lang: Lang, id: string, gallery?: string) => `/${lang}/photos/${id}/${gallery ? `?gallery=${gallery}` : ''}`;
const idFromPath = (pathname: string) => /^\/(?:en|pl)\/photos\/([a-z0-9-]+)\/$/.exec(pathname)?.[1];

export default function PhotoGrid({photos, viewerPhotos, viewerOffset = 0, lang, taxonomy, membership, variant = 'grid', gallery, onViewerClose, label}: PhotoGridProps) {
  const all = viewerPhotos ?? photos;
  const [open, setOpen] = useState<number | null>(null);
  const [origin, setOrigin] = useState<{x: number; y: number}>();
  const grid = useRef<HTMLUListElement>(null);
  // Set once the grid is interactive; lets tests wait instead of racing hydration.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  // Mirrors of state for event handlers that must not be re-bound.
  const openRef = useRef<number | null>(null);
  const allRef = useRef(all);
  const closeRef = useRef(onViewerClose);
  const focusAfterClose = useRef<string | null>(null);
  openRef.current = open;
  allRef.current = all;
  closeRef.current = onViewerClose;

  const show = useCallback(
    (index: number, from?: {x: number; y: number}) => {
      const photo = allRef.current[index];
      if (!photo) return;
      const url = photoPath(lang, photo.id, gallery);
      if (openRef.current === null) {
        setOrigin(from);
        history.pushState({viewer: true}, '', url);
      } else {
        history.replaceState({viewer: true}, '', url);
      }
      setOpen(index);
    },
    [lang, gallery],
  );

  // The URL is the source of truth for whether the dialog is open.
  useEffect(() => {
    const sync = () => {
      const id = idFromPath(window.location.pathname);
      const index = id ? allRef.current.findIndex((p) => p.id === id) : -1;
      if (index >= 0) {
        setOpen(index); // forward navigation back into a photo
        return;
      }
      const last = openRef.current;
      if (last === null) return;
      focusAfterClose.current = allRef.current[last]?.id ?? null;
      setOpen(null);
      closeRef.current?.(last);
    };
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  // Return focus to the tile of the photo last viewed, even if the grid
  // re-paged in the meantime (the effect re-runs when the tiles change).
  useEffect(() => {
    const id = focusAfterClose.current;
    if (open !== null || !id) return;
    const tile = grid.current?.querySelector<HTMLAnchorElement>(`a[data-photo="${id}"]`);
    if (tile) {
      tile.focus();
      focusAfterClose.current = null;
    }
  }, [open, photos]);

  return (
    <div className={variant === 'gallery' ? 'masonry masonry--gallery' : 'masonry'} data-ready={ready || undefined}>
      <ul className="masonry__grid" aria-label={label} ref={grid}>
        {photos.map((p, i) => {
          const title = localize(p.title, lang);
          const where = place(p, taxonomy, lang);
          const ratio = p.image.width / p.image.height;
          // Only the first tile can be wide: anywhere else it would leave holes.
          const lead = variant === 'gallery' && i === 0 && ratio >= LEAD_MIN_RATIO;
          const span = Math.round(((lead ? 200 : 100) * p.image.height) / p.image.width);
          const sizes = lead ? SIZES.lead : SIZES[variant];
          const maxWidth = lead ? 1920 : FULL_QUALITY.grid;
          const saverWidth = lead ? 800 : DATA_SAVER.grid;
          return (
            <li key={p.id} className={lead ? 'masonry__item masonry__item--lead' : 'masonry__item'} style={{'--span': span} as React.CSSProperties}>
              <a
                className="masonry__link"
                href={photoPath(lang, p.id, gallery)}
                data-photo={p.id}
                onPointerEnter={loadViewer}
                onFocus={loadViewer}
                onClick={(e) => {
                  // Keep modified clicks (new tab, etc.) as normal links.
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  const box = e.currentTarget.getBoundingClientRect();
                  show(viewerOffset + i, {x: box.left + box.width / 2, y: box.top + box.height / 2});
                }}
              >
                <picture className="pic" style={{'--dom': p.image.dominant, backgroundImage: `url(${p.image.lqip})`} as React.CSSProperties}>
                  <source
                    type="image/avif"
                    srcSet={srcset(p.id, p.image, 'avif', {maxWidth})}
                    data-saver-srcset={srcset(p.id, p.image, 'avif', {maxWidth: saverWidth})}
                    sizes={sizes}
                  />
                  <source
                    type="image/webp"
                    srcSet={srcset(p.id, p.image, 'webp', {maxWidth})}
                    data-saver-srcset={srcset(p.id, p.image, 'webp', {maxWidth: saverWidth})}
                    sizes={sizes}
                  />
                  <img src={fallbackUrl(p.id, p.image)} alt={title} width={p.image.width} height={p.image.height} loading={lead ? 'eager' : 'lazy'} decoding="async" />
                </picture>
                <span className="masonry__caption" aria-hidden="true">
                  <span>{title}</span>
                  {where && <small>{where}</small>}
                </span>
              </a>
            </li>
          );
        })}
      </ul>
      {open !== null && all[open] && (
        <Suspense fallback={null}>
          <PhotoViewer
            photos={all}
            index={open}
            origin={origin}
            lang={lang}
            taxonomy={taxonomy}
            membership={membership}
            onNavigate={show}
            onClose={() => history.back()}
          />
        </Suspense>
      )}
    </div>
  );
}
