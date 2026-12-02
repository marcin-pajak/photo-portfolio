/**
 * The site's hand-drawn rule: a brush stroke that swells and thins along its
 * length. It is a filled outline in a 1000 x 12 box, meant to be stretched to
 * the available width (preserveAspectRatio="none").
 */
export const RULE_PATH =
  'M0 6.4C40 4.2 120 2.6 230 4.1C360 5.9 430 8.6 560 7.2C690 5.8 760 2.9 880 3.6C940 4 980 5 1000 5.6C980 6.6 942 6.4 880 6.1C762 5.6 694 8.8 562 10C430 11.2 356 8.9 228 7.3C120 6 42 7.4 0 6.4Z';
export const RULE_VIEWBOX = '0 0 1000 12';

/** The short stroke between sections of text: one swell, not the long line squeezed. */
export const SHORT_RULE_PATH = 'M0 6.6C14 4.4 34 2.4 56 3.2C76 3.9 90 5.2 100 5.9C90 7.4 76 8.3 56 9.4C34 10.4 14 8.4 0 6.6Z';
export const SHORT_RULE_VIEWBOX = '0 0 100 12';
