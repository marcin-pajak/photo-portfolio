import {mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import type {Hono} from 'hono';
import {createTempContent, fixtureImage} from './fixtures.ts';
import type {importGallery as ImportGallery, photosIn as PhotosIn} from '../server/import.ts';

const temp = createTempContent();
Object.assign(process.env, temp.env);
const source = mkdtempSync(join(tmpdir(), 'portfolio-import-'));
const read = (...parts: string[]) => JSON.parse(readFileSync(join(temp.content, ...parts), 'utf8'));

let app: Hono;
let importGallery: typeof ImportGallery;
let photosIn: typeof PhotosIn;

beforeAll(async () => {
  // The repository reads its paths from the environment at import time.
  app = (await import('../server/app.ts')).createApp();
  ({importGallery, photosIn} = await import('../server/import.ts'));
  // A folder as it comes off the camera, with a sub-folder and things that are not photos.
  const folder = join(source, 'Lofoten trip');
  mkdirSync(join(folder, 'evening'), {recursive: true});
  const image = await fixtureImage({width: 800, height: 600});
  for (const name of ['IMG_10.JPG', 'IMG_9.jpg', 'evening/_M0A1311-Enhanced-NR.jpg']) writeFileSync(join(folder, name), image);
  writeFileSync(join(folder, 'notes.txt'), 'not a photo');
  writeFileSync(join(folder, '.DS_Store'), 'x');
});
afterAll(() => {
  rmSync(temp.root, {recursive: true, force: true});
  rmSync(source, {recursive: true, force: true});
});

describe('importing a folder as a gallery', () => {
  const folder = () => join(source, 'Lofoten trip');

  it('lists photos by name, numbers compared as numbers, skipping other files', () => {
    expect(photosIn(folder()).map((p) => p.slice(folder().length + 1))).toEqual(['evening/_M0A1311-Enhanced-NR.jpg', 'IMG_9.jpg', 'IMG_10.JPG']);
  });

  it('a dry run reports the plan and writes nothing', async () => {
    const plan = await importGallery(app, {folder: folder(), dryRun: true});
    expect(plan).toMatchObject({dryRun: true, gallery: {slug: 'lofoten-trip', title: 'Lofoten trip', created: true}});
    expect(plan.photos).toHaveLength(3);
    expect(readdirSync(join(temp.content, 'galleries'))).toEqual([]);
    expect(readdirSync(join(temp.content, 'photos'))).toEqual([]);
  });

  it('imports: a hidden gallery named after the folder, numbered hidden photos, shared details', async () => {
    const result = await importGallery(app, {folder: folder(), types: ['Landscape'], country: 'Norway', tags: ['Sea', 'Blue hour']});
    expect(result.photos.map((p) => p.id)).toEqual(['lofoten-trip-1', 'lofoten-trip-2', 'lofoten-trip-3']);
    expect(result.photos.every((p) => !p.error)).toBe(true);
    expect(read('galleries', 'lofoten-trip.json')).toMatchObject({title: {en: 'Lofoten trip'}, published: false, include: ['lofoten-trip-1', 'lofoten-trip-2', 'lofoten-trip-3']});
    expect(read('photos', 'lofoten-trip-2.json')).toMatchObject({
      file: 'lofoten-trip-2.jpg', title: {en: 'Lofoten trip 2'}, types: ['landscape'], country: 'norway', tags: ['sea', 'blue-hour'], published: false,
    });
    expect(readdirSync(join(temp.content, 'originals')).sort()).toEqual(['lofoten-trip-1.jpg', 'lofoten-trip-2.jpg', 'lofoten-trip-3.jpg']);
  });

  it('refuses to run the same import twice, unless asked to append', async () => {
    await expect(importGallery(app, {folder: folder()})).rejects.toThrow(/already has photos.*--append/);
    expect(readdirSync(join(temp.content, 'photos'))).toHaveLength(3);
    const more = await importGallery(app, {folder: folder(), append: true});
    expect(more.gallery.created).toBe(false);
    expect(more.photos.map((p) => p.id)).toEqual(['lofoten-trip-4', 'lofoten-trip-5', 'lofoten-trip-6']);
  });

  it('a title overrides the folder name; an empty or missing folder is an error', async () => {
    const result = await importGallery(app, {folder: folder(), title: 'Lofoten, winter', dryRun: true});
    expect(result.gallery).toMatchObject({slug: 'lofoten-winter', title: 'Lofoten, winter'});
    mkdirSync(join(source, 'empty'));
    await expect(importGallery(app, {folder: join(source, 'empty')})).rejects.toThrow(/No photos found/);
    await expect(importGallery(app, {folder: join(source, 'nowhere')})).rejects.toThrow(/Not a folder/);
  });
});
