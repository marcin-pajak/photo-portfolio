/** Test fixtures: a throwaway content directory and generated images. */
import {mkdirSync, mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import sharp from 'sharp';

export interface TempContent {
  root: string;
  content: string;
  media: string;
  env: Record<string, string>;
}

export function createTempContent(): TempContent {
  const root = mkdtempSync(join(tmpdir(), 'portfolio-admin-'));
  const content = join(root, 'content');
  const media = join(root, 'media');
  for (const d of ['photos', 'galleries', 'originals']) mkdirSync(join(content, d), {recursive: true});
  mkdirSync(media, {recursive: true});
  writeFileSync(join(root, 'pnpm-workspace.yaml'), 'packages: []\n');
  return {root, content, media, env: {PORTFOLIO_ROOT: root, PORTFOLIO_CONTENT: content, PORTFOLIO_MEDIA: media}};
}

/** A synthetic photograph: a two-colour gradient with a soft sun and noise. */
export async function fixtureImage(opts: {width?: number; height?: number; from?: string; to?: string; bw?: boolean} = {}): Promise<Buffer> {
  const {width = 1400, height = 933, from = '#27455c', to = '#e8b27a', bw = false} = opts;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="0.3" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>
      <radialGradient id="s" cx="0.68" cy="0.42" r="0.28"><stop offset="0" stop-color="#fff" stop-opacity="0.85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#g)"/><rect width="100%" height="100%" fill="url(#s)"/>
    <path d="M0 ${height * 0.78} L${width * 0.22} ${height * 0.52} L${width * 0.4} ${height * 0.7} L${width * 0.62} ${height * 0.46} L${width} ${height * 0.74} L${width} ${height} L0 ${height} Z" fill="#101a22" fill-opacity="0.7"/>
  </svg>`;
  let img = sharp(Buffer.from(svg));
  if (bw) img = img.grayscale();
  return img.jpeg({quality: 82}).toBuffer();
}
