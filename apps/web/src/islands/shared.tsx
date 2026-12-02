/**
 * Shared wrapper for React islands: design-system styles and the design
 * system's own translations for the active language.
 *
 * The theme is applied by the page shell (<body data-astryx-theme="portfolio">
 * plus the prebuilt theme stylesheet), so islands do not mount the runtime
 * <Theme> provider: components and their popovers inherit the tokens from
 * the document, and the theme runtime stays out of the bundle.
 */
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import type {ReactNode} from 'react';
import {useSyncExternalStore} from 'react';
import {InternationalizationProvider} from '@astryxdesign/core/i18n';
import plPL from '@astryxdesign/core/locales/pl-PL.generated.js';
import type {Lang} from '@portfolio/content/client';

const LOCALE: Record<Lang, string> = {en: 'en', pl: 'pl-PL'};

export function Island({lang, children}: {lang: Lang; children: ReactNode}) {
  return (
    <InternationalizationProvider locale={LOCALE[lang]} messages={{'pl-PL': plPL}}>
      {children}
    </InternationalizationProvider>
  );
}

interface SaverApi {
  on: boolean;
}

const subscribeSaver = (cb: () => void) => {
  window.addEventListener('datasaverchange', cb);
  return () => window.removeEventListener('datasaverchange', cb);
};

/** Follows the data-saver switch owned by the inline head script. */
export function useDataSaver(): boolean {
  return useSyncExternalStore(
    subscribeSaver,
    () => !!(window as unknown as {__dataSaver?: SaverApi}).__dataSaver?.on,
    () => false,
  );
}
