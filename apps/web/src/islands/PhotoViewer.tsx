/**
 * The photo page as a full-size dialog: the photograph large on one side,
 * its details in a sidebar. Built on the native <dialog>, which provides the
 * focus trap, Escape handling and an inert page behind it.
 *
 * The dialog does not own navigation state. It asks its parent to move or
 * close; the parent keeps the URL in step (see PhotoGrid).
 */
import {useEffect, useRef} from 'react';
import {DATA_SAVER, FULL_QUALITY, fallbackUrl, localize, srcset, type Lang, type Localized, type PhotoCard, type Taxonomy} from '@portfolio/content/client';
import PhotoDetails from '../components/PhotoDetails';
import {ui} from '../i18n/ui';
import './viewer.css';

export interface PhotoViewerProps {
  photos: PhotoCard[];
  index: number;
  /** Viewport point the dialog grows from (the centre of the clicked tile). */
  origin?: {x: number; y: number};
  lang: Lang;
  taxonomy: Taxonomy;
  membership?: Record<string, {slug: string; title: Localized}[]>;
  onNavigate: (index: number) => void;
  onClose: () => void;
}

const SIZES = '(min-width: 62em) calc(100vw - 24rem), 100vw';

const Icon = ({d}: {d: string}) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

export default function PhotoViewer({photos, index, origin, lang, taxonomy, membership, onNavigate, onClose}: PhotoViewerProps) {
  const t = ui(lang).photo;
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const swipe = useRef<{x: number; y: number} | null>(null);
  const photo = photos[index]!;
  const title = localize(photo.title, lang);
  const hasPrev = index > 0;
  const hasNext = index < photos.length - 1;

  // Open as a modal on mount. The page behind becomes inert until it closes.
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (!el.open) el.showModal();
    // Start on Close: the one control every visitor needs, and a safe place
    // for Enter or Space to land.
    closeButton.current?.focus();
    // The reveal is a one-off; drop the mask afterwards so it costs nothing.
    const done = () => el.classList.add('is-settled');
    el.addEventListener('animationend', done, {once: true});
    return () => {
      el.removeEventListener('animationend', done);
      if (el.open) el.close();
    };
  }, []);

  const go = (step: number) => {
    const next = index + step;
    if (next >= 0 && next < photos.length) onNavigate(next);
  };

  return (
    <dialog
      ref={dialog}
      className="viewer"
      aria-labelledby="viewer-title"
      style={origin ? ({'--x': `${origin.x}px`, '--y': `${origin.y}px`} as React.CSSProperties) : undefined}
      // Escape: let the parent close us, so the URL is restored as well.
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => {
        if (e.altKey || e.metaKey || e.ctrlKey) return;
        if (e.key === 'ArrowLeft') go(-1);
        else if (e.key === 'ArrowRight') go(1);
        else return;
        e.preventDefault();
      }}
    >
      <div
        className="viewer__stage"
        onPointerDown={(e) => {
          if (e.pointerType !== 'mouse') swipe.current = {x: e.clientX, y: e.clientY};
        }}
        onPointerUp={(e) => {
          const start = swipe.current;
          swipe.current = null;
          if (!start) return;
          const dx = e.clientX - start.x;
          // A deliberate horizontal swipe, not a tap or a scroll.
          if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(e.clientY - start.y) * 1.5) go(dx < 0 ? 1 : -1);
        }}
      >
        <picture
          // A new element per photo, so each one fades in over its own preview.
          key={photo.id}
          className="pic viewer__pic"
          style={
            {
              '--dom': photo.image.dominant,
              '--ratio': photo.image.width / photo.image.height,
              backgroundImage: `url(${photo.image.lqip})`,
            } as React.CSSProperties
          }
        >
          <source
            type="image/avif"
            srcSet={srcset(photo.id, photo.image, 'avif', {maxWidth: FULL_QUALITY.lightbox})}
            data-saver-srcset={srcset(photo.id, photo.image, 'avif', {maxWidth: DATA_SAVER.lightbox})}
            sizes={SIZES}
          />
          <source
            type="image/webp"
            srcSet={srcset(photo.id, photo.image, 'webp', {maxWidth: FULL_QUALITY.lightbox})}
            data-saver-srcset={srcset(photo.id, photo.image, 'webp', {maxWidth: DATA_SAVER.lightbox})}
            sizes={SIZES}
          />
          <img src={fallbackUrl(photo.id, photo.image)} alt={title} width={photo.image.width} height={photo.image.height} decoding="async" />
        </picture>

        <button type="button" className="viewer__nav viewer__nav--prev" onClick={() => go(-1)} disabled={!hasPrev} aria-label={t.prev}>
          <Icon d="M15 5l-7 7 7 7" />
        </button>
        <button type="button" className="viewer__nav viewer__nav--next" onClick={() => go(1)} disabled={!hasNext} aria-label={t.next}>
          <Icon d="M9 5l7 7-7 7" />
        </button>
      </div>

      <aside className="viewer__side">
        <div className="viewer__bar">
          <p className="viewer__count" role="status" aria-live="polite">
            <span className="visually-hidden">{t.position(index + 1, photos.length)}</span>
            <span aria-hidden="true">
              {index + 1} / {photos.length}
            </span>
          </p>
          <button type="button" className="viewer__close" onClick={onClose} aria-label={t.close} ref={closeButton}>
            <Icon d="M6 6l12 12M18 6L6 18" />
          </button>
        </div>
        <PhotoDetails photo={photo} lang={lang} taxonomy={taxonomy} galleries={membership?.[photo.id]} heading="h2" headingId="viewer-title" />
      </aside>
    </dialog>
  );
}
