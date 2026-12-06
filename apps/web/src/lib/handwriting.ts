/**
 * Turns a line of text into SVG outlines of the quote's typeface (Fraunces
 * Italic) at build time, one path per glyph, so the page can show the quote
 * with plain CSS — no font download and no JavaScript in the browser. This is
 * the still version for visitors who prefer reduced motion, and the fallback
 * for text Tegaki cannot write (see tegaki.ts).
 */
import opentype from 'opentype.js';
// Inlined as a data URI at build time, so the path survives bundling. Only
// the build reads the font; browsers receive plain SVG paths.
import fontData from '../assets/fonts/quote/Fraunces-Italic-300.ttf?inline';

let font: opentype.Font | undefined;

function loadFont(): opentype.Font {
  if (!font) {
    const buf = Buffer.from(fontData.slice(fontData.indexOf(',') + 1), 'base64');
    font = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
  }
  return font;
}

/**
 * Serialises outline commands with one decimal. Done by hand because the
 * library's own rounding emits NaN for some points of some fonts.
 */
function toPath(commands: opentype.PathCommand[]): string {
  const n = (v: number) => String(Math.round(v * 10) / 10);
  return commands
    .map((c) => {
      switch (c.type) {
        case 'M':
        case 'L':
          return `${c.type}${n(c.x)} ${n(c.y)}`;
        case 'Q':
          return `Q${n(c.x1)} ${n(c.y1)} ${n(c.x)} ${n(c.y)}`;
        case 'C':
          return `C${n(c.x1)} ${n(c.y1)} ${n(c.x2)} ${n(c.y2)} ${n(c.x)} ${n(c.y)}`;
        default:
          return 'Z';
      }
    })
    .join('');
}

export interface Handwriting {
  width: number;
  height: number;
  glyphs: {d: string; order: number}[];
}

/** Greedy word wrap by character count; keeps lines visually balanced. */
export function wrap(text: string, maxChars: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && `${line} ${word}`.length > maxChars) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Like wrap(), but evens out the lines, so a quote that just overflows one
 * line does not leave a single word stranded on the next.
 */
export function wrapBalanced(text: string, maxChars: number): string[] {
  const first = wrap(text, maxChars);
  if (first.length < 2) return first;
  // Shrink the limit towards the average line length while the line count holds.
  for (let limit = Math.ceil(text.length / first.length); limit < maxChars; limit++) {
    const lines = wrap(text, limit);
    if (lines.length === first.length) return tidyEnds(lines, maxChars);
  }
  return tidyEnds(first, maxChars);
}

/**
 * A line should not end on a one- or two-letter word ("of", "a", "z", "w"):
 * it belongs with what follows. Such a word moves down to the next line
 * when it fits there.
 */
function tidyEnds(lines: string[], maxChars: number): string[] {
  const out = [...lines];
  for (let i = 0; i < out.length - 1; i++) {
    const words = out[i]!.split(' ');
    const last = words.at(-1)!;
    if (words.length < 2 || last.replace(/[^\p{L}]/gu, '').length > 2 || /[.,;:!?]$/.test(last)) continue;
    if (`${last} ${out[i + 1]}`.length > maxChars) continue;
    out[i] = words.slice(0, -1).join(' ');
    out[i + 1] = `${last} ${out[i + 1]}`;
  }
  return out;
}

export function handwriting(text: string, opts: {size?: number; maxChars?: number; lineHeight?: number} = {}): Handwriting {
  const {size = 96, maxChars = 24, lineHeight = 1.05} = opts;
  const f = loadFont();
  const lines = wrapBalanced(text, maxChars);
  const pad = size * 0.2;
  const glyphs: Handwriting['glyphs'] = [];
  let width = 0;
  let order = 0;
  lines.forEach((line, i) => {
    const baseline = pad + size * 0.85 + i * size * lineHeight;
    width = Math.max(width, f.getAdvanceWidth(line, size));
    for (const path of f.getPaths(line, pad, baseline, size)) {
      const d = toPath(path.commands);
      // Spaces produce empty paths but still take a beat, like lifting the pen.
      if (d) glyphs.push({d, order});
      order++;
    }
  });
  return {
    width: Math.ceil(width + pad * 2),
    height: Math.ceil(pad * 2 + size * 0.85 + (lines.length - 1) * size * lineHeight + size * 0.3),
    glyphs,
  };
}
