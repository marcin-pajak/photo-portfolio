/**
 * Back panel, end to end: upload → edit → favourite → gallery → category
 * label → site settings, checking the JSON files written to disk each time.
 *
 * Runs against a throwaway content directory, never the real /content:
 *   pnpm --filter @portfolio/admin dev:test   (serves http://127.0.0.1:4319)
 */
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {expect, test, type Page} from '@playwright/test';

const ADMIN = process.env.ADMIN_URL ?? 'http://127.0.0.1:4311';

test.describe.configure({mode: 'serial'});

let contentDir = '';
let page: Page;
let photoId = '';
const run = Date.now().toString(36);

const readJson = (...parts: string[]) => JSON.parse(readFileSync(join(contentDir, ...parts), 'utf8'));
const toast = (text: string | RegExp) => page.getByText(text).first();

/** Picks or creates a value in a category field (Astryx Tokenizer). */
async function addToken(label: string, text: string) {
  const input = page.getByRole('combobox', {name: label});
  await input.click();
  await input.fill(text);
  await input.press('Enter');
  // The chosen value becomes a removable token and the input empties.
  await expect(input).toHaveValue('');
  await expect(page.getByText(text, {exact: true}).first()).toBeVisible();
}

test.beforeAll(async ({browser, request}) => {
  const health = await request.get(`${ADMIN}/api/health`);
  expect(health.ok(), 'admin server must be running').toBe(true);
  // The API reports where it writes, so the test can inspect the files.
  contentDir = join((await health.json()).content, '..');
  expect(contentDir, 'tests must never run against the real content').not.toMatch(/photo-portfolio\/content$/);
  page = await browser.newPage({baseURL: ADMIN});
});

test.afterAll(async () => {
  await page?.close();
});

test('photos screen lists, searches and filters', async () => {
  await page.goto('/#/photos');
  await expect(page.getByRole('heading', {level: 1, name: 'Photos'})).toBeVisible();
  const cards = page.getByRole('list', {name: 'Photos'}).getByRole('listitem');
  await expect(cards.first()).toBeVisible();
  const total = await cards.count();
  expect(total).toBeGreaterThanOrEqual(6);

  await page.getByRole('searchbox', {name: 'Search'}).fill('venice');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('Venice canal');
  await page.getByRole('searchbox', {name: 'Search'}).fill('');

  await page.getByRole('radio', {name: 'Hidden'}).click();
  await expect(cards.filter({hasText: 'Draft frame'})).toHaveCount(1);
  for (const card of await cards.all()) await expect(card).toContainText('Hidden');
  await page.getByRole('radio', {name: 'All'}).click();
  await expect(cards).toHaveCount(total);
});

test('uploads a photo and opens its editor', async ({request}) => {
  // Any real image will do: reuse a rendition the server already has.
  const sample = await request.get(`${ADMIN}/media/morskie-oko/1280.jpg`);
  expect(sample.ok()).toBe(true);

  await page.goto('/#/upload');
  await page.locator('input[type="file"]:not([aria-label="Folder to upload"])').setInputFiles({name: `E2E upload ${run}.jpg`, mimeType: 'image/jpeg', buffer: await sample.body()});
  await expect(page).toHaveURL(/#\/photos\/e2e-upload-/, {timeout: 30_000});
  photoId = decodeURIComponent(page.url().split('#/photos/')[1]!);

  await expect(page.getByText('This photo is not shown on the site until you publish it.')).toBeVisible();
  const saved = readJson('photos', `${photoId}.json`);
  expect(saved).toMatchObject({id: photoId, published: false, favorite: false});
  expect(saved.image.width).toBe(1280);
  expect(existsSync(join(contentDir, 'originals', saved.file))).toBe(true);
});

test('edits metadata, creates new categories and publishes', async () => {
  await page.getByRole('textbox', {name: 'Title (English)'}).fill('Evening over the fjord');
  await page.getByRole('textbox', {name: 'Title (Polish)'}).fill('Wieczór nad fiordem');
  await page.getByRole('textbox', {name: 'Description (English)'}).fill('Last light on the water.');
  await addToken('Photography type', 'Landscape');
  await addToken('Country', 'Norway');
  await page.getByRole('textbox', {name: 'Region or place'}).fill('Lofoten');
  await addToken('Tags', 'Fjord');
  await page.getByRole('textbox', {name: 'Year'}).fill('2024');
  await page.getByRole('radio', {name: 'Black & white'}).click();
  await page.getByRole('switch', {name: 'Favourite'}).check();
  await expect(page.getByText('Unsaved changes')).toBeVisible();

  // Until now the photo was hidden, so its address follows its title.
  await expect(page.locator('code.id', {hasText: `/photos/${photoId}/`})).toBeVisible();
  await expect(page.getByText('Follows the English title each time you save, until the photo is published.')).toBeVisible();
  const uploadedAs = photoId;

  await page.getByRole('button', {name: 'Save & publish'}).click();
  await expect(toast(/Saved\. The photo is live/)).toBeVisible();
  // The editor reopens at the new address, which is the one the photo goes live with.
  await expect(page).toHaveURL(/#\/photos\/evening-over-the-fjord(-\d+)?$/);
  photoId = decodeURIComponent(page.url().split('#/photos/')[1]!);
  await expect(page.getByText('All changes saved')).toBeVisible();
  await expect(page.getByText('Fixed while the photo is published, so links to it keep working.')).toBeVisible();
  expect(existsSync(join(contentDir, 'photos', `${uploadedAs}.json`))).toBe(false);
  expect(existsSync(join(contentDir, 'originals', `${photoId}.jpg`))).toBe(true);

  expect(readJson('photos', `${photoId}.json`)).toMatchObject({
    title: {en: 'Evening over the fjord', pl: 'Wieczór nad fiordem'},
    description: {en: 'Last light on the water.'},
    types: ['landscape'],
    country: 'norway',
    region: 'Lofoten',
    tags: ['fjord'],
    year: 2024,
    color: 'bw',
    favorite: true,
    published: true,
  });
  // Categories are dynamic: first use creates the label entries.
  const tax = readJson('taxonomy.json');
  expect(tax.countries.norway).toMatchObject({en: 'Norway'});
  expect(tax.tags.fjord).toMatchObject({en: 'Fjord'});
});

test('a published photo keeps its address when retitled, until it is changed on purpose', async () => {
  const before = photoId;
  await page.getByRole('textbox', {name: 'Title (English)'}).fill('Last light on the fjord');
  // The offer waits for the title to be saved.
  await expect(page.getByRole('button', {name: /^Change address to/})).toHaveCount(0);
  await page.getByRole('button', {name: 'Save', exact: true}).click();
  await expect(toast(/Saved\. The photo is live/)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`#/photos/${before}$`)); // still where it was
  expect(readJson('photos', `${before}.json`)).toMatchObject({title: {en: 'Last light on the fjord'}, aliases: []});

  await page.getByRole('button', {name: /^Change address to \/photos\/last-light-on-the-fjord/}).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText(`It moves from /photos/${before}/ to /photos/last-light-on-the-fjord`);
  await expect(dialog).toContainText('The old address keeps working');
  await dialog.getByRole('button', {name: 'Change address'}).click();
  await expect(page).toHaveURL(/#\/photos\/last-light-on-the-fjord(-\d+)?$/);
  photoId = decodeURIComponent(page.url().split('#/photos/')[1]!);
  await expect(page.getByText(`Earlier addresses that redirect here: /photos/${before}/`)).toBeVisible();
  await expect(page.getByRole('button', {name: /^Change address to/})).toHaveCount(0);
  expect(readJson('photos', `${photoId}.json`)).toMatchObject({id: photoId, aliases: [before], published: true});
  expect(existsSync(join(contentDir, 'photos', `${before}.json`))).toBe(false);
});

test('shows field errors from validation', async () => {
  await page.getByRole('textbox', {name: 'Title (English)'}).fill('');
  await page.getByRole('button', {name: 'Save', exact: true}).click();
  await expect(page.getByText('English text is required').first()).toBeVisible();
  expect(readJson('photos', `${photoId}.json`).title.en).toBe('Last light on the fjord');
  await page.getByRole('textbox', {name: 'Title (English)'}).fill('Last light on the fjord');
  await page.getByRole('button', {name: 'Save', exact: true}).click();
  await expect(page.getByText('All changes saved')).toBeVisible();
});

test('toggles a favourite from the photo list', async () => {
  await page.goto('/#/photos');
  const before = readJson('photos', 'venice-canal.json').favorite as boolean;
  const name = before ? 'Remove Venice canal from favourites' : 'Add Venice canal to favourites';
  await page.getByRole('button', {name}).click();
  await expect(page.getByRole('button', {name: before ? 'Add Venice canal to favourites' : 'Remove Venice canal from favourites'})).toBeVisible();
  await expect.poll(() => readJson('photos', 'venice-canal.json').favorite).toBe(!before);
});

test('creates a gallery from a saved filter with a live preview', async () => {
  const slug = `italy-${run}`;
  await page.goto('/#/galleries/new');
  await page.getByRole('textbox', {name: 'Title (English)'}).fill(`Italy ${run}`);
  await expect(page.getByRole('textbox', {name: 'Link address'})).toHaveValue(slug);
  await page.getByRole('textbox', {name: 'Title (Polish)'}).fill('Włochy');
  await addToken('Country', 'Italy');
  await expect(page.getByText('The filter matches 2 published photos.')).toBeVisible();
  await expect(page.getByRole('list', {name: 'Gallery preview'}).getByRole('listitem')).toHaveCount(2);

  await page.getByRole('button', {name: 'Create gallery'}).click();
  await expect(toast(/Saved gallery/)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`#/galleries/${slug}$`));
  expect(readJson('galleries', `${slug}.json`)).toMatchObject({
    slug,
    title: {en: `Italy ${run}`, pl: 'Włochy'},
    filter: {countries: ['italy'], types: [], tags: []},
    published: true,
  });

  await page.goto('/#/galleries');
  await expect(page.getByRole('link', {name: `Edit gallery Italy ${run}`})).toBeVisible();
});

test('arranges the photos of a gallery by hand, and goes back to the sort order', async () => {
  const slug = `italy-${run}`;
  await page.goto(`/#/galleries/${slug}`);
  const list = page.getByRole('list', {name: 'Photos in this gallery, first to last'});
  const rows = list.getByRole('listitem');
  await expect(rows).toHaveCount(2);
  const names = async () => (await rows.locator('img').evaluateAll((imgs) => imgs.map((i) => (i as HTMLImageElement).alt)));
  const [first, second] = await names();

  // Keyboard: the handle switches reorder mode on, arrows move the row, Escape ends it.
  const handle = page.getByRole('button', {name: `Reorder 2. ${second}`});
  await handle.focus();
  await handle.press('Enter');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Escape');
  await expect.poll(names).toEqual([second, first]);
  await expect(rows.first()).toContainText('Placed by hand');
  await expect(rows.nth(1)).toContainText('By sort order');
  // The preview beside it shows the same order.
  await expect(page.getByRole('list', {name: 'Gallery preview'}).getByRole('listitem').first()).toHaveAttribute('title', second!);

  await page.getByRole('button', {name: 'Save', exact: true}).click();
  await expect(toast(/Saved gallery/)).toBeVisible();
  const pinned: string[] = readJson('galleries', `${slug}.json`).pinned;
  expect(pinned).toHaveLength(1); // only the photo that was moved; the rest still follow the sort order

  // Mouse: drag the first row's handle below the second row.
  await rows.nth(1).scrollIntoViewIfNeeded();
  const from = (await page.getByRole('button', {name: `Reorder 1. ${second}`}).boundingBox())!;
  const below = (await rows.nth(1).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + 6, {steps: 3});
  await page.mouse.move(from.x + from.width / 2, below.y + below.height - 6, {steps: 12});
  await page.mouse.up();
  await expect.poll(names).toEqual([first, second]);

  await page.getByRole('button', {name: 'Back to sort order'}).click();
  await expect(rows.first()).toContainText('By sort order');
  await page.getByRole('button', {name: 'Save', exact: true}).click();
  await expect.poll(() => readJson('galleries', `${slug}.json`).pinned).toEqual([]);
});

test('reviews a hidden gallery photo by photo, then publishes everything at once', async ({request}) => {
  // A set that was brought in but not confirmed: two hidden photos in a hidden gallery.
  const sample = await (await request.get(`${ADMIN}/media/morskie-oko/1280.jpg`)).body();
  const ids: string[] = [];
  for (const name of [`Review a ${run}.jpg`, `Review b ${run}.jpg`]) {
    const res = await request.post(`${ADMIN}/api/photos`, {multipart: {file: {name, mimeType: 'image/jpeg', buffer: sample}}});
    expect(res.status()).toBe(201);
    ids.push((await res.json()).id);
  }
  const slug = `review-${run}`;
  expect((await request.post(`${ADMIN}/api/galleries`, {data: {slug, title: {en: `Review ${run}`}, include: ids, sort: 'title', published: false}})).status()).toBe(201);

  await page.goto(`/#/galleries/${slug}`);
  await expect(page.getByText('Hidden gallery')).toBeVisible();
  // Hidden photos are part of the gallery here, faded.
  await expect(page.getByRole('list', {name: 'Gallery preview'}).getByRole('listitem')).toHaveCount(2);
  await page.getByRole('button', {name: 'Review photos'}).click();
  await expect(page).toHaveURL(new RegExp(`#/galleries/${slug}/review/${ids[0]}$`));
  await expect(page.getByText('photo 1 of 2')).toBeVisible();
  await expect(page.getByRole('list', {name: 'Photos in this gallery'}).getByRole('listitem')).toHaveCount(2);

  // First photo: a title, then the keyboard shortcut.
  await page.getByRole('textbox', {name: 'Title (English)'}).fill(`First light ${run}`);
  await page.getByRole('textbox', {name: 'Title (English)'}).press('ControlOrMeta+Enter');
  await expect(page).toHaveURL(new RegExp(`/review/${ids[1]}$`));
  await expect(page.getByText('photo 2 of 2')).toBeVisible();
  // The titled photo took its address from the title; the gallery still holds it.
  expect(existsSync(join(contentDir, 'photos', `${ids[0]}.json`))).toBe(false);
  ids[0] = `first-light-${run}`;
  expect(readJson('photos', `${ids[0]}.json`)).toMatchObject({title: {en: `First light ${run}`}, published: false});
  expect(readJson('galleries', `${slug}.json`).include).toEqual(ids);

  // Back and forth without saving, then the last photo ends in the gallery.
  await page.getByRole('button', {name: 'Previous'}).click();
  await expect(page).toHaveURL(new RegExp(`/review/${ids[0]}$`));
  await expect(page.getByText('photo 1 of 2')).toBeVisible();
  await page.getByRole('button', {name: 'Skip'}).click();
  await expect(page.getByText('photo 2 of 2')).toBeVisible();
  await page.getByRole('textbox', {name: 'Title (English)'}).fill(`Second light ${run}`);
  await page.getByRole('button', {name: 'Save and finish'}).click();
  await expect(page).toHaveURL(new RegExp(`#/galleries/${slug}$`));
  ids[1] = `second-light-${run}`;

  await page.getByRole('button', {name: 'Publish gallery and 2 hidden photos'}).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('2 hidden photos go live, and so does the gallery');
  await dialog.getByRole('button', {name: 'Publish'}).click();
  await expect(toast(/Published 2 photos/)).toBeVisible();
  await expect(page.getByText('Hidden gallery')).toHaveCount(0);
  expect(readJson('galleries', `${slug}.json`).published).toBe(true);
  for (const id of ids) expect(readJson('photos', `${id}.json`).published).toBe(true);
});

test('publishes the photos of a hidden gallery and keeps the gallery hidden for now', async ({request}) => {
  const sample = await (await request.get(`${ADMIN}/media/morskie-oko/1280.jpg`)).body();
  const ids: string[] = [];
  for (const name of [`Waiting a ${run}.jpg`, `Waiting b ${run}.jpg`]) {
    const res = await request.post(`${ADMIN}/api/photos`, {multipart: {file: {name, mimeType: 'image/jpeg', buffer: sample}}});
    ids.push((await res.json()).id);
  }
  const slug = `waiting-${run}`;
  await request.post(`${ADMIN}/api/galleries`, {data: {slug, title: {en: `Waiting ${run}`}, include: ids, published: false}});

  await page.goto(`/#/galleries/${slug}`);
  await expect(page.getByText('or publish the photos and keep the gallery hidden for now')).toBeVisible();
  await page.getByRole('button', {name: 'Publish photos only'}).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('Publish 2 photos and keep the gallery hidden?');
  await dialog.getByRole('button', {name: 'Publish photos'}).click();
  await expect(toast(/Published 2 photos.*The gallery stays hidden/)).toBeVisible();

  for (const id of ids) expect(readJson('photos', `${id}.json`).published).toBe(true);
  expect(readJson('galleries', `${slug}.json`).published).toBe(false);
  // The gallery still says it is hidden, now with its photos live, and can be published later.
  await expect(page.getByText('Hidden gallery')).toBeVisible();
  await expect(page.getByText('Its 2 photos are published and show in Photos.')).toBeVisible();
  await expect(page.getByRole('button', {name: 'Publish photos only'})).toHaveCount(0);
  await expect(page.getByRole('button', {name: 'Publish gallery', exact: true})).toBeVisible();
});

test('edits a category label', async () => {
  await page.goto('/#/categories');
  await page.getByRole('radio', {name: /^Countries/}).click();
  await page.getByRole('textbox', {name: 'Polish label for norway'}).fill('Norwegia');
  await page.getByRole('button', {name: 'Save labels'}).click();
  await expect(toast('Category labels saved.')).toBeVisible();
  expect(readJson('taxonomy.json').countries.norway).toEqual({en: 'Norway', pl: 'Norwegia'});
});

test('changes site settings', async () => {
  await page.goto('/#/site');
  await page.getByRole('textbox', {name: 'Site name'}).fill('Marcin Pająk');
  await page.getByRole('textbox', {name: 'Quote (English)'}).fill('Wherever there is light, one can photograph.');
  await page.getByRole('textbox', {name: 'Quote author'}).fill('Alfred Stieglitz');
  await page.getByRole('button', {name: 'Save settings'}).click();
  await expect(toast('Site settings saved.')).toBeVisible();
  expect(readJson('site.json')).toMatchObject({
    name: 'Marcin Pająk',
    home: {quote: {en: 'Wherever there is light, one can photograph.'}, quoteAuthor: 'Alfred Stieglitz'},
  });
});

test('deletes the uploaded photo after confirmation', async () => {
  await page.goto(`/#/photos/${photoId}`);
  await page.getByRole('button', {name: 'Delete photo'}).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('Delete this photo?');
  await dialog.getByRole('button', {name: 'Delete photo'}).click();
  await expect(page).toHaveURL(/#\/photos$/);
  expect(existsSync(join(contentDir, 'photos', `${photoId}.json`))).toBe(false);
});

test('uploads a folder as a new hidden gallery: numbered names and shared details', async ({request}) => {
  const sample = await (await request.get(`${ADMIN}/media/morskie-oko/1280.jpg`)).body();
  // A folder as it comes from the camera: its name is the gallery, the file names are noise.
  const parent = mkdtempSync(join(tmpdir(), 'portfolio-folder-'));
  const title = `Lofoten trip ${run}`;
  const slug = `lofoten-trip-${run}`;
  const folder = join(parent, title);
  mkdirSync(folder);
  for (const name of ['_M0A1311-Enhanced-NR.jpg', '_M0A1106.jpg', 'IMG_10.JPG', 'notes.txt']) writeFileSync(join(folder, name), name.endsWith('.txt') ? 'not a photo' : sample);
  try {
    await page.goto('/#/upload');
    await page.locator('input[aria-label="Folder to upload"]').setInputFiles(folder);
    await expect(page.getByRole('textbox', {name: 'New gallery title'})).toHaveValue(title);
    await expect(page.getByText(`3 photos ready, to be named ${slug}-…`)).toBeVisible();
    await addToken('Country', 'Norway');
    await addToken('Tags', 'Sea');
    await page.getByRole('button', {name: `Upload 3 photos into ${title}`}).click();
    await expect(page.getByRole('button', {name: 'Open gallery'})).toBeVisible({timeout: 60_000});

    const ids = [1, 2, 3].map((n) => `${slug}-${n}`);
    const gallery = readJson('galleries', `${slug}.json`);
    expect(gallery).toMatchObject({slug, title: {en: title}, published: false, include: ids});
    for (const [i, id] of ids.entries()) {
      const photo = readJson('photos', `${id}.json`);
      expect(photo).toMatchObject({id, file: `${id}.jpg`, title: {en: `${title} ${i + 1}`}, country: 'norway', tags: ['sea'], published: false});
      expect(existsSync(join(contentDir, 'originals', `${id}.jpg`))).toBe(true);
    }
    // Numbered in file-name order, numbers compared as numbers.
    const uploaded = await page.getByRole('list').filter({hasText: 'IMG_10.JPG'}).getByRole('listitem').allInnerTexts();
    expect(uploaded.map((t) => t.split('\n')[0])).toEqual(['_M0A1106.jpg', '_M0A1311-Enhanced-NR.jpg', 'IMG_10.JPG']);

    await page.getByRole('button', {name: 'Open gallery'}).click();
    await expect(page).toHaveURL(new RegExp(`#/galleries/${slug}$`));
  } finally {
    rmSync(parent, {recursive: true, force: true});
  }
});

test('a folder dropped on the upload screen is read in full and offered as a gallery', async () => {
  await page.goto('/#/upload');
  await expect(page.getByRole('button', {name: 'Choose a folder'})).toBeVisible();
  // A drop cannot be made by hand in a test, so hand the screen what a browser would: a folder entry.
  await page.evaluate(() => {
    const file = (name: string) => ({isDirectory: false, isFile: true, name, file: (ok: (f: File) => void) => ok(new File(['x'], name, {type: 'image/jpeg'}))});
    const dir = (name: string, children: unknown[]) => ({
      isDirectory: true,
      isFile: false,
      name,
      createReader: () => {
        let sent = false;
        return {readEntries: (ok: (e: unknown[]) => void) => (sent ? ok([]) : ((sent = true), ok(children)))};
      },
    });
    const folder = dir('Tatra autumn', [file('b.jpg'), file('readme.md'), dir('raw', [file('a.JPG')])]);
    const event = new Event('drop', {bubbles: true, cancelable: true});
    Object.defineProperty(event, 'dataTransfer', {value: {items: [{webkitGetAsEntry: () => folder}], types: ['Files']}});
    document.body.dispatchEvent(event);
  });
  await expect(page.getByRole('textbox', {name: 'New gallery title'})).toHaveValue('Tatra autumn');
  await expect(page.getByText('2 photos ready, to be named tatra-autumn-…')).toBeVisible();
  await page.getByRole('button', {name: 'Clear'}).click();
  await expect(page.getByText(/photos ready/)).toHaveCount(0);
});
