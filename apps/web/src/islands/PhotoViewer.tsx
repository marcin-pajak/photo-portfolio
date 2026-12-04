/**
 * The photo page as a full-size dialog: the photograph large on one side,
 * its details in a sidebar. Built on the native <dialog>, which provides the
 * focus trap, Escape handling and an inert page behind it.
 *
 * The dialog does not own navigation state. It asks its parent to move or
 * close; the parent keeps the URL in step (see PhotoGrid).
 */
import {useEffect, useRef, useState} from 'react';
import {DATA_SAVER, FULL_QUALITY, fallbackUrl, localize, srcset, type Lang, type Localized, type PhotoCard, type Taxonomy} from '@portfolio/content/client';
import PhotoDetails from '../components/PhotoDetails';
import {ui} from '../i18n/ui';
import {quietControls} from '../lib/quiet-controls';
import {holdSidewaysTouches, isFlick, swipeDistance} from '../lib/swipe';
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
  const fullButton = useRef<HTMLButtonElement>(null);
  const slide = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  // A touch or mouse drag in progress on the photo: where it started and which way it is going.
  const touch = useRef<{id: number; x: number; y: number; dx: number; axis: 'x' | 'y' | null; onButton: boolean; mouse: boolean; at: number} | null>(null);
  // True right after a swipe, so the click that may follow it is not taken as a tap.
  const swiped = useRef(false);
  // Full screen: the details are hidden and the photo fills the screen.
  const [full, setFull] = useState(false);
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

  // iPhone: keep sideways touches from being taken over as a scroll (see lib/swipe).
  useEffect(() => (stage.current ? holdSidewaysTouches(stage.current) : undefined), []);

  const go = (step: number) => {
    const next = index + step;
    if (next >= 0 && next < photos.length) onNavigate(next);
  };

  // A new photo always starts in place, whatever the last swipe left behind.
  useEffect(() => {
    const el = slide.current;
    if (!el) return;
    el.style.transition = 'none';
    el.style.transform = '';
  }, [index]);

  // In full screen the buttons step aside until they are looked for (see lib/quiet-controls).
  const quiet = useRef<ReturnType<typeof quietControls> | null>(null);
  useEffect(() => {
    if (!dialog.current) return;
    quiet.current = quietControls(dialog.current);
    return () => quiet.current?.stop();
  }, []);
  // Entering full screen shows them for a moment, so they are known to be there.
  useEffect(() => {
    if (full) quiet.current?.wake();
  }, [full]);

  const toggleFull = () => {
    const next = !full;
    setFull(next);
    const el = dialog.current;
    // Where the browser offers real full screen (not on iPhone), use it too,
    // so its own toolbars get out of the way. The layout does not depend on it.
    if (next) el?.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    // The Close button lives in the hidden details: keep focus on a visible control.
    requestAnimationFrame(() => (next ? fullButton : closeButton).current?.focus());
  };

  // Leaving the browser's full screen (its own Escape) leaves ours as well.
  useEffect(() => {
    const sync = () => {
      if (!document.fullscreenElement) setFull(false);
    };
    document.addEventListener('fullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);

  const settle = (transform: string) => {
    const el = slide.current;
    if (!el) return;
    el.style.transition = 'transform 220ms ease-out';
    el.style.transform = transform;
  };

  return (
    <dialog
      ref={dialog}
      className="viewer"
      data-full={full || undefined}
      aria-labelledby="viewer-title"
      style={origin ? ({'--x': `${origin.x}px`, '--y': `${origin.y}px`} as React.CSSProperties) : undefined}
      // Escape: let the parent close us, so the URL is restored as well.
      onCancel={(e) => {
        e.preventDefault();
        // The first Escape leaves full screen; the next one closes the dialog.
        if (full) toggleFull();
        else onClose();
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
        ref={stage}
        className="viewer__stage"
        // The photo follows a finger, or a mouse drag, sideways; let go past
        // the threshold to turn the page, otherwise it springs back.
        onPointerDown={(e) => {
          swiped.current = false;
          const mouse = e.pointerType === 'mouse';
          if (mouse && e.button !== 0) return;
          // A swipe may start anywhere, including on the arrows: on a phone they
          // sit at the edges, right where a thumb begins.
          const onButton = !!(e.target as Element).closest('button');
          touch.current = {id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, axis: null, onButton, mouse, at: e.timeStamp};
          // Keep receiving this touch here even if the photo under the finger is
          // swapped for the next one mid-gesture (a quick second swipe). Not for
          // buttons: they must still get their own tap. A mouse is captured only
          // once it is clearly dragging, so a plain click still reaches the photo.
          if (!onButton && !mouse) e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const t0 = touch.current;
          if (!t0 || t0.id !== e.pointerId) return;
          if (t0.mouse && e.buttons === 0) {
            // The button was let go somewhere we did not see (outside the window).
            touch.current = null;
            settle('');
            return;
          }
          const dx = e.clientX - t0.x;
          const dy = e.clientY - t0.y;
          if (!t0.axis && Math.hypot(dx, dy) > 8) {
            t0.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
            if (t0.axis === 'x' && t0.mouse && !t0.onButton) e.currentTarget.setPointerCapture(e.pointerId);
          }
          if (t0.axis !== 'x' || !slide.current) return;
          // Resist at the ends of the set, where there is nothing to turn to.
          const blocked = (dx > 0 && !hasPrev) || (dx < 0 && !hasNext);
          t0.dx = dx;
          slide.current.style.transition = 'none';
          slide.current.style.transform = `translateX(${blocked ? dx * 0.25 : dx}px)`;
        }}
        onPointerUp={(e) => {
          const t0 = touch.current;
          touch.current = null;
          if (!t0 || t0.id !== e.pointerId) return;
          if (!t0.axis) {
            // No movement to speak of: a tap. On a button it is the button's own
            // business; on the photo it switches full screen. A mouse click does
            // the same through the photo's own click handler.
            if (t0.onButton || t0.mouse) return;
            swiped.current = true; // ignore the click the browser may send after it
            toggleFull();
            return;
          }
          // A swipe: whatever it started on must not also count as a press.
          swiped.current = true;
          if (t0.axis !== 'x') return;
          const width = e.currentTarget.clientWidth;
          const step = t0.dx < 0 ? 1 : -1;
          const can = step === 1 ? hasNext : hasPrev;
          // Far enough, or a quick flick (touch only: a mouse does not flick).
          const far = Math.abs(t0.dx) > swipeDistance(width) || (!t0.mouse && isFlick(t0.dx, e.timeStamp - t0.at));
          if (far && can) {
            // Carry the photo off the edge, then show the next one.
            settle(`translateX(${-step * width}px)`);
            window.setTimeout(() => go(step), 180);
          } else {
            settle('');
          }
        }}
        onPointerCancel={() => {
          touch.current = null;
          settle('');
        }}
      >
        <button
          type="button"
          ref={fullButton}
          className="viewer__nav viewer__full"
          onClick={() => !swiped.current && toggleFull()}
          aria-pressed={full}
          aria-label={full ? t.exitFullscreen : t.fullscreen}
        >
          <Icon d={full ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'} />
        </button>
        {/* A click on the photo switches full screen on and off (taps are handled above). */}
        <div
          className="viewer__slide"
          ref={slide}
          onClick={() => {
            if (!swiped.current) toggleFull();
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
            sizes={full ? '100vw' : SIZES}
          />
          <source
            type="image/webp"
            srcSet={srcset(photo.id, photo.image, 'webp', {maxWidth: FULL_QUALITY.lightbox})}
            data-saver-srcset={srcset(photo.id, photo.image, 'webp', {maxWidth: DATA_SAVER.lightbox})}
            sizes={full ? '100vw' : SIZES}
          />
          <img src={fallbackUrl(photo.id, photo.image)} alt={title} width={photo.image.width} height={photo.image.height} decoding="async" draggable={false} />
        </picture>
        </div>

        <button type="button" className="viewer__nav viewer__nav--prev" onClick={() => !swiped.current && go(-1)} disabled={!hasPrev} aria-label={t.prev}>
          <Icon d="M15 5l-7 7 7 7" />
        </button>
        <button type="button" className="viewer__nav viewer__nav--next" onClick={() => !swiped.current && go(1)} disabled={!hasNext} aria-label={t.next}>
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
