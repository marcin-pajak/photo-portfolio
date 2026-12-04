/**
 * Shared rules for swiping between photos (the dialog and the photo page).
 */

/** How far a slow swipe must travel to turn the page: a fifth of the width, at least 56px. */
export const swipeDistance = (width: number) => Math.max(56, width * 0.2);

/**
 * A flick: short but quick. People flick on a phone far more often than they
 * drag a photo a fifth of the way across the screen.
 */
export const isFlick = (dx: number, ms: number) => Math.abs(dx) >= 36 && ms > 0 && Math.abs(dx) / ms >= 0.35;

/**
 * Keeps a sideways touch for the page.
 *
 * `touch-action: pan-y` should be enough to stop the browser from taking a
 * sideways swipe as its own gesture, and on Android it is. On iPhone a swipe
 * that starts even slightly diagonally is often claimed for scrolling, which
 * cancels it for the page (the photo "does not react"). Refusing the browser's
 * default on the first sideways move settles it: the browser can no longer
 * start a scroll for that touch. Up-and-down touches are left alone.
 *
 * Returns a function that removes the listeners.
 */
export function holdSidewaysTouches(el: HTMLElement): () => void {
  let start: {x: number; y: number} | null = null;
  let sideways: boolean | null = null;
  const onStart = (e: TouchEvent) => {
    const t = e.touches[0];
    // Two fingers are a pinch: not ours.
    start = e.touches.length === 1 && t ? {x: t.clientX, y: t.clientY} : null;
    sideways = null;
  };
  const onMove = (e: TouchEvent) => {
    const t = e.touches[0];
    if (!start || e.touches.length !== 1 || !t) return;
    if (sideways === null) {
      const dx = Math.abs(t.clientX - start.x);
      const dy = Math.abs(t.clientY - start.y);
      if (dx < 4 && dy < 4) return;
      sideways = dx > dy;
    }
    if (sideways && e.cancelable) e.preventDefault();
  };
  const onEnd = () => {
    start = null;
    sideways = null;
  };
  el.addEventListener('touchstart', onStart, {passive: true});
  // Not passive: preventDefault is the whole point.
  el.addEventListener('touchmove', onMove, {passive: false});
  el.addEventListener('touchend', onEnd);
  el.addEventListener('touchcancel', onEnd);
  return () => {
    el.removeEventListener('touchstart', onStart);
    el.removeEventListener('touchmove', onMove);
    el.removeEventListener('touchend', onEnd);
    el.removeEventListener('touchcancel', onEnd);
  };
}
