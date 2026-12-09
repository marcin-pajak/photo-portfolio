import {mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import sharp from 'sharp';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import type {analyse as Analyse, isMaster as IsMaster, remaster as Remaster, renderPhoto as RenderPhoto, toMaster as ToMaster} from '../src/node/images.ts';

const root = mkdtempSync(join(tmpdir(), 'portfolio-images-'));
const originals = join(root, 'content', 'originals');
const media = join(root, 'media');
Object.assign(process.env, {PORTFOLIO_ROOT: root, PORTFOLIO_CONTENT: join(root, 'content'), PORTFOLIO_MEDIA: media});

let renderPhoto: typeof RenderPhoto;
let analyse: typeof Analyse;
let toMaster: typeof ToMaster;
let isMaster: typeof IsMaster;
let remaster: typeof Remaster;
const picture = (colour: string) => sharp({create: {width: 900, height: 600, channels: 3, background: colour}}).jpeg().toBuffer();

beforeAll(async () => {
  mkdirSync(originals, {recursive: true});
  mkdirSync(media, {recursive: true});
  writeFileSync(join(root, 'pnpm-workspace.yaml'), 'packages: []\n');
  // The repository reads its paths from the environment at import time.
  ({renderPhoto, analyse, toMaster, isMaster, remaster} = await import('../src/node/images.ts'));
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

describe('author and copyright inside every served image', () => {
  const file = 'coast.jpg';
  const siteFile = join(root, 'content', 'site.json');
  const site = (name: string, url: string) => writeFileSync(siteFile, JSON.stringify({name, url, home: {}, about: {}}));
  /** What a rendition carries: its EXIF block and its XMP packet, as text. */
  const read = async (name: string) => {
    const m = await sharp(join(media, 'coast', name)).metadata();
    return {exif: m.exif?.toString('latin1') ?? '', xmp: m.xmp?.toString('utf8') ?? ''};
  };

  it('writes the author and the notice, in EXIF and XMP, to every format, and nothing from the camera', async () => {
    // A camera file: it carries a serial number, which must not travel on.
    const camera = await sharp({create: {width: 900, height: 600, channels: 3, background: '#224466'}})
      .withExif({IFD0: {Make: 'Canon', Model: 'EOS R5', Software: 'Some Editor'}, IFD2: {BodySerialNumber: '0123456789'}})
      .jpeg()
      .toBuffer();
    expect((await sharp(camera).metadata()).exif?.toString('latin1')).toContain('0123456789');
    writeFileSync(join(originals, file), camera);
    site('Marcin Pająk', 'https://example.photos');
    await renderPhoto({id: 'coast', file, image: await analyse(join(originals, file)), year: 2024});
    for (const name of ['400.avif', '400.webp', '800.avif', '800.webp', '800.jpg']) {
      const {exif, xmp} = await read(name);
      // EXIF text is plain ASCII, so the name and the sign are written without accents there...
      expect(exif, name).toContain('Marcin Pajak');
      expect(exif, name).toContain('(C) 2024 Marcin Pajak. All rights reserved.');
      // ...and exactly in XMP, where the IPTC fields live.
      expect(xmp, name).toContain('<dc:creator><rdf:Seq><rdf:li>Marcin Pająk</rdf:li>');
      expect(xmp, name).toContain('© 2024 Marcin Pająk. All rights reserved.');
      expect(xmp, name).toContain('xmpRights:WebStatement="https://example.photos/en/about/#copyright"');
      expect(xmp, name).toContain('without written permission');
      expect(xmp, name).toContain('plus:DataMining="http://ns.useplus.org/ldf/vocab/DMI-PROHIBITED-EXCEPTSEARCHENGINEINDEXING"');
      expect(xmp, name).toContain('<plus:LicensorURL>https://example.photos/en/about/#contact-heading</plus:LicensorURL>');
      for (const leaked of ['Canon', 'EOS R5', 'Some Editor', '0123456789']) expect(exif + xmp, `${name} ${leaked}`).not.toContain(leaked);
    }
  });

  it('writes the files again when the author changes, and names a credited photographer instead', async () => {
    const photo = async () => ({id: 'coast', file, image: await analyse(join(originals, file)), year: 2024});
    expect((await renderPhoto(await photo())).written).toBe(0);
    site('Someone Else', 'https://example.photos');
    expect((await renderPhoto(await photo())).written).toBeGreaterThan(0);
    expect((await read('800.jpg')).exif).toContain('(C) 2024 Someone Else. All rights reserved.');
    // A photograph credited to another author under their own licence: their name, their terms, no claim of ours.
    await renderPhoto({...(await photo()), credit: {author: 'Jane Doe', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/'}});
    const {exif, xmp} = await read('800.jpg');
    expect(exif).toContain('(C) 2024 Jane Doe. CC BY 4.0.');
    expect(xmp).toContain('xmpRights:WebStatement="https://creativecommons.org/licenses/by/4.0/"');
    expect(xmp).not.toContain('DataMining');
    expect(xmp).not.toContain('UsageTerms');
    expect(xmp).not.toContain('Someone Else');
  });

  it('leaves a local address out of the files', async () => {
    site('Marcin Pająk', 'http://localhost:4321');
    await renderPhoto({id: 'coast', file, image: await analyse(join(originals, file)), year: 2024});
    const {xmp} = await read('800.jpg');
    expect(xmp).toContain('© 2024 Marcin Pająk. All rights reserved.');
    expect(xmp).not.toContain('WebStatement');
    expect(xmp).not.toContain('localhost');
  });
});

describe('the original kept in the repository', () => {
  const siteFile = join(root, 'content', 'site.json');
  const camera = (width: number, height: number) =>
    sharp({create: {width, height, channels: 3, background: '#446622'}})
      .withExif({IFD0: {Make: 'Canon', Model: 'EOS R5', Software: 'Some Editor'}, IFD2: {BodySerialNumber: '0123456789', DateTimeOriginal: '2024:06:18 06:42:10'}})
      .jpeg({quality: 95})
      .toBuffer();
  const text = async (bytes: Buffer) => {
    const m = await sharp(bytes).metadata();
    return {width: m.width, height: m.height, exif: m.exif?.toString('latin1') ?? '', xmp: m.xmp?.toString('utf8') ?? ''};
  };

  it('is no larger than the largest size the site serves, whichever way the photo is turned', async () => {
    writeFileSync(siteFile, JSON.stringify({name: 'Marcin Pająk', url: 'https://example.photos', home: {}, about: {}}));
    expect(await text(await toMaster(await camera(6000, 4000)))).toMatchObject({width: 2560, height: 1707});
    expect(await text(await toMaster(await camera(4000, 6000)))).toMatchObject({width: 1707, height: 2560});
    // A smaller upload is not enlarged.
    expect(await text(await toMaster(await camera(1200, 800)))).toMatchObject({width: 1200, height: 800});
  });

  it('carries the author and the notice, and nothing from the camera, even when it needs no resizing', async () => {
    for (const [w, h] of [[6000, 4000], [1200, 800]] as const) {
      const size = `${w}x${h}`;
      const {exif, xmp} = await text(await toMaster(await camera(w, h), {year: 2024}));
      expect(exif).toContain('(C) 2024 Marcin Pajak. All rights reserved.');
      expect(xmp).toContain('© 2024 Marcin Pająk. All rights reserved.');
      for (const leaked of ['Canon', 'EOS R5', 'Some Editor', '0123456789', '2024:06:18']) expect(exif + xmp, `${size} ${leaked}`).not.toContain(leaked);
    }
  });

  it('brings an original stored under earlier rules in line, once', async () => {
    const file = 'old-rules.jpg';
    const path = join(originals, file);
    writeFileSync(path, await camera(3200, 2133));
    expect(await isMaster(path)).toBe(false);
    const photo = {id: 'old-rules', file, title: {en: 'Old rules'}, year: 2024, createdAt: '2024-01-01T00:00:00Z', image: await analyse(path)};
    const updated = await remaster(photo as Parameters<typeof remaster>[0]);
    expect(updated?.image).toMatchObject({width: 2560, height: 1706});
    expect(await isMaster(path)).toBe(true);
    expect((await text((await import('node:fs')).readFileSync(path))).exif).not.toContain('0123456789');
    // Already a master: nothing to do, and the file is not written again.
    expect(await remaster(updated!)).toBeNull();
    // Small enough but still a camera file: brought in line as well.
    writeFileSync(path, await camera(1200, 800));
    expect(await isMaster(path)).toBe(false);
    expect((await remaster(updated!))?.image).toMatchObject({width: 1200, height: 800});
    expect(await isMaster(path)).toBe(true);
  });
});
