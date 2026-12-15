/**
 * Full screen is for looking at the photograph: its buttons step aside.
 *
 * The element gets `data-controls` while its controls should show; the
 * stylesheet fades them out without it (see viewer.css, full screen only).
 *
 *   shown    on entering full screen (so they are known to be there), when
 *            the mouse moves, while the mouse rests on one, and while the
 *            keyboard is on them (reached with Tab, or full screen entered
 *            from the keyboard)
 *   hidden   after a short pause, and at once when an arrow key turns the
 *            page: turning pages is looking, not operating. They stay hidden
 *            until Tab or the mouse asks for them again.
 *
 * A finger is neither: after a tap the browser goes on reporting the tapped
 * button as hovered, and may mark a button focused by script as keyboard
 * focus. So what counts is the kind of input last seen, not those states
 * alone. On a touch screen the controls show on entering and then go; a tap
 * on the photo leaves full screen.
 *
 * Hidden controls stay in place for assistive technology; only their paint
 * and pointer handling go.
 */
export function quietControls(el: HTMLElement, pause = 2500): {wake: () => void; stop: () => void} {
  let timer = 0;
  // True while the keyboard is operating the controls: from a Tab press (or full
  // screen entered from the keyboard) until an arrow key or the mouse takes over.
  // Not read from :focus-visible alone, which browsers also switch on for a
  // button that merely holds focus while arrow keys are pressed.
  let tabbing = false;
  // The kind of input last seen on the page: a mouse can rest on a button and a
  // keyboard can hold one; a finger does neither.
  let input: 'mouse' | 'keys' | 'touch' | null = null;
  const show = () => el.setAttribute('data-controls', '');
  const rest = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (tabbing) return;
      // A mouse resting on a control is using it: look again later.
      if (input === 'mouse' && el.querySelector('.viewer__nav:hover')) return rest();
      el.removeAttribute('data-controls');
    }, pause);
  };
  const wake = () => {
    show();
    rest();
    // Entered from the keyboard: the focused control must stay in view.
    requestAnimationFrame(() => {
      if (input === 'keys' && el.querySelector('.viewer__nav:focus-visible')) tabbing = true;
    });
  };
  const onMove = (e: PointerEvent) => {
    // A finger moving is a swipe, not a search for buttons.
    if (e.pointerType !== 'mouse') return;
    input = 'mouse';
    tabbing = false;
    show();
    rest();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Tab') {
      tabbing = true;
      window.clearTimeout(timer);
      show();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      tabbing = false;
      window.clearTimeout(timer);
      el.removeAttribute('data-controls');
    }
  };
  // Seen before anything else acts on them, wherever on the page they land:
  // full screen may be entered from a control outside this element.
  const onDown = (e: PointerEvent) => {
    input = e.pointerType === 'mouse' ? 'mouse' : 'touch';
    if (input === 'touch') tabbing = false;
  };
  const onAnyKey = () => {
    input = 'keys';
  };
  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('keydown', onAnyKey, true);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('keydown', onKey);
  return {
    wake,
    stop: () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onAnyKey, true);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('keydown', onKey);
      el.removeAttribute('data-controls');
    },
  };
}
