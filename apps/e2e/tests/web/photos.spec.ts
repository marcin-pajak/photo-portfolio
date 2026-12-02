import {expect, test, type Page} from '@playwright/test';
import {PAGE_SIZE, favourites, newest, photos, topCountry} from './content';

const count = (page: Page) => page.locator('.explorer__count');
const tiles = (page: Page) => page.locator('.masonry__item');
const plural = (n: number) => (n === 1 ? '1 photo' : `${n} photos`);

/** Opens a filter dropdown and ticks the option whose label starts with `text`. */
async function choose(page: Page, filter: string, text: RegExp) {
  await page.getByRole('group', {name: 'Filters'}).getByLabel(filter, {exact: true}).click();
  await page.getByRole('option', {name: text}).click();
  await page.keyboard.press('Escape');
}

test.describe('photos explorer', () => {
  test('shows favourites by default, newest first', async ({page}) => {
    await page.goto('/en/photos/');
    await expect(page.getByRole('radio', {name: /Favourites/})).toBeChecked();
    await expect(count(page)).toHaveText(plural(favourites.length));
    await expect(tiles(page)).toHaveCount(Math.min(favourites.length, PAGE_SIZE));
    await expect(tiles(page).first().locator('img')).toHaveAttribute('alt', favourites[0]!.title.en);
  });

  test('switching to all photos paginates the archive', async ({page}) => {
    await page.goto('/en/photos/');
    await page.getByRole('radio', {name: /All photos/}).click();
    await expect(page).toHaveURL(/\?show=all$/);
    await expect(count(page)).toHaveText(plural(photos.length));
    await expect(tiles(page)).toHaveCount(Math.min(photos.length, PAGE_SIZE));

    test.skip(photos.length <= PAGE_SIZE, 'not enough photos for a second page');
    await page.getByRole('navigation', {name: 'Pages'}).getByRole('link', {name: /2/}).first().click();
    await expect(page).toHaveURL(/page=2/);
    await expect(tiles(page).first().locator('img')).toHaveAttribute('alt', newest[PAGE_SIZE]!.title.en);
  });

  test('filters combine, show as removable chips and live in the URL', async ({page}) => {
    await page.goto('/en/photos/?show=all');
    await choose(page, 'Country', new RegExp(`\\(${topCountry.count}\\)$`));
    await expect(page).toHaveURL(new RegExp(`country=${topCountry.id}`));
    await expect(count(page)).toHaveText(plural(topCountry.count));

    const bw = photos.filter((p) => p.country === topCountry.id && p.color === 'bw').length;
    const colour = topCountry.count - bw;
    await page.getByRole('combobox', {name: 'Colour'}).click();
    await page.getByRole('option', {name: /^Colour/}).click();
    await expect(page).toHaveURL(/color=color/);
    await expect(count(page)).toHaveText(plural(colour));

    const active = page.getByRole('list', {name: 'Active filters'});
    await expect(active.getByRole('listitem')).toHaveCount(3); // two chips + clear
    await active.getByRole('button', {name: 'Clear filters'}).click();
    await expect(page).toHaveURL(/\?show=all$/);
    await expect(count(page)).toHaveText(plural(photos.length));
  });

  test('a shared filter link opens with the same results', async ({page}) => {
    const expected = newest.filter((p) => p.country === topCountry.id);
    await page.goto(`/en/photos/?country=${topCountry.id}`);
    await expect(count(page)).toHaveText(plural(expected.length));
    await expect(tiles(page).first().locator('img')).toHaveAttribute('alt', expected[0]!.title.en);
    await expect(page.getByRole('radio', {name: /All photos/})).toBeChecked();
  });

  test('back and forward step through filter changes', async ({page}) => {
    await page.goto('/en/photos/');
    await page.getByRole('radio', {name: /All photos/}).click();
    await choose(page, 'Country', new RegExp(`\\(${topCountry.count}\\)$`));
    await expect(count(page)).toHaveText(plural(topCountry.count));
    await page.goBack();
    await expect(count(page)).toHaveText(plural(photos.length));
    await page.goBack();
    await expect(count(page)).toHaveText(plural(favourites.length));
    await page.goForward();
    await expect(count(page)).toHaveText(plural(photos.length));
  });

  test('sorting changes the order and the URL', async ({page}) => {
    await page.goto('/en/photos/?show=all');
    await page.getByRole('combobox', {name: 'Sort'}).click();
    await page.getByRole('option', {name: 'Oldest first'}).click();
    await expect(page).toHaveURL(/sort=oldest/);
    await expect(tiles(page).first().locator('img')).toHaveAttribute('alt', newest.at(-1)!.title.en);
  });

  test('an impossible combination shows the empty state with a way out', async ({page}) => {
    await page.goto('/en/photos/?country=atlantis');
    await expect(page.getByText('No photos match these filters.')).toBeVisible();
    await page.locator('.explorer__empty').getByRole('button', {name: 'Clear filters'}).click();
    await expect(tiles(page).first()).toBeVisible();
  });

  test('filter labels and counts are translated in Polish', async ({page}) => {
    await page.goto('/pl/photos/');
    await expect(page.getByRole('radio', {name: /Ulubione/})).toBeChecked();
    await expect(page.getByRole('group', {name: 'Filtry'}).getByLabel('Kraj', {exact: true})).toBeVisible();
    await expect(count(page)).toHaveText(/zdję(cie|cia|ć)$/);
  });
});

test.describe('lightbox', () => {
  test('opens from a tile, tracks the photo in the URL and closes with Escape', async ({page}) => {
    await page.goto('/en/photos/');
    await tiles(page).first().getByRole('link').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('img', {name: favourites[0]!.title.en})).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`#photo=${favourites[0]!.id}$`));

    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(new RegExp(`#photo=${favourites[1]!.id}$`));
    await expect(dialog.getByRole('img', {name: favourites[1]!.title.en})).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page).not.toHaveURL(/#photo=/);
  });

  test('a link with a photo in it opens straight into the viewer', async ({page}) => {
    const target = favourites[2]!;
    await page.goto(`/en/photos/#photo=${target.id}`);
    await expect(page.getByRole('dialog').getByRole('img', {name: target.title.en})).toBeVisible();
  });

  test('steps through the whole result, not just the current page', async ({page}) => {
    test.skip(photos.length <= PAGE_SIZE, 'not enough photos for a second page');
    const beyond = newest[PAGE_SIZE]!;
    await page.goto(`/en/photos/?show=all#photo=${beyond.id}`);
    await expect(page.getByRole('dialog').getByRole('img', {name: beyond.title.en})).toBeVisible();
    await page.keyboard.press('Escape');
    // Closing lands on the page that contains the photo last viewed.
    await expect(page).toHaveURL(/page=2/);
    await expect(tiles(page).first().locator('img')).toHaveAttribute('alt', beyond.title.en);
  });

  test('works on gallery pages too', async ({page}) => {
    await page.goto('/en/galleries/');
    await page.locator('.gallery-card a').first().click();
    await tiles(page).first().getByRole('link').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page).toHaveURL(/#photo=/);
  });

  test('modified clicks keep working as ordinary links', async ({page, context}) => {
    await page.goto('/en/photos/');
    const [popup] = await Promise.all([
      context.waitForEvent('page'),
      tiles(page).first().getByRole('link').click({modifiers: ['ControlOrMeta']}),
    ]);
    await expect(popup).toHaveURL(new RegExp(`/en/photos/${favourites[0]!.id}/$`));
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});
