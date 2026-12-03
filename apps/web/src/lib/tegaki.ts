/**
 * Build-time handwriting with Tegaki (https://tegaki.ink): the quote is
 * written along real pen strokes, in order, as a self-drawing SVG. No
 * JavaScript reaches the browser.
 *
 * Tegaki's bundled Caveat only has stroke data for plain Latin letters,
 * digits and basic punctuation. For any other text (Polish diacritics,
 * curly quotes) this returns null and the caller falls back to tracing the
 * letter outlines (see handwriting.ts).
 */
import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {wrapBalanced} from './handwriting';

const PACKAGE = join(process.cwd(), 'node_modules/tegaki');
const cache = new Map<string, string | null>();
let supported: Set<string> | undefined;

function supportedChars(): Set<string> {
  if (!supported) {
    const file = join(PACKAGE, 'fonts/caveat/glyphData.json');
    supported = new Set(existsSync(file) ? Object.keys(JSON.parse(readFileSync(file, 'utf8'))) : []);
  }
  return supported;
}

export function canWrite(text: string): boolean {
  const chars = supportedChars();
  return chars.size > 0 && [...text].every((c) => c === ' ' || c === '\n' || chars.has(c));
}

export function tegakiQuote(text: string, opts: {maxChars?: number} = {}): string | null {
  const lines = wrapBalanced(text, opts.maxChars ?? 26).join('\n');
  if (cache.has(lines)) return cache.get(lines)!;
  let svg: string | null = null;
  if (canWrite(lines)) {
    try {
      svg = execFileSync(
        process.execPath,
        [
          join(PACKAGE, 'dist/cli.mjs'),
          lines,
          '--mode', 'once',
          '--color', 'currentColor',
          // Longer quotes are written faster, so the whole thing still takes about six seconds.
          '--speed', (2.4 * Math.max(1, lines.length / 36)).toFixed(2),
          // The font's own line height is 126% of its size: too airy for a two-line quote.
          '--line-height', '88',
          // Lightest settings that look the same at display size (19 KB instead of 46 KB compressed).
          '--segment-size=24',
          '--pressure=0',
          '-o', '-',
        ],
        {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 16 * 1024 * 1024},
      )
        // Let CSS size it.
        .replace(/(<svg[^>]*?)\swidth="[\d.]+"\sheight="[\d.]+"/, '$1 class="quote__ink" aria-hidden="true" focusable="false"');
      if (!svg.startsWith('<svg')) svg = null;
    } catch {
      svg = null; // any failure: fall back rather than break the build
    }
  }
  cache.set(lines, svg);
  return svg;
}
