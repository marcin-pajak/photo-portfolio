import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import type {Hono} from 'hono';
import {createTempContent, fixtureImage} from './fixtures.ts';
import type {applyPrefill as Apply, listForPrefill as List} from '../server/prefill.ts';

const temp = createTempContent();
Object.assign(process.env, temp.env);
const source = mkdtempSync(join(tmpdir(), 'portfolio-prefill-'));
const read = (...parts: string[]) => JSON.parse(readFileSync(join(temp.content, ...parts), 'utf8'));
const HOST = {host: '127.0.0.1'};

let app: Hono;
let listForPrefill: typeof List;
let applyPrefill: typeof Apply;

beforeAll(async () => {
  app = (await import('../server/app.ts')).createApp();
  ({listForPrefill, applyPrefill} = await import('../server/prefill.ts'));
  const {importGallery} = await import('../server/import.ts');
  const folder = join(source, 'Lofoten');
  mkdirSync(folder);
  for (const name of ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg']) writeFileSync(join(folder, name), await fixtureImage({width: 1600, height: 1000}));
  await importGallery(app, {folder, country: 'norway', tags: ['sea']});
  // The owner has already titled one photo by hand and published another.
  const put = (photo: object) => app.request(`/api/photos/${(photo as {id: string}).id}`, {method: 'PUT', headers: {...HOST, 'content-type': 'application/json'}, body: JSON.stringify(photo)});
  await put({...read('photos', 'lofoten-3.json'), title: {en: 'My own title'}});
  await put({...read('photos', 'lofoten-4.json'), published: true});
});
afterAll(() => {
  rmSync(temp.root, {recursive: true, force: true});
  rmSync(source, {recursive: true, force: true});
});

describe('prefilling a gallery with suggestions', () => {
  it('lists the photos with a file to look at, the tags in use, and what would be skipped', async () => {
    const listing = await listForPrefill(app, 'lofoten');
    expect(listing.gallery).toEqual({slug: 'lofoten', title: 'Lofoten'});
    expect(listing.vocabulary.tags).toContain('sea');
    expect(listing.vocabulary.countries).toContain('norway');
    // The photo the owner titled took its address from that title.
    expect(listing.photos.map((p) => p.id).sort()).toEqual(['lofoten-1', 'lofoten-2', 'lofoten-4', 'my-own-title']);
    const by = Object.fromEntries(listing.photos.map((p) => [p.id, p]));
    expect(by['lofoten-1']).toMatchObject({title: 'Lofoten 1', country: 'norway', tags: ['sea']});
    expect(by['lofoten-1']!.skip).toBeUndefined();
    expect(existsSync(by['lofoten-1']!.view)).toBe(true);
    expect(by['my-own-title']!.skip).toBe('already has a title of its own');
    expect(by['lofoten-4']!.skip).toBe('already published');
  });

  it('writes suggestions onto hidden, untitled photos only, and adds tags to the ones there', async () => {
    const result = await applyPrefill(app, 'lofoten', {
      'lofoten-1': {title: {en: ' Harbour at dusk ', pl: 'Port o zmierzchu'}, description: {en: 'Fishing huts under the last light.', pl: 'Chaty rybackie w ostatnim świetle.'}, tags: ['Blue hour', 'sea'], region: 'Reine'},
      'lofoten-2': {tags: ['mountains']},
      'my-own-title': {title: {en: 'Suggested over the owner'}},
      'lofoten-4': {title: {en: 'Suggested over a live photo'}},
    });
    expect(result.applied).toEqual(['lofoten-1', 'lofoten-2']);
    expect(result.skipped).toEqual([{id: 'my-own-title', reason: 'already has a title of its own'}, {id: 'lofoten-4', reason: 'already published'}]);
    // A suggested title gives the hidden photo a readable address; tags alone leave it be.
    expect(result.renamed).toEqual({'lofoten-1': 'harbour-at-dusk'});
    expect(existsSync(join(temp.content, 'photos', 'lofoten-1.json'))).toBe(false);
    expect(read('photos', 'harbour-at-dusk.json')).toMatchObject({
      title: {en: 'Harbour at dusk', pl: 'Port o zmierzchu'},
      description: {en: 'Fishing huts under the last light.', pl: 'Chaty rybackie w ostatnim świetle.'},
      tags: ['sea', 'blue-hour'], region: 'Reine', country: 'norway', published: false, file: 'harbour-at-dusk.jpg',
    });
    // Tags only: the title stays, so the photo can still be given one later.
    expect(read('photos', 'lofoten-2.json')).toMatchObject({title: {en: 'Lofoten 2'}, tags: ['sea', 'mountains'], published: false});
    expect(read('photos', 'my-own-title.json').title.en).toBe('My own title');
    expect(read('galleries', 'lofoten.json').include).toEqual(['harbour-at-dusk', 'lofoten-2', 'my-own-title', 'lofoten-4']);
    expect(read('photos', 'lofoten-4.json').title.en).toBe('Lofoten 4');
    // A new tag becomes a known category, as when typed in the editor.
    expect(read('taxonomy.json').tags['blue-hour']).toBeTruthy();
  });

  it('overwrites a hand-written title only when told to, and never a published photo', async () => {
    const result = await applyPrefill(app, 'lofoten', {'my-own-title': {title: {en: 'Second thought'}}, 'lofoten-4': {title: {en: 'Still no'}}}, {overwrite: true});
    expect(result.applied).toEqual(['my-own-title']);
    expect(read('photos', 'second-thought.json').title.en).toBe('Second thought');
    expect(read('photos', 'lofoten-4.json').title.en).toBe('Lofoten 4');
  });

  it('refuses a whole file that names a photo outside the gallery, or has an empty title, before writing anything', async () => {
    await expect(applyPrefill(app, 'lofoten', {'lofoten-2': {title: {en: 'Would be written'}}, 'somewhere-else': {title: {en: 'x'}}})).rejects.toThrow(/Not in the gallery.*somewhere-else.*Nothing was changed/);
    await expect(applyPrefill(app, 'lofoten', {'lofoten-2': {title: {en: 'Would be written'}}, 'harbour-at-dusk': {title: {en: '  '}}}, {overwrite: true})).rejects.toThrow(/needs English text/);
    expect(read('photos', 'lofoten-2.json').title.en).toBe('Lofoten 2');
    await expect(listForPrefill(app, 'nowhere')).rejects.toThrow(/Gallery not found/);
  });
});
