/** Minimal hash router with an unsaved-changes guard. */
import {useEffect, useSyncExternalStore} from 'react';

let dirty = false;
let current = window.location.hash;

/** Screens call this while they hold unsaved edits. */
export function setDirty(value: boolean): void {
  dirty = value;
}

const LEAVE = 'You have unsaved changes. Leave without saving?';

function subscribe(notify: () => void): () => void {
  const onHash = () => {
    if (window.location.hash === current) return;
    if (dirty && !window.confirm(LEAVE)) {
      // Put the address bar back without triggering another prompt.
      history.replaceState(null, '', current || '#/photos');
      return;
    }
    dirty = false;
    current = window.location.hash;
    notify();
  };
  const onUnload = (e: BeforeUnloadEvent) => {
    if (dirty) e.preventDefault();
  };
  window.addEventListener('hashchange', onHash);
  window.addEventListener('beforeunload', onUnload);
  return () => {
    window.removeEventListener('hashchange', onHash);
    window.removeEventListener('beforeunload', onUnload);
  };
}

/** Current route as path segments: "#/photos/abc" → ["photos", "abc"]. */
export function useRoute(): string[] {
  const hash = useSyncExternalStore(subscribe, () => current);
  return hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
}

/** Navigate in code. `force` skips the guard (used right after a save or delete). */
export function navigate(path: string, opts: {force?: boolean} = {}): void {
  if (opts.force) dirty = false;
  window.location.hash = path;
}

/** Marks the screen dirty while `value` differs from `saved`. */
export function useDirty(isDirty: boolean): void {
  useEffect(() => {
    setDirty(isDirty);
    return () => setDirty(false);
  }, [isDirty]);
}
