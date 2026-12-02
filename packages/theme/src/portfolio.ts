/**
 * Portfolio theme — the single source of truth for colour, type, radius and motion.
 *
 * Brand colours (screen approximations of the uncoated Pantone swatches):
 *   PANTONE 2347 U   ≈ #E74536  primary accent
 *   PANTONE 2411 U   ≈ #4B624B  UI neutrals are generated from this green
 *   PANTONE P 179-1 U ≈ #F5F5F1 default page background
 *
 * After editing run `pnpm --filter @portfolio/theme build` to regenerate
 * portfolio.css / portfolio.js, which both apps load.
 */
import {defineTheme} from '@astryxdesign/core/theme';
import {themePalette} from '@astryxdesign/core/palette';
import {neutralTheme} from '@astryxdesign/theme-neutral';

export const brand = {
  accent: '#E74536',
  green: '#4B624B',
  paper: '#F5F5F1',
  ink: '#161F17',
} as const;

export const colorModes = ['light'];

export const portfolioTheme = defineTheme({
  name: 'portfolio',
  extends: neutralTheme,
  palette: themePalette({
    accent: brand.accent,
    neutral: brand.green,
    recipe: 'astryx-oklch-v2',
  }),
  typography: {
    scale: {base: 16, ratio: 1.25},
    // The "… Fallback" faces are local fonts resized to the web fonts' metrics
    // (defined in the site's stylesheet), so text does not move when the web
    // font arrives. Where they are not defined, the next name is used.
    body: {family: 'Figtree Variable', fallbacks: '"Figtree Fallback", system-ui, -apple-system, "Segoe UI", sans-serif'},
    heading: {family: 'Fraunces Variable', fallbacks: '"Fraunces Fallback", "Fraunces Fallback Times", Georgia, "Times New Roman", serif'},
  },
  radius: {base: 2, multiplier: 1},
  // Brand green as a decorative colour (frames, rules). Text and UI neutrals
  // use the generated palette instead.
  localTokens: {
    '--color-brand-green': brand.green,
  },
  tokens: {
    '--color-background-body': brand.paper,
    // Ink is a very dark green rather than pure black: softer on the paper tone.
    '--color-text-primary': brand.ink,
  },
});
