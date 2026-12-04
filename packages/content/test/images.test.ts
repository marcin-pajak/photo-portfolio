import {mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import sharp from 'sharp';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import type {analyse as Analyse, renderPhoto as RenderPhoto} from '../src/node/images.ts';

const root = mkdtempSync(join(tmpdir(), 'portfolio-images-'));
const originals = join(root, 'content', 'originals');
const media = join(root, 'media');
Object.assign(process.env, {PORTFOLIO_ROOT: root, PORTFOLIO_CONTENT: join(root, 'content'), PORTFOLIO_MEDIA: media});

let renderPhoto: typeof RenderPhoto;
let analyse: typeof Analyse;
const picture = (colour: string) => sharp({create: {width: 900, height: 600, channels: 3, background: colour}}).jpeg().toBuffer();

beforeAll(async () => {
  mkdirSync(originals, {recursive: true});
  mkdirSync(media, {recursive: true});
  writeFileSync(join(root, 'pnpm-workspace.yaml'), 'packages: []\n');
  // The repository reads its paths from the environment at import time.
  ({renderPhoto, analyse} = await import('../src/node/images.ts'));
});
afterAll(() => rmSync(root, {recursive: true, force: true}));

describe('resizing only what changed', () => {
  const file = 'ridge.jpg';
  const photo = async () => ({id: 'ridge', file, image: await analyse(join(originals, file))});

  it('renders a new photo, then leaves it alone', async () => {
    writeFileSync(join(originals, file), await picture('#335577'));
    const first = await renderPhoto(await photo());
    expect(first.written).toBeGreaterThan(0);
    expect(readdirSync(join(media, 'ridge'))).toContain('.source');
    expect(await renderPhoto(await photo())).toEqual({written: 0, skipped: first.written});
  });

  it('is not fooled by file times: a fresh checkout or a restored cache changes them, not the picture', async () => {
    const later = new Date(Date.now() + 3_600_000);
    utimesSync(join(originals, file), later, later); // the original now looks newer than its renditions
    expect((await renderPhoto(await photo())).written).toBe(0);
  });

  it('renders again when the picture itself changes, even under the same name', async () => {
    writeFileSync(join(originals, file), await picture('#aa5522'));
    const again = await renderPhoto(await photo());
    expect(again.written).toBeGreaterThan(0);
    expect(again.skipped).toBe(0);
    expect((await renderPhoto(await photo())).written).toBe(0);
  });

  it('renders again when asked to, and when a size has gone missing', async () => {
    expect((await renderPhoto(await photo(), {force: true})).skipped).toBe(0);
    rmSync(join(media, 'ridge', '400.webp'));
    expect((await renderPhoto(await photo())).written).toBe(1);
  });
});
