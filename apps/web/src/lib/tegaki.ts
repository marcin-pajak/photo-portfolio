/**
 * Build-time handwriting with Tegaki (https://tegaki.ink): the quote is
 * written along pen strokes, in order, as a self-drawing SVG. No JavaScript
 * reaches the browser.
 *
 * The typeface is Fraunces Italic (weight 300), the italic of the site's
 * heading face, so the quote belongs to the page. Tegaki draws a font from a
 * "bundle" of pen strokes per letter; this one was made in Tegaki Studio
 * (https://tegaki.ink/studio/) from the font file beside it and covers Latin
 * Extended, Polish letters included. See assets/fonts/quote/README.md.
 *
 * For text with a character the bundle lacks this returns null, and the
 * caller falls back to tracing the letter outlines (see handwriting.ts).
 */
import {textToSvg, computeTimeline, type TegakiBundle} from 'tegaki';
import {createHarfbuzzShaper} from 'tegaki/shaper-harfbuzz';
// Inlined at build time, so the paths survive bundling. Only the build reads
// these; browsers receive the finished SVG.
import fontData from '../assets/fonts/quote/Fraunces-Italic-300.ttf?inline';
import glyphDataJson from '../assets/fonts/quote/glyphData.json?raw';
import glyphDataByIdJson from '../assets/fonts/quote/glyphDataById.json?raw';
import {wrapBalanced} from './handwriting';

/** Seconds the writing takes for a quote of ordinary length. */
const WRITING_SECONDS = 4.5;
/** Quotes longer than this many characters get proportionally more time. */
const ORDINARY_LENGTH = 70;
/** Line height in px at Tegaki's font size of 100: the font's own is too airy for a short quote. */
const LINE_HEIGHT = 106;

type Shaper = Awaited<ReturnType<typeof createHarfbuzzShaper>>;
let loaded: Promise<{bundle: TegakiBundle; shaper: Shaper; chars: Set<string>}> | undefined;

function load() {
  loaded ??= (async () => {
    const glyphData = JSON.parse(glyphDataJson) as TegakiBundle['glyphData'];
    const bundle = {
      version: 1,
      family: 'Fraunces Italic 300',
      lineCap: 'round',
      fontUrl: '',
      fontFaceCSS: '',
      // The font's own measurements (2000 units per em).
      unitsPerEm: 2000,
      ascender: 1956,
      descender: -510,
      glyphData,
      glyphDataById: JSON.parse(glyphDataByIdJson),
      features: ['liga', 'rvrn'],
    } as unknown as TegakiBundle;
    const bytes = Buffer.from(fontData.slice(fontData.indexOf(',') + 1), 'base64');
    const font = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    // The shaper places the letters as the font intends (spacing, ligatures)
    // and supplies the outlines the strokes are clipped to.
    const shaper = await createHarfbuzzShaper(bundle, [font]);
    return {bundle, shaper, chars: new Set(Object.keys(glyphData))};
  })();
  return loaded;
}

const cache = new Map<string, string | null>();

export async function tegakiQuote(text: string, opts: {maxChars?: number} = {}): Promise<string | null> {
  const lines = wrapBalanced(text, opts.maxChars ?? 26).join('\n');
  if (cache.has(lines)) return cache.get(lines)!;
  let svg: string | null = null;
  try {
    const {bundle, shaper, chars} = await load();
    if ([...lines].every((c) => c === ' ' || c === '\n' || chars.has(c))) {
      // Written at its natural pace the quote would take about a minute:
      // speed it up to the time we want.
      const natural = computeTimeline(lines, bundle, {}, shaper).totalDuration;
      const seconds = WRITING_SECONDS * Math.max(1, lines.length / ORDINARY_LENGTH);
      svg = textToSvg(lines, bundle, {
        mode: 'once',
        color: 'currentColor',
        shaper,
        // The strokes are clipped to the letter outlines, which is what gives
        // the thick and thin of the typeface.
        clipText: 1.2,
        // Constant pen width: clipped, it looks the same as a varying one and
        // the drawing is a quarter of the size (27 KB instead of 119 KB compressed).
        pressure: 0,
        lineHeight: LINE_HEIGHT,
        speed: natural / seconds,
      })
        // Let CSS size it.
        .replace(/(<svg[^>]*?)\swidth="[\d.]+"\sheight="[\d.]+"/, '$1 class="quote__ink" aria-hidden="true" focusable="false"');
      if (!svg.startsWith('<svg')) svg = null;
    }
  } catch {
    svg = null; // any failure: fall back rather than break the build
  }
  cache.set(lines, svg);
  return svg;
}
