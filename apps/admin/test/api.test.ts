import {chmodSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import type {Hono} from 'hono';
import {createTempContent, fixtureImage} from './fixtures.ts';

const temp = createTempContent();
Object.assign(process.env, temp.env);

let app: Hono;
const HOST = {host: '127.0.0.1:4311'};
const json = (path: string, method: string, body: unknown, headers: Record<string, string> = {}) =>
  app.request(path, {method, headers: {...HOST, 'content-type': 'application/json', ...headers}, body: JSON.stringify(body)});
const get = (path: string, headers: Record<string, string> = HOST) => app.request(path, {headers});
const upload = async (path: string, name: string, bytes: Buffer | string, fields: Record<string, string> = {}) => {
  const form = new FormData();
  form.append('file', new File([bytes as BlobPart], name, {type: 'image/jpeg'}));
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  return app.request(path, {method: 'POST', headers: HOST, body: form});
};
const read = (...parts: string[]) => JSON.parse(readFileSync(join(temp.content, ...parts), 'utf8'));

beforeAll(async () => {
  // repo.ts reads the env at import time, so import only after setting it.
  app = (await import('../server/app.ts')).createApp();
});
afterAll(() => rmSync(temp.root, {recursive: true, force: true}));

describe('local-only guard', () => {
  it('answers on localhost', async () => expect((await get('/api/health')).status).toBe(200));
  it('refuses another Host (DNS rebinding)', async () => expect((await get('/api/photos', {host: 'evil.example'})).status).toBe(403));
  it('refuses a missing Host', async () => expect((await get('/api/photos', {})).status).toBe(403));
  it('refuses a foreign Origin', async () => {
    const res = await json('/api/site', 'PUT', {name: 'x', home: {}, about: {}}, {origin: 'https://evil.example'});
    expect(res.status).toBe(403);
    expect(existsSync(join(temp.content, 'site.json'))).toBe(false);
  });
  it('accepts the panel own origin', async () => expect((await get('/api/photos', {...HOST, origin: 'http://127.0.0.1:4311'})).status).toBe(200));
});

describe('photos', () => {
  let id = '';

  it('uploads: stores the original, writes JSON, renders sizes', async () => {
    const res = await upload('/api/photos', 'Morning Light, Zakopane.JPG', await fixtureImage());
    expect(res.status).toBe(201);
    const photo = await res.json();
    id = photo.id;
    expect(id).toBe('morning-light-zakopane');
    expect(photo).toMatchObject({file: 'morning-light-zakopane.jpg', title: {en: 'Morning light zakopane'}, published: false, favorite: false});
    expect(photo.image).toMatchObject({width: 1400, height: 933});
    expect(photo.image.lqip).toMatch(/^data:image\/webp;base64,/);
    expect(existsSync(join(temp.content, 'originals', photo.file))).toBe(true);
    expect(read('photos', `${id}.json`).id).toBe(id);
    expect(readdirSync(join(temp.media, id)).sort()).toEqual(['.source', '1280.avif', '1280.jpg', '1280.webp', '400.avif', '400.webp', '800.avif', '800.webp']); // .source: what they were made from
  });

  it('gives a second upload of the same name its own id and file', async () => {
    const photo = await (await upload('/api/photos', 'Morning Light, Zakopane.JPG', await fixtureImage({bw: true}))).json();
    expect(photo.id).toBe('morning-light-zakopane-2');
    expect(photo.file).toBe('morning-light-zakopane-2.jpg');
  });

  it('rejects files that are not images', async () => {
    const res = await upload('/api/photos', 'notes.jpg', 'this is not a jpeg');
    expect(res.status).toBe(422);
    expect((await res.json()).issues[0].path).toBe('file');
    expect(readdirSync(join(temp.content, 'originals'))).toHaveLength(2);
  });

  it('ignores path tricks in the uploaded file name', async () => {
    const photo = await (await upload('/api/photos', '../../etc/passwd.jpg', await fixtureImage({width: 500, height: 500}))).json();
    expect(photo.file).toBe('passwd.jpg');
    expect(existsSync(join(temp.content, 'originals', 'passwd.jpg'))).toBe(true);
    expect((await app.request(`/api/photos/${photo.id}`, {method: 'DELETE', headers: HOST})).status).toBe(200);
  });

  it('updates metadata and creates category labels on first use', async () => {
    const current = await (await get(`/api/photos/${id}`)).json();
    const res = await json(`/api/photos/${id}`, 'PUT', {
      ...current,
      title: {en: 'Morning light', pl: 'Poranne światło'},
      types: ['landscape'], country: 'poland', tags: ['mountains', 'sunrise'], year: 2023, published: true,
      file: '../../hack.jpg', image: {width: 1, height: 1, lqip: 'x', dominant: '#000000'},
    });
    expect(res.status).toBe(200);
    // The photo was hidden until this save, so its address follows its new title.
    const was = id;
    id = (await res.json()).id;
    expect(id).toBe('morning-light');
    expect(existsSync(join(temp.content, 'photos', `${was}.json`))).toBe(false);
    const saved = read('photos', `${id}.json`);
    expect(saved).toMatchObject({title: {pl: 'Poranne światło'}, country: 'poland', year: 2023, published: true, aliases: []});
    // Server-owned fields cannot be overwritten from the form: the file is the server's, named after the address.
    expect(saved.file).toBe('morning-light.jpg');
    expect(existsSync(join(temp.content, 'originals', 'morning-light.jpg'))).toBe(true);
    expect(readdirSync(join(temp.media, id))).toContain('1280.jpg');
    expect(existsSync(join(temp.media, was))).toBe(false);
    expect(saved.image.width).toBe(1400);
    const tax = read('taxonomy.json');
    expect(tax.countries.poland).toEqual({en: 'Poland'});
    expect(Object.keys(tax.tags)).toEqual(['mountains', 'sunrise']);
  });

  it('returns field-level validation errors', async () => {
    const current = await (await get(`/api/photos/${id}`)).json();
    const res = await json(`/api/photos/${id}`, 'PUT', {...current, title: {en: '  '}, year: 12, tags: ['Not A Slug']});
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error).toBe('validation');
    expect(body.issues.map((i: {path: string}) => i.path).sort()).toEqual(['tags.0', 'title.en', 'year']);
    expect(read('photos', `${id}.json`).title.en).toBe('Morning light');
  });

  it('toggles favourite', async () => {
    expect((await (await json(`/api/photos/${id}/favorite`, 'POST', {})).json()).favorite).toBe(true);
    expect(read('photos', `${id}.json`).favorite).toBe(true);
    expect((await (await json(`/api/photos/${id}/favorite`, 'POST', {favorite: false})).json()).favorite).toBe(false);
  });

  it('replaces the image and keeps the metadata', async () => {
    const res = await upload(`/api/photos/${id}/image`, 'new.jpg', await fixtureImage({width: 900, height: 1200}));
    expect(res.status).toBe(200);
    const photo = await res.json();
    expect(photo.image).toMatchObject({width: 900, height: 1200});
    expect(photo.title.pl).toBe('Poranne światło');
    expect(existsSync(join(temp.content, 'originals', 'morning-light.jpg'))).toBe(false);
    expect(existsSync(join(temp.content, 'originals', photo.file))).toBe(true);
    expect(readdirSync(join(temp.media, id)).sort()).toEqual(['.source', '400.avif', '400.webp', '800.avif', '800.jpg', '800.webp']);
  });

  it('serves renditions and blocks traversal', async () => {
    const ok = await get(`/media/${id}/400.webp`);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toBe('image/webp');
    expect((await get(`/media/${id}/..%2F..%2Fcontent%2Fsite.json`)).status).toBeGreaterThanOrEqual(400);
    expect((await get('/media/..%2Fcontent/site.json')).status).toBeGreaterThanOrEqual(400);
  });

  it('lists facets with usage counts', async () => {
    const f = await (await get('/api/facets')).json();
    expect(f.countries).toEqual([{id: 'poland', count: 1, label: {en: 'Poland'}}]);
    expect(f.tags.map((t: {id: string}) => t.id)).toEqual(['mountains', 'sunrise']);
    expect(f.years).toEqual([{year: 2023, count: 1}]);
  });
});

describe('galleries, categories, site', () => {

  it('publishes the photos of a gallery and leaves the gallery hidden when asked', async () => {
    const a = await (await upload('/api/photos', 'waiting a.jpg', await fixtureImage({width: 800, height: 600}))).json();
    const b = await (await upload('/api/photos', 'waiting b.jpg', await fixtureImage({width: 800, height: 600}))).json();
    await json('/api/galleries', 'POST', {slug: 'waiting', title: {en: 'Waiting'}, include: [a.id, b.id], published: false});
    const res = await json('/api/galleries/waiting/publish', 'POST', {photosOnly: true});
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.published.sort()).toEqual([a.id, b.id].sort());
    expect(body.gallery.published).toBe(false);
    expect(read('galleries', 'waiting.json').published).toBe(false);
    expect(read('photos', `${a.id}.json`).published).toBe(true);
    expect(read('photos', `${b.id}.json`).published).toBe(true);
    // Later the gallery itself is published the usual way; nothing is left to publish in it.
    const later = await (await app.request('/api/galleries/waiting/publish', {method: 'POST', headers: HOST})).json();
    expect(later).toMatchObject({published: [], gallery: {published: true}});
  });

  it('publishes a gallery and every hidden photo in it in one step', async () => {
    const a = await (await upload('/api/photos', 'batch a.jpg', await fixtureImage({width: 800, height: 600}))).json();
    const b = await (await upload('/api/photos', 'batch b.jpg', await fixtureImage({width: 800, height: 600}))).json();
    const outsider = await (await upload('/api/photos', 'not in the gallery.jpg', await fixtureImage({width: 800, height: 600}))).json();
    await json('/api/galleries', 'POST', {slug: 'batch', title: {en: 'Batch'}, include: [a.id, b.id], published: false});
    expect([a, b, outsider].map((p) => p.published)).toEqual([false, false, false]);

    const res = await app.request('/api/galleries/batch/publish', {method: 'POST', headers: HOST});
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.published.sort()).toEqual([a.id, b.id].sort());
    expect(body.gallery.published).toBe(true);
    expect(read('galleries', 'batch.json').published).toBe(true);
    expect(read('photos', `${a.id}.json`).published).toBe(true);
    expect(read('photos', `${b.id}.json`).published).toBe(true);
    // A hidden photo that is not in the gallery stays hidden.
    expect(read('photos', `${outsider.id}.json`).published).toBe(false);
    // Doing it again changes nothing.
    expect((await (await app.request('/api/galleries/batch/publish', {method: 'POST', headers: HOST})).json()).published).toEqual([]);
    expect((await app.request('/api/galleries/nowhere/publish', {method: 'POST', headers: HOST})).status).toBe(404);
  });
  const gallery = {slug: 'tatra', title: {en: 'Tatra', pl: 'Tatry'}, filter: {countries: ['poland']}, include: ['morning-light-zakopane-2'], cover: 'morning-light'};

  it('creates, refuses duplicates, renames and deletes a gallery', async () => {
    expect((await json('/api/galleries', 'POST', gallery)).status).toBe(201);
    expect(read('galleries', 'tatra.json')).toMatchObject({slug: 'tatra', filter: {countries: ['poland'], favorites: false}, sort: 'newest'});
    const dup = await json('/api/galleries', 'POST', gallery);
    expect(dup.status).toBe(409);
    expect((await dup.json()).issues[0].path).toBe('slug');
    expect((await json('/api/galleries/tatra', 'PUT', {...gallery, slug: 'tatra-mountains'})).status).toBe(200);
    expect(existsSync(join(temp.content, 'galleries', 'tatra.json'))).toBe(false);
    expect(existsSync(join(temp.content, 'galleries', 'tatra-mountains.json'))).toBe(true);
    expect((await json('/api/galleries', 'POST', {slug: 'Bad Slug', title: {en: ''}})).status).toBe(422);
  });

  it('saves category labels', async () => {
    const tax = await (await get('/api/taxonomy')).json();
    tax.countries.poland = {en: 'Poland', pl: 'Polska'};
    expect((await json('/api/taxonomy', 'PUT', tax)).status).toBe(200);
    expect(read('taxonomy.json').countries.poland.pl).toBe('Polska');
  });

  it('saves site settings and validates them', async () => {
    const res = await json('/api/site', 'PUT', {name: 'Marcin Pająk', home: {photo: 'morning-light', quote: {en: 'Light is everything.'}}, about: {}});
    expect(res.status).toBe(200);
    expect(read('site.json')).toMatchObject({name: 'Marcin Pająk', home: {photo: 'morning-light'}});
    expect((await json('/api/site', 'PUT', {name: '', home: {}, about: {}})).status).toBe(422);
  });

  it('deleting a photo removes its files and every reference to it', async () => {
    expect((await app.request('/api/photos/morning-light', {method: 'DELETE', headers: HOST})).status).toBe(200);
    expect(existsSync(join(temp.content, 'photos', 'morning-light.json'))).toBe(false);
    expect(existsSync(join(temp.media, 'morning-light'))).toBe(false);
    expect(read('galleries', 'tatra-mountains.json').cover).toBeUndefined();
    expect(read('site.json').home.photo).toBeUndefined();
    expect((await get('/api/photos/morning-light')).status).toBe(404);
  });

  it('a hidden photo takes its address from its title; a published one keeps its address', async () => {
    const fresh = await (await upload('/api/photos', '_M0A1234-Enhanced-NR.jpg', await fixtureImage({width: 800, height: 600}))).json();
    expect(fresh.id).toBe('m0a1234-enhanced-nr');
    await json('/api/galleries', 'POST', {slug: 'addresses', title: {en: 'Addresses'}, include: [fresh.id], pinned: [fresh.id], cover: fresh.id, published: false});
    // Titled while hidden: the address, the file, the resized images and the gallery all follow.
    const titled = await (await json(`/api/photos/${fresh.id}`, 'PUT', {...fresh, title: {en: 'Łódź at dawn', pl: 'Łódź o świcie'}})).json();
    expect(titled).toMatchObject({id: 'lodz-at-dawn', file: 'lodz-at-dawn.jpg', aliases: [], published: false});
    expect(existsSync(join(temp.content, 'photos', `${fresh.id}.json`))).toBe(false);
    expect(existsSync(join(temp.content, 'originals', 'lodz-at-dawn.jpg'))).toBe(true);
    expect(readdirSync(join(temp.media, 'lodz-at-dawn'))).toContain('800.jpg');
    expect(read('galleries', 'addresses.json')).toMatchObject({include: ['lodz-at-dawn'], pinned: ['lodz-at-dawn'], cover: 'lodz-at-dawn'});
    // Retitled and published in one save: this is the address it goes live with.
    const live = await (await json('/api/photos/lodz-at-dawn', 'PUT', {...titled, title: {en: 'Morning in Łódź'}, published: true})).json();
    expect(live).toMatchObject({id: 'morning-in-lodz', published: true, aliases: []});
    // Published: a new title no longer moves it.
    const retitled = await (await json('/api/photos/morning-in-lodz', 'PUT', {...live, title: {en: 'A different title'}})).json();
    expect(retitled).toMatchObject({id: 'morning-in-lodz', title: {en: 'A different title'}});
    expect(existsSync(join(temp.content, 'photos', 'morning-in-lodz.json'))).toBe(true);
  });

  it('changes a published photo\'s address on request and keeps the old one as a redirect', async () => {
    const res = await json('/api/photos/morning-in-lodz/address', 'POST', {});
    expect(res.status).toBe(200);
    const moved = await res.json();
    expect(moved).toMatchObject({id: 'a-different-title', aliases: ['morning-in-lodz'], published: true});
    expect(read('galleries', 'addresses.json').cover).toBe('a-different-title');
    expect((await get('/api/photos/morning-in-lodz')).status).toBe(404);
    // A chosen address; the earlier ones are both remembered.
    const chosen = await (await json('/api/photos/a-different-title/address', 'POST', {address: 'Piotrkowska Street!'})).json();
    expect(chosen).toMatchObject({id: 'piotrkowska-street', aliases: ['morning-in-lodz', 'a-different-title']});
    // Going back to an earlier address takes it off the list of redirects.
    const back = await (await json('/api/photos/piotrkowska-street/address', 'POST', {address: 'morning-in-lodz'})).json();
    expect(back).toMatchObject({id: 'morning-in-lodz', aliases: ['a-different-title', 'piotrkowska-street']});
    // An address in use by another photo, or one that redirects to another photo, is refused.
    const other = await (await upload('/api/photos', 'other.jpg', await fixtureImage({width: 800, height: 600}))).json();
    for (const taken of ['morning-in-lodz', 'a-different-title']) {
      const refused = await json(`/api/photos/${other.id}/address`, 'POST', {address: taken});
      expect(refused.status, taken).toBe(409);
      expect((await refused.json()).issues[0].path).toBe('address');
    }
    expect((await json(`/api/photos/${other.id}/address`, 'POST', {address: '???'})).status).toBe(422);
    // A hidden photo titled like an existing one gets the next free address instead of failing.
    const twin = await (await json(`/api/photos/${other.id}`, 'PUT', {...other, title: {en: 'A different title'}})).json();
    expect(twin.id).toBe('a-different-title-2');
    // A hidden photo's old address is not kept: nobody had it.
    expect(twin.aliases).toEqual([]);
  });

  it('refuses the reserved gallery address "new"', async () => {
    const res = await json('/api/galleries', 'POST', {slug: 'new', title: {en: 'New'}});
    expect(res.status).toBe(409);
    expect((await res.json()).issues[0].path).toBe('slug');
    expect(existsSync(join(temp.content, 'galleries', 'new.json'))).toBe(false);
  });

  it('stores the camera, settings and print switches, with sensible defaults', async () => {
    const [first] = await (await get('/api/photos')).json();
    // A fresh upload names its camera and lens, hides the exposure settings and is not a print.
    expect(first).toMatchObject({showCamera: true, showSettings: false, print: false});
    const res = await json(`/api/photos/${first.id}`, 'PUT', {...first, showCamera: true, showSettings: false, print: true});
    expect(res.status).toBe(200);
    expect(read('photos', `${first.id}.json`)).toMatchObject({showCamera: true, showSettings: false, print: true});
    // An entry written before these fields existed still loads, with the defaults.
    const {showCamera: _a, showSettings: _b, print: _c, ...older} = read('photos', `${first.id}.json`);
    writeFileSync(join(temp.content, 'photos', `${first.id}.json`), JSON.stringify(older));
    const loaded = await (await get(`/api/photos/${first.id}`)).json();
    expect(loaded).toMatchObject({showCamera: true, showSettings: true, print: false});
  });

  it('refuses links that are not web links', async () => {
    const [first] = await (await get('/api/photos')).json();
    const res = await json(`/api/photos/${first.id}`, 'PUT', {...first, credit: {source: 'javascript:alert(1)'}});
    expect(res.status).toBe(422);
    expect((await res.json()).issues[0].path).toBe('credit.source');
  });

  it('stores an upload as a web master: no larger than the site serves, and without the camera\'s data', async () => {
    const big = await fixtureImage({width: 4800, height: 3200});
    const photo = await (await upload('/api/photos', 'huge.jpg', big)).json();
    expect(photo.image).toMatchObject({width: 2560, height: 1707});
    const stored = readFileSync(join(temp.content, 'originals', photo.file));
    expect(stored.length).toBeLessThan(big.length);
    // What the camera recorded is kept in the photo's entry, read from the upload, not in the stored file.
    const sharp = (await import('sharp')).default;
    const fromCamera = await sharp(await fixtureImage({width: 900, height: 600}))
      .withExif({IFD0: {Make: 'Canon', Model: 'EOS R5'}, IFD2: {BodySerialNumber: '0123456789', LensModel: 'RF24-70mm', DateTimeOriginal: '2024:06:18 06:42:10'}})
      .jpeg()
      .toBuffer();
    const kept = await (await upload('/api/photos', 'small.jpg', fromCamera)).json();
    expect(kept).toMatchObject({year: 2024, takenAt: '2024-06-18T06:42:10', exif: {camera: 'Canon EOS R5', lens: 'RF24-70mm'}});
    expect(kept.image).toMatchObject({width: 900, height: 600});
    const exif = (await sharp(readFileSync(join(temp.content, 'originals', kept.file))).metadata()).exif?.toString('latin1') ?? '';
    for (const leaked of ['Canon', '0123456789', 'RF24-70mm']) expect(exif).not.toContain(leaked);
    // Resizing a 4800px photo into every web size takes about a second here and up
    // to five on CI's two cores, which is vitest's default limit: give it room.
  }, 30_000);

  it('uploads into a gallery: numbered names, shared details, added to the gallery', async () => {
    await json('/api/galleries', 'POST', {slug: 'lofoten', title: {en: 'Lofoten', pl: 'Lofoty'}, published: false});
    const defaults = JSON.stringify({types: ['landscape'], country: 'norway', tags: ['sea', 'winter']});
    const names = ['_M0A1106-Enhanced-NR.jpg', 'DSC_0042.JPG', 'IMG 3.jpeg'];
    const made = [];
    for (const name of names) {
      const res = await upload('/api/photos', name, await fixtureImage({width: 800, height: 600}), {gallery: 'lofoten', defaults});
      expect(res.status).toBe(201);
      made.push(await res.json());
    }
    expect(made.map((p) => p.id)).toEqual(['lofoten-1', 'lofoten-2', 'lofoten-3']);
    expect(made.map((p) => p.file)).toEqual(['lofoten-1.jpg', 'lofoten-2.jpg', 'lofoten-3.jpg']);
    expect(made[1]).toMatchObject({title: {en: 'Lofoten 2', pl: 'Lofoty 2'}, types: ['landscape'], country: 'norway', tags: ['sea', 'winter'], published: false});
    expect(read('galleries', 'lofoten.json').include).toEqual(['lofoten-1', 'lofoten-2', 'lofoten-3']);
    // The shared details become known categories, like ones typed in the editor.
    expect(read('taxonomy.json').countries.norway).toBeTruthy();

    // A later drop into the same gallery carries on counting, even after a deletion.
    await app.request('/api/photos/lofoten-2', {method: 'DELETE', headers: HOST});
    const later = await (await upload('/api/photos', 'again.jpg', await fixtureImage({width: 800, height: 600}), {gallery: 'lofoten'})).json();
    expect(later.id).toBe('lofoten-4');
    expect(read('galleries', 'lofoten.json').include).toEqual(['lofoten-1', 'lofoten-3', 'lofoten-4']);
  });

  it('refuses an upload into a gallery that does not exist, or with malformed shared details', async () => {
    const before = readdirSync(join(temp.content, 'originals'));
    expect((await upload('/api/photos', 'a.jpg', await fixtureImage(), {gallery: 'nowhere'})).status).toBe(404);
    expect((await upload('/api/photos', 'a.jpg', await fixtureImage(), {gallery: 'lofoten', defaults: '{"types": "landscape"}'})).status).toBe(422);
    expect((await upload('/api/photos', 'a.jpg', await fixtureImage(), {gallery: 'lofoten', defaults: 'not json'})).status).toBe(400);
    expect(readdirSync(join(temp.content, 'originals'))).toEqual(before);
    expect(read('galleries', 'lofoten.json').include).toEqual(['lofoten-1', 'lofoten-3', 'lofoten-4']);
  });

  it('a failed upload leaves no entry, original or renditions behind', async () => {
    const before = {photos: readdirSync(join(temp.content, 'photos')), originals: readdirSync(join(temp.content, 'originals'))};
    chmodSync(temp.media, 0o555); // renditions cannot be written
    try {
      const res = await upload('/api/photos', 'unlucky.jpg', await fixtureImage());
      expect(res.status).toBe(500);
    } finally {
      chmodSync(temp.media, 0o755);
    }
    expect(readdirSync(join(temp.content, 'photos'))).toEqual(before.photos);
    expect(readdirSync(join(temp.content, 'originals'))).toEqual(before.originals);
    expect(existsSync(join(temp.media, 'unlucky'))).toBe(false);
  });

  it('answers unknown endpoints with 404 JSON', async () => {
    const res = await get('/api/nope');
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe('request');
  });
});
