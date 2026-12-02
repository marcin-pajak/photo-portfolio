/**
 * Masonry grid with a fullscreen viewer.
 *
 * Layout is pure CSS (see .masonry in site.css): each photo spans
 * round(100 × height ÷ width) rows, so the server-rendered HTML is already
 * the final layout and DOM order equals reading order.
 *
 * Every tile is a real link to the photo's own page; with JavaScript the
 * click opens the lightbox instead, and the URL hash tracks the open photo
 * so the address bar is always shareable.
 */
import {Suspense, lazy, useCallback, useEffect, useMemo, useState} from 'react';
import type {LightboxMedia} from '@astryxdesign/core/Lightbox';
import {
  DATA_SAVER, FULL_QUALITY, fallbackUrl, localize, mediaUrl, srcset, taxonomyLabel, widthsFor,
  type Lang, type PhotoCard, type Taxonomy,
} from '@portfolio/content/client';
import {useDataSaver} from './shared';

// The viewer is the heaviest part of the page and is not needed to browse,
// so it loads on demand: warmed up when a tile is hovered or focused.
const loadLightbox = () => import('@astryxdesign/core/Lightbox').then((m) => ({default: m.Lightbox}));
const Lightbox = lazy(loadLightbox);

const SIZES = '(min-width: 72em) 25vw, (min-width: 44em) 33vw, 50vw';

export interface PhotoGridProps {
  /** Photos shown as tiles. */
  photos: PhotoCard[];
  /** Photos the viewer steps through (defaults to the tiles). */
  viewerPhotos?: PhotoCard[];
  /** Index of the first tile within viewerPhotos. */
  viewerOffset?: number;
  lang: Lang;
  taxonomy: Taxonomy;
  /** Called when the viewer closes, with the index it was on. */
  onViewerClose?: (index: number) => void;
  label: string;
}

export function place(p: PhotoCard, taxonomy: Taxonomy, lang: Lang): string {
  const country = p.country ? taxonomyLabel(taxonomy, 'countries', p.country, lang) : '';
  return [p.region, country].filter(Boolean).join(', ');
}

/** Smallest rendition that still fills the screen at the device's density. */
function viewerSrc(p: PhotoCard, saver: boolean): string {
  const need = Math.max(window.innerWidth, window.innerHeight) * Math.min(window.devicePixelRatio || 1, 2);
  const cap = saver ? DATA_SAVER.lightbox : FULL_QUALITY.lightbox;
  const widths = widthsFor(p.image).filter((w) => w <= cap);
  const pick = widths.find((w) => w >= need) ?? widths.at(-1) ?? widthsFor(p.image)[0]!;
  return mediaUrl(p.id, pick, 'webp');
}

export default function PhotoGrid({photos, viewerPhotos, viewerOffset = 0, lang, taxonomy, onViewerClose, label}: PhotoGridProps) {
  const all = viewerPhotos ?? photos;
  const saver = useDataSaver();
  const [open, setOpen] = useState<number | null>(null);

  const media = useMemo<LightboxMedia[]>(() => {
    if (open === null) return [];
    return all.map((p) => {
      const where = [place(p, taxonomy, lang), p.year].filter(Boolean).join(' · ');
      const title = localize(p.title, lang);
      return {src: viewerSrc(p, saver), alt: title, caption: where ? `${title} — ${where}` : title};
    });
    // Sources are only needed while the viewer is open.
  }, [all, open === null, saver, lang, taxonomy]);

  const show = useCallback(
    (index: number | null) => {
      setOpen(index);
      const id = index === null ? null : all[index]?.id;
      const url = new URL(window.location.href);
      url.hash = id ? `photo=${id}` : '';
      history.replaceState(history.state, '', url);
    },
    [all],
  );

  // Open the photo named in the URL hash (shared links, reloads).
  useEffect(() => {
    const fromHash = () => {
      const id = /^#photo=([a-z0-9-]+)$/.exec(window.location.hash)?.[1];
      const index = id ? all.findIndex((p) => p.id === id) : -1;
      setOpen(index >= 0 ? index : null);
    };
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
  }, [all]);

  return (
    <div className="masonry">
      <ul className="masonry__grid" aria-label={label}>
        {photos.map((p, i) => {
          const title = localize(p.title, lang);
          const where = place(p, taxonomy, lang);
          const span = Math.round((100 * p.image.height) / p.image.width);
          return (
            <li key={p.id} className="masonry__item" style={{'--span': span} as React.CSSProperties}>
              <a
                className="masonry__link"
                href={`/${lang}/photos/${p.id}/`}
                onPointerEnter={loadLightbox}
                onFocus={loadLightbox}
                onClick={(e) => {
                  // Keep modified clicks (new tab, etc.) as normal links.
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  show(viewerOffset + i);
                }}
              >
                <picture className="pic" style={{'--dom': p.image.dominant, backgroundImage: `url(${p.image.lqip})`} as React.CSSProperties}>
                  <source
                    type="image/avif"
                    srcSet={srcset(p.id, p.image, 'avif', {maxWidth: FULL_QUALITY.grid})}
                    data-saver-srcset={srcset(p.id, p.image, 'avif', {maxWidth: DATA_SAVER.grid})}
                    sizes={SIZES}
                  />
                  <source
                    type="image/webp"
                    srcSet={srcset(p.id, p.image, 'webp', {maxWidth: FULL_QUALITY.grid})}
                    data-saver-srcset={srcset(p.id, p.image, 'webp', {maxWidth: DATA_SAVER.grid})}
                    sizes={SIZES}
                  />
                  <img src={fallbackUrl(p.id, p.image)} alt={title} width={p.image.width} height={p.image.height} loading="lazy" decoding="async" />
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
      {open !== null && media.length > 0 && (
        <Suspense fallback={null}>
        <Lightbox
          isOpen
          media={media}
          index={open}
          hasZoom
          onIndexChange={show}
          onOpenChange={(isOpen) => {
            if (isOpen) return;
            const last = open;
            show(null);
            onViewerClose?.(last);
          }}
        />
        </Suspense>
      )}
    </div>
  );
}
